/**
 * TikTok: marka hesabı TikTok Login Kit (OAuth v2) ile bağlanır; paylaşım
 * Content Posting API "Direct Post" ile yapılır.
 *
 * Kimlik: TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET. Geliştirici panelinde
 * Login Kit + Content Posting API (Direct Post açık) eklenmeli, yönlendirme
 * adresi `<panel>/api/social/oauth/tiktok/callback` kayıtlı olmalı.
 *
 * - Video: FILE_UPLOAD — dosya depodan parça parça TikTok'a gönderilir
 *   (alan adı doğrulaması gerekmez).
 * - Fotoğraf: TikTok yalnızca PULL_FROM_URL kabul eder → görseller panel
 *   alan adından (`/api/social/media`) sunulur; bu adres TikTok geliştirici
 *   panelinde "URL properties" altında doğrulanmış olmalı.
 *
 * Çift paylaşım koruması: init sonrası `progressRef` = `tt:up:<id>` (video
 * henüz yüklenmedi), yükleme / çekme başladıktan sonra `tt:pub:<id>`.
 * Yeniden denemede `tt:pub` yalnızca durumu yoklar, ikinci kez paylaşmaz.
 *
 * Not: Denetimden geçmemiş uygulamada paylaşımlar yalnızca gizli hesaplara
 * ve "Yalnızca ben" görünürlüğüyle yapılabilir; günde en fazla 5 kullanıcı.
 */
import type { SocialAccount } from "@prisma/client";
import { headMedia, publicMediaUrl, readMediaRange } from "@/lib/social/media";
import {
  accessTokenFor,
  OAuthRevokedError,
  type OAuthProfile,
  type OAuthProvider,
  type OAuthTokens,
} from "@/lib/social/oauth";
import { parseTiktokOptions, PRIVACY_OPTIONS, TIKTOK_DEFAULT_COVER_MS } from "@/lib/social/formats";
import { PublishError, type PublishContext, type PublishResult } from "@/lib/social/types";

const AUTH_URL = "https://www.tiktok.com/v2/auth/authorize/";
const API = "https://open.tiktokapis.com/v2";

/**
 * user.info.basic: hesap adı / avatar · user.info.profile: kullanıcı adı
 * (paylaşım bağlantısı için) · video.publish: doğrudan paylaşım.
 */
export const TIKTOK_SCOPES = ["user.info.basic", "user.info.profile", "video.publish"];

/** TikTok: 5–64 MB arası parça; son parça kalanı da alır (≤128 MB). */
const CHUNK_BYTES = 16 * 1024 * 1024;
const CHUNK_TIMEOUT_MS = 3 * 60_000;
const CHUNK_RETRIES = 4;
/** Paylaşımın tamamlanması için bir denemede en çok bu kadar beklenir. */
const STATUS_WAIT_MS = 10 * 60_000;
const HEARTBEAT_MS = 60_000;

function creds(): { key: string; secret: string } | null {
  const key = process.env.TIKTOK_CLIENT_KEY?.trim();
  const secret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  return key && secret ? { key, secret } : null;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/* ───────────────────────── OAuth ───────────────────────── */

type TokenResp = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  open_id?: string;
  scope?: string;
  error?: string;
  error_description?: string;
};

