/**
 * "Facebook ile bağlan": markanın Facebook sayfası + bağlı Instagram hesabı,
 * sayfayı yöneten kişinin Facebook girişiyle bağlanır (sayfanın ajans BM'sinde
 * system user'a atanması gerekmez).
 *
 * Akış: panel → /api/social/oauth/meta/start → Facebook izin ekranı →
 * /api/social/oauth/meta/callback → uzun ömürlü kullanıcı token'ı kısa süreli,
 * şifreli bir çerezde bekler → marka sayfasında sayfa seçilir → seçilen sayfanın
 * token'ı hesaba şifreli yazılır. Kullanıcı token'ı DB'ye yazılmaz.
 *
 * Uzun ömürlü kullanıcı token'ından alınan sayfa token'ının süresi dolmaz;
 * şifre değişir ya da izin kaldırılırsa düşer (→ yeniden bağlanır).
 */
import { openToken, sealToken } from "@/lib/crypto/token-box";

const VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;

/** Sayfa listesi + yayın için istenen izinler. */
export const META_LOGIN_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  // Paylaşılmış gönderiyi Instagram'dan kaldırmak için.
  "instagram_manage_contents",
  // İşletme portföyüne ait sayfaların listede görünmesi için.
  "business_management",
] as const;

export const META_OAUTH_HINT = "META_APP_ID / META_APP_SECRET tanımlı değil.";

function creds(): { id: string; secret: string } | null {
  const id = process.env.META_APP_ID?.trim();
  const secret = process.env.META_APP_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function metaOAuthConfigured(): boolean {
  return creds() != null;
}

/** UI için: düğme gösterilsin mi, gösterilmiyorsa neden. */
export function metaOAuthAvailability(): { ready: boolean; hint: string | null } {
  const ready = metaOAuthConfigured();
  return { ready, hint: ready ? null : META_OAUTH_HINT };
}

export function metaAuthorizeUrl(opts: { state: string; redirectUri: string }): string {
  const c = creds();
  if (!c) throw new Error(META_OAUTH_HINT);
  const q = new URLSearchParams({
    client_id: c.id,
    redirect_uri: opts.redirectUri,
    state: opts.state,
    response_type: "code",
  });
  // "Facebook Login for Business" yapılandırması varsa izinler oradan gelir.
  const configId = process.env.META_LOGIN_CONFIG_ID?.trim();
  if (configId) q.set("config_id", configId);
  else q.set("scope", META_LOGIN_SCOPES.join(","));
  return `https://www.facebook.com/${VERSION}/dialog/oauth?${q}`;
}

type TokenResp = { access_token?: string; error?: { message?: string } };

async function tokenCall(params: Record<string, string>): Promise<string> {
  const res = await fetch(`${GRAPH}/oauth/access_token?${new URLSearchParams(params)}`);
  const json = (await res.json().catch(() => null)) as TokenResp | null;
  if (!json?.access_token) throw new Error(json?.error?.message || `Meta HTTP ${res.status}`);
  return json.access_token;
}

/** Yetkilendirme kodu → uzun ömürlü (~60 gün) kullanıcı token'ı. */
export async function exchangeMetaCode(code: string, redirectUri: string): Promise<string> {
  const c = creds();
  if (!c) throw new Error(META_OAUTH_HINT);
  const short = await tokenCall({ client_id: c.id, client_secret: c.secret, redirect_uri: redirectUri, code });
  return tokenCall({
    grant_type: "fb_exchange_token",
    client_id: c.id,
    client_secret: c.secret,
    fb_exchange_token: short,
  });
}

/* ───────────────────────── sayfa seçimi bekleyen giriş ───────────────────────── */

export const META_PENDING_COOKIE = "social_meta_pending";
/** Yalnızca sayfa listesi / bağlama uçlarına gönderilir. */
export const META_PENDING_PATH = "/api/panel";
export const META_PENDING_TTL_SEC = 15 * 60;

type Pending = {
  /** Marka slug'ı. */
  t: string;
  /** Girişi başlatan staff kullanıcı id'si. */
  u: string;
  /** Uzun ömürlü kullanıcı token'ı. */
  k: string;
  /** Bitiş (unix sn). */
  e: number;
};

export function sealMetaPending(opts: { tenantSlug: string; userId: string; userToken: string }): string {
  const p: Pending = {
    t: opts.tenantSlug,
    u: opts.userId,
    k: opts.userToken,
    e: Math.floor(Date.now() / 1000) + META_PENDING_TTL_SEC,
  };
  return sealToken(JSON.stringify(p));
}

/**
 * Çerezdeki bekleyen girişi çözer; başka marka / başka kullanıcı / süresi
 * dolmuşsa null.
 */
export function openMetaPending(
  cookie: string | null | undefined,
  expect: { tenantSlug: string; userId: string },
): string | null {
  const raw = openToken(cookie);
  if (!raw) return null;
  let p: Pending;
  try {
    p = JSON.parse(raw) as Pending;
  } catch {
    return null;
  }
  if (!p || typeof p.k !== "string" || typeof p.e !== "number") return null;
  if (p.e * 1000 < Date.now() || p.t !== expect.tenantSlug || p.u !== expect.userId) return null;
  return p.k;
}

export const META_PENDING_EXPIRED = "Facebook girişinin süresi doldu — “Facebook ile bağlan” ile tekrar giriş yapın.";