async function tokenRequest(params: Record<string, string>): Promise<OAuthTokens> {
  const c = creds();
  if (!c) throw new Error("TikTok istemcisi tanımlı değil.");
  const res = await fetch(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: new URLSearchParams({ client_key: c.key, client_secret: c.secret, ...params }),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as TokenResp;
  if (!res.ok || !json.access_token) {
    if (json.error === "invalid_grant" && params.grant_type === "refresh_token") {
      throw new OAuthRevokedError(json.error_description || "invalid_grant");
    }
    throw new Error(json.error_description || json.error || `TikTok HTTP ${res.status}`);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresIn: json.expires_in ?? null,
    scopes: json.scope ? json.scope.split(/[,\s]+/).filter(Boolean) : [],
  };
}

type ApiError = { code?: string; message?: string; log_id?: string };
type ApiResp<T> = { data?: T; error?: ApiError };

/** TikTok API hata kodu → kullanıcıya gösterilecek açıklama. */
function apiError(err: ApiError | undefined, status: number, retryableDefault = false): PublishError {
  const code = err?.code ?? "";
  const raw = err?.message || `TikTok HTTP ${status}`;
  switch (code) {
    case "access_token_invalid":
      return new PublishError("TikTok oturumu geçersiz — hesabı yeniden bağlayın.", false, status);
    case "scope_not_authorized":
      return new PublishError("TikTok paylaşım izni verilmemiş — hesabı yeniden bağlayıp tüm izinleri onaylayın.", false, status);
    case "spam_risk_too_many_posts":
      return new PublishError("TikTok bu hesabın günlük paylaşım sınırına ulaştı; yarın tekrar deneyin.", false, status);
    case "spam_risk_user_banned_from_posting":
      return new PublishError("TikTok bu hesabın paylaşım yapmasını engellemiş.", false, status);
    case "reached_active_user_cap":
      return new PublishError("TikTok uygulamasının günlük kullanıcı sınırı doldu (denetimsiz uygulama).", false, status);
    case "unaudited_client_can_only_post_to_private_accounts":
      return new PublishError(
        "TikTok uygulaması henüz denetimden geçmediği için yalnızca gizli hesaplara “Yalnızca ben” görünürlüğüyle paylaşılabilir.",
        false,
        status,
      );
    case "privacy_level_option_mismatch":
      return new PublishError("Seçilen TikTok görünürlüğü bu hesapta kullanılamıyor — başka bir görünürlük seçin.", false, status);
    case "url_ownership_unverified":
      return new PublishError(
        "Görsel adresinin alan adı TikTok geliştirici panelinde doğrulanmamış (URL properties).",
        false,
        status,
      );
    case "rate_limit_exceeded":
      return new PublishError("TikTok istek sınırı aşıldı; birazdan yeniden denenecek.", true, status);
  }
  const retryable = retryableDefault && (status >= 500 || code === "internal_error");
  return new PublishError(`TikTok: ${raw}${code ? ` (${code})` : ""}`, retryable, status);
}

async function api<T>(
  path: string,
  token: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<{ status: number; json: ApiResp<T> }> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json; charset=UTF-8" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as ApiResp<T>;
  return { status: res.status, json };
}

const ok = (r: { status: number; json: ApiResp<unknown> }) =>
  r.status < 300 && (!r.json.error?.code || r.json.error.code === "ok");

export const tiktokOAuth: OAuthProvider = {
  platform: "tiktok",
  configured: () => creds() != null,
  configHint: "TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET tanımlı değil.",

  authorizeUrl({ state, redirectUri }) {
    const c = creds();
    if (!c) throw new Error(this.configHint);
    const q = new URLSearchParams({
      client_key: c.key,
      response_type: "code",
      scope: TIKTOK_SCOPES.join(","),
      redirect_uri: redirectUri,
      state,
      // Tarayıcıda açık TikTok oturumu yerine hesabın seçilebilmesi için.
      disable_auto_auth: "1",
    });
    return `${AUTH_URL}?${q}`;
  },

  exchangeCode(code, redirectUri) {
    return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  },

  refresh(refreshToken) {
    return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
  },

  async fetchProfile(accessToken): Promise<OAuthProfile> {
    const fields = "open_id,union_id,avatar_url,display_name,username";
    const r = await api<{
      user?: { open_id?: string; display_name?: string; username?: string; avatar_url?: string };
    }>(`/user/info/?fields=${fields}`, accessToken, { method: "GET" });
    if (!ok(r)) throw apiError(r.json.error, r.status);
    const u = r.json.data?.user;
    if (!u?.open_id) throw new Error("TikTok hesap bilgisi alınamadı.");
    return {
      externalId: u.open_id,
      name: u.display_name || u.username || "TikTok hesabı",
      username: u.username || null,
      pictureUrl: u.avatar_url ?? null,
    };
  },

  async revoke(token) {
    const c = creds();
    if (!c) return;
    await fetch(`${API}/oauth/revoke/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_key: c.key, client_secret: c.secret, token }),
    }).catch(() => undefined);
  },
};

/* ───────────────────────── hesap bilgisi ───────────────────────── */

export type TiktokCreatorInfo = {
  nickname: string;
  username: string | null;
  avatarUrl: string | null;
  /** Hesabın izin verdiği görünürlükler (gizli hesapta herkese açık yoktur). */
  privacyOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoDurationSec: number | null;
};

async function authedCall<T>(
  account: SocialAccount,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown },
  tokenRef: { token: string },
) {
  let r = await api<T>(path, tokenRef.token, init);
  if (r.status === 401 || r.json.error?.code === "access_token_invalid") {
    tokenRef.token = await accessTokenFor(account, tiktokOAuth, { force: true });
    r = await api<T>(path, tokenRef.token, init);
  }
  return r;
}

/**
 * Paylaşım öncesi hesap durumu (`creator_info`): izinli görünürlükler,
 * kapatılmış etkileşimler, en uzun video süresi. Panel bunu paylaşım
 * penceresinde gösterir; yayın motoru da her paylaşımdan önce kontrol eder.
 */
export async function tiktokCreatorInfo(
  account: SocialAccount,
  tokenRef?: { token: string },
): Promise<TiktokCreatorInfo> {
  const ref = tokenRef ?? { token: await accessTokenFor(account, tiktokOAuth) };
  let r;
  try {
    r = await authedCall<{
      creator_nickname?: string;
      creator_username?: string;
      creator_avatar_url?: string;
      privacy_level_options?: string[];
      comment_disabled?: boolean;
      duet_disabled?: boolean;
      stitch_disabled?: boolean;
      max_video_post_duration_sec?: number;
    }>(account, "/post/publish/creator_info/query/", { body: {} }, ref);
  } catch (err) {
    if (err instanceof PublishError) throw err;
    throw new PublishError(`TikTok'a ulaşılamadı: ${(err as Error).message}`, true);
  }
  if (!ok(r)) throw apiError(r.json.error, r.status, true);
  const d = r.json.data ?? {};
  return {
    nickname: d.creator_nickname || account.name,
    username: d.creator_username || account.username,
    avatarUrl: d.creator_avatar_url ?? account.pictureUrl,
    privacyOptions: d.privacy_level_options ?? [],
    commentDisabled: Boolean(d.comment_disabled),
    duetDisabled: Boolean(d.duet_disabled),
    stitchDisabled: Boolean(d.stitch_disabled),
    maxVideoDurationSec: d.max_video_post_duration_sec ?? null,
  };
}

/* ───────────────────────── paylaşım ───────────────────────── */

type Ref = { kind: "upload" | "publish"; id: string };

function parseRef(ref: string | null): Ref | null {
  if (!ref) return null;
  if (ref.startsWith("tt:up:")) return { kind: "upload", id: ref.slice(6) };
  if (ref.startsWith("tt:pub:")) return { kind: "publish", id: ref.slice(7) };
  return null;
}

type PublishStatusData = {
  status?: "PROCESSING_UPLOAD" | "PROCESSING_DOWNLOAD" | "SEND_TO_USER_INBOX" | "PUBLISH_COMPLETE" | "FAILED";
  fail_reason?: string;
  // TikTok API'sindeki yazım hatası aynen korunur.
  publicaly_available_post_id?: Array<string | number>;
  uploaded_bytes?: number;
  downloaded_bytes?: number;
};

const FAIL_REASON: Record<string, string> = {
  file_format_check_failed: "dosya biçimi desteklenmiyor",
  duration_check_failed: "video süresi uygun değil",
  frame_rate_check_failed: "kare hızı uygun değil (23–60 fps)",
  picture_size_check_failed: "görsel boyutu uygun değil",
  video_pull_failed: "TikTok videoyu indiremedi",
  photo_pull_failed: "TikTok görseli indiremedi",
  publish_cancelled: "paylaşım iptal edildi",
  auth_removed: "uygulamanın hesaba erişimi kaldırılmış — hesabı yeniden bağlayın",
  spam_risk_too_many_posts: "günlük paylaşım sınırı doldu",
  spam_risk_user_banned_from_posting: "hesabın paylaşım yapması engellenmiş",
  spam_risk_text: "metin TikTok tarafından spam olarak işaretlendi",
  spam_risk: "TikTok paylaşımı spam riski nedeniyle reddetti",
  internal: "TikTok iç hatası",
};

function postUrl(username: string | null, postId: string): string {
  return username ? `https://www.tiktok.com/@${username}/video/${postId}` : `https://www.tiktok.com/video/${postId}`;
}

export async function publishTiktok(ctx: PublishContext): Promise<PublishResult> {
  const { target, account, caption, media } = ctx;
  const photo = target.format === "photo";
  const opts = parseTiktokOptions(target.options);
  const privacy = target.privacy ?? "";
  if (!PRIVACY_OPTIONS.tiktok!.some((o) => o.value === privacy)) {
    throw new PublishError("TikTok görünürlüğü seçilmemiş.");
  }

  const tokenRef = { token: await accessTokenFor(account, tiktokOAuth) };

  let lastBeat = Date.now();
  let currentRef: string | null = target.progressRef;
  const save = async (r: string | null) => {
    currentRef = r;
    lastBeat = Date.now();
    await ctx.saveProgress(r);
  };
  const heartbeat = async () => {
    if (Date.now() - lastBeat > HEARTBEAT_MS) await save(currentRef);
  };

  const fetchStatus = async (publishId: string): Promise<PublishStatusData> => {
    let r;
    try {
      r = await authedCall<PublishStatusData>(
        account,
        "/post/publish/status/fetch/",
        { body: { publish_id: publishId } },
        tokenRef,
      );
    } catch (err) {
      if (err instanceof PublishError) throw err;
      throw new PublishError(`TikTok'a ulaşılamadı: ${(err as Error).message}`, true);
    }
    // Durum sorgusu hiçbir şey paylaşmaz → hatası tekrar güvenli.
    if (!ok(r)) throw apiError(r.json.error, r.status, true);
    return r.json.data ?? {};
  };

  /** Paylaşım tamamlanana / başarısız olana kadar bekler. */
  const waitPublished = async (publishId: string): Promise<PublishResult> => {
    const started = Date.now();
    let delay = 4000;
    while (Date.now() - started < STATUS_WAIT_MS) {
      const s = await fetchStatus(publishId);
      if (s.status === "PUBLISH_COMPLETE") {
        const postId = s.publicaly_available_post_id?.[0];
        if (postId != null) return { externalId: String(postId), permalink: postUrl(account.username, String(postId)) };
        // Gizli / yalnızca takipçilere açık gönderide TikTok gönderi kimliği vermez.
        return {
          externalId: publishId,
          permalink: account.username ? `https://www.tiktok.com/@${account.username}` : null,
        };
      }
      if (s.status === "FAILED") {
        // Sonraki deneme baştan başlasın.
        await save(null);
        const reason = s.fail_reason ?? "";
        throw new PublishError(`TikTok paylaşımı başarısız: ${FAIL_REASON[reason] ?? (reason || "bilinmeyen hata")}.`);
      }
      if (s.status === "SEND_TO_USER_INBOX") {
        return { externalId: publishId, permalink: null, warning: "TikTok içeriği taslak olarak gelen kutusuna gönderdi." };
      }
      await heartbeat();
      await sleep(delay);
      delay = Math.min(delay + 2000, 15_000);
    }
    throw new PublishError("TikTok içeriği hâlâ işliyor; durumu birazdan yeniden kontrol edilecek.", true);
  };

  // Yeniden deneme: daha önce gönderilmiş paylaşım ikinci kez yapılmaz.
  const ref = parseRef(target.progressRef);
  if (ref?.kind === "publish") return waitPublished(ref.id);
  if (ref?.kind === "upload") {
    // Video yüklemesi yarıda kalmış olabilir; tamamlandıysa yalnızca beklenir.
    const s = await fetchStatus(ref.id).catch(() => null);
    const v = media.find((m) => m.kind === "video");
    const total = v ? await headMedia(v.storageKey) : null;
    const incomplete =
      !s ||
      s.status === "FAILED" ||
      (s.status === "PROCESSING_UPLOAD" && (!total || (s.uploaded_bytes ?? 0) < total));
    if (!incomplete) {
      await save(`tt:pub:${ref.id}`);
      return waitPublished(ref.id);
    }
    await save(null);
  }

  // Hesabın güncel kuralları (görünürlük, kapatılmış etkileşimler, süre sınırı).
  const creator = await tiktokCreatorInfo(account, tokenRef);
  if (creator.privacyOptions.length && !creator.privacyOptions.includes(privacy)) {
    const label = PRIVACY_OPTIONS.tiktok!.find((o) => o.value === privacy)?.label ?? privacy;
    throw new PublishError(`TikTok hesabı “${label}” görünürlüğüne izin vermiyor (gizli hesap olabilir).`);
  }

  const interactions = {
    disable_comment: !opts.allowComment || creator.commentDisabled,
    brand_content_toggle: opts.brandContent,
    brand_organic_toggle: opts.brandOrganic,
  };

  if (photo) {
    const images = media.filter((m) => m.kind === "image");
    if (!images.length) throw new PublishError("TikTok fotoğraf gönderisi için görsel gerekli.");
    // Fotoğraflar doğrulanmış panel alan adından çekilir.
    const urls = await Promise.all(images.map((m) => publicMediaUrl(m, { viaPanel: true })));
    let r;
    try {
      r = await authedCall<{ publish_id?: string }>(
        account,
        "/post/publish/content/init/",
        {
          body: {
            post_info: {
              description: caption.slice(0, 4000),
              privacy_level: privacy,
              auto_add_music: true,
              ...interactions,
            },
            source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: urls },
            post_mode: "DIRECT_POST",
            media_type: "PHOTO",
          },
        },
        tokenRef,
      );
    } catch (err) {
      if (err instanceof PublishError) throw err;
      // Yanıt alınamadı — paylaşım oluşmuş olabilir; otomatik tekrar yok.
      throw new PublishError(`TikTok'a ulaşılamadı: ${(err as Error).message} — tekrar denemeden önce hesapta kontrol edin.`);
    }
    if (!ok(r) || !r.json.data?.publish_id) throw apiError(r.json.error, r.status);
    const id = r.json.data.publish_id;
    await save(`tt:pub:${id}`);
    return waitPublished(id);
  }

  // Video — FILE_UPLOAD.
  const video = media.find((m) => m.kind === "video");
  if (!video) throw new PublishError("TikTok videosu için video gerekli.");
  if (creator.maxVideoDurationSec && video.durationSec && video.durationSec > creator.maxVideoDurationSec) {
    throw new PublishError(`Bu TikTok hesabı en fazla ${creator.maxVideoDurationSec} saniyelik video paylaşabilir.`);
  }
  const size = await headMedia(video.storageKey);
  if (!size) throw new PublishError("Video dosyası depoda bulunamadı.");
  // Seçilen kapak karesi; videonun sonunu aşmasın.
  const durMs = video.durationSec ? Math.floor(video.durationSec * 1000) : null;
  const coverMs = Math.max(
    0,
    Math.min(opts.coverMs ?? TIKTOK_DEFAULT_COVER_MS, durMs ? Math.max(0, durMs - 100) : Number.MAX_SAFE_INTEGER),
  );
  const chunkSize = Math.min(CHUNK_BYTES, size);
  const chunks = Math.max(1, Math.floor(size / chunkSize));

  let init;
  try {
    init = await authedCall<{ publish_id?: string; upload_url?: string }>(
      account,
      "/post/publish/video/init/",
      {
        body: {
          post_info: {
            title: caption.slice(0, 2200),
            privacy_level: privacy,
            disable_duet: !opts.allowDuet || creator.duetDisabled,
            disable_stitch: !opts.allowStitch || creator.stitchDisabled,
            video_cover_timestamp_ms: coverMs,
            ...interactions,
          },
          source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunkSize, total_chunk_count: chunks },
        },
      },
      tokenRef,
    );
  } catch (err) {
    if (err instanceof PublishError) throw err;
    // Dosya yüklenmeden paylaşım oluşmaz → tekrar güvenli.
    throw new PublishError(`TikTok'a ulaşılamadı: ${(err as Error).message}`, true);
  }
  if (!ok(init) || !init.json.data?.publish_id || !init.json.data.upload_url) {
    throw apiError(init.json.error, init.status, true);
  }
  const publishId = init.json.data.publish_id;
  const uploadUrl = init.json.data.upload_url;
  await save(`tt:up:${publishId}`);

  for (let i = 0; i < chunks; i++) {
    await heartbeat();
    const start = i * chunkSize;
    // Son parça kalan baytları da alır.
    const end = i === chunks - 1 ? size - 1 : start + chunkSize - 1;
    const body = new Uint8Array(await readMediaRange(video.storageKey, start, end));
    let failures = 0;
    for (;;) {
      let res: Response | null = null;
      try {
        res = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": video.mimeType,
            "Content-Length": String(body.byteLength),
            "Content-Range": `bytes ${start}-${end}/${size}`,
          },
          body,
          signal: AbortSignal.timeout(CHUNK_TIMEOUT_MS),
        });
      } catch {
        res = null;
      }
      if (res && (res.status === 200 || res.status === 201 || res.status === 206)) break;
      if (res && res.status < 500 && res.status !== 429) {
        const text = await res.text().catch(() => "");
        await save(null);
        throw new PublishError(`TikTok video yüklemesi reddedildi (HTTP ${res.status}) ${text.slice(0, 200)}`.trim(), true);
      }
      if (++failures > CHUNK_RETRIES) {
        // Yükleme tamamlanmadı → paylaşım oluşmadı; sonraki deneme baştan.
        await save(null);
        throw new PublishError("TikTok video yüklemesi kesildi; yeniden denenecek.", true);
      }
      await sleep(2000 * 2 ** (failures - 1));
    }
  }

  await save(`tt:pub:${publishId}`);
  return waitPublished(publishId);
}
