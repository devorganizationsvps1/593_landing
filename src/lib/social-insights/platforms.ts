/**
 * Hesap analizleri için platformlardan okuma. Yalnız GET; hiçbir şey yazılmaz.
 * Yanıtlar burada ortak biçime çevrilir; video adresi asla alınmaz.
 */
import type { SocialAccount } from "@prisma/client";
import { addDaysYmd, istanbulYmd } from "@/lib/date/tr";
import { readInstagram } from "@/lib/social/meta";
import { readYoutube } from "@/lib/social/youtube";
import { POST_LIMIT, POST_WINDOW_DAYS, enoughPosts, selectPosts } from "./window";
import { fetchInstagramInsights, type IgPostInsight } from "./instagram-insights";
import type { IgDetails, PostFormat, Share } from "./types";

export type FetchedPost = {
  externalId: string;
  format: PostFormat;
  title: string;
  caption: string;
  publishedAt: Date;
  likes: number | null;
  comments: number | null;
  views: number | null;
  saves: number | null;
  shares: number | null;
  totalLikes: number | null;
  totalComments: number | null;
  durationSec: number | null;
  permalink: string | null;
  thumbUrl: string | null;
  /** Instagram; bu sefer okunmadıysa null → kayıttaki değerler korunur. */
  insight?: IgPostInsight | null;
};

export type FetchedDay = { date: string; gained?: number | null; views?: number | null; reach?: number | null };

export type FetchedAccount = {
  /** Adresler süreli; her çekimde tazelenir. */
  pictureUrl: string | null;
  bio: string;
  followers: number | null;
  following: number | null;
  postCount: number | null;
  posts: FetchedPost[];
  days: FetchedDay[];
  /** null → bu sefer okunamadı, eldeki korunur. */
  audience: Share[] | null;
  traffic: Share[] | null;
  /** Okunabilen bölümler; diğerlerinde eldeki korunur. */
  instagram?: Partial<IgDetails>;
  /** Ana veri geldi ama bir bölümü alınamadı. */
  warning: string | null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

/** Kapakta ve listede kullanılan kısa ad: açıklamanın ilk dolu satırı. */
export function titleFrom(caption: string): string {
  const line = caption.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const chars = [...line];
  return chars.length > 90 ? `${chars.slice(0, 89).join("").trimEnd()}…` : line;
}

/* ───────── Instagram ───────── */

export type IgMedia = {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  timestamp?: string;
  thumbnail_url?: string;
  media_url?: string;
  like_count?: number;
  comments_count?: number;
  total_like_count?: number;
  total_comments_count?: number;
  saved_count?: number;
  shares_count?: number;
};

const IG_FIELDS = "id,caption,media_type,media_product_type,permalink,timestamp,thumbnail_url,media_url,like_count,comments_count";
/** Meta'nın 2026'da eklediği alanlar; izin yetmezse onlarsız devam edilir. */
const IG_EXTRA_FIELDS = "total_like_count,total_comments_count,saved_count,shares_count";

export function mapInstagramMedia(m: IgMedia): FetchedPost | null {
  const at = m.timestamp ? new Date(m.timestamp) : null;
  if (!m.id || !at || Number.isNaN(at.getTime())) return null;
  if (m.media_product_type === "STORY" || m.media_product_type === "AD") return null;
  const isVideo = m.media_type === "VIDEO";
  const still = m.thumbnail_url || (isVideo ? null : m.media_url) || null;
  const caption = m.caption ?? "";
  return {
    externalId: m.id,
    format: m.media_type === "CAROUSEL_ALBUM" ? "carousel" : m.media_product_type === "REELS" ? "reel" : isVideo ? "video" : "image",
    title: titleFrom(caption),
    caption,
    publishedAt: at,
    likes: num(m.like_count),
    comments: num(m.comments_count),
    views: null,
    saves: num(m.saved_count),
    shares: num(m.shares_count),
    totalLikes: num(m.total_like_count),
    totalComments: num(m.total_comments_count),
    durationSec: null,
    permalink: m.permalink ?? null,
    // Kaydırmalı gönderinin ilk parçası video olabilir; video adresi kapak yapılmaz.
    thumbUrl: still && !/\.mp4(\?|$)/i.test(still) ? still : null,
  };
}

type IgProfile = { profile_picture_url?: string; biography?: string; followers_count?: number; follows_count?: number; media_count?: number };
type IgPage = { data?: IgMedia[]; paging?: { cursors?: { after?: string }; next?: string } };

export async function fetchInstagram(account: SocialAccount, now: Date, known: ReadonlySet<string>): Promise<FetchedAccount> {
  const id = encodeURIComponent(account.externalId);
  const profile = await readInstagram<IgProfile>(account, id, { fields: "biography,followers_count,follows_count,media_count,profile_picture_url" });
  const posts: FetchedPost[] = [];
  let fields = `${IG_FIELDS},${IG_EXTRA_FIELDS}`;
  let warning: string | null = null;
  let after: string | undefined;
  while (!enoughPosts(posts, now)) {
    const read = () => readInstagram<IgPage>(account, `${id}/media`, { fields, limit: 50, after });
    let page: IgPage;
    try {
      page = await read();
    } catch (err) {
      if (fields === IG_FIELDS) throw err;
      fields = IG_FIELDS;
      page = await read();
      warning = `Kaydetme, paylaşım ve reklam dahil toplamlar alınamadı: ${errorText(err)}`;
    }
    for (const m of page.data ?? []) {
      const post = mapInstagramMedia(m);
      if (post) posts.push(post);
    }
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
    if (!after) break;
  }
  const selected = selectPosts(posts, now);
  const insights = await fetchInstagramInsights((path, params) => readInstagram(account, path, params), id, selected, known, now);
  return {
    pictureUrl: profile.profile_picture_url ?? null,
    bio: profile.biography ?? "",
    followers: num(profile.followers_count),
    following: num(profile.follows_count),
    postCount: num(profile.media_count),
    posts: selected.map((p) => ({ ...p, insight: insights.posts.get(p.externalId) ?? null })),
    // Gelmeyen alan yazılmaz; eldeki gün kaydı boşaltılmaz.
    days: insights.days.map(({ date, reach, gained }) => ({ date, ...(reach == null ? {} : { reach }), ...(gained == null ? {} : { gained }) })),
    audience: null,
    traffic: null,
    instagram: insights.details,
    warning: [warning, insights.warning].filter(Boolean).join(" ") || null,
  };
}

/* ───────── YouTube ───────── */

export type YtVideo = {
  id: string;
  snippet?: { title?: string; description?: string; publishedAt?: string; liveBroadcastContent?: string; thumbnails?: Record<string, { url?: string } | undefined> };
  contentDetails?: { duration?: string };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  status?: { privacyStatus?: string };
};

/** ISO 8601 süre (PT1H2M3S) → saniye. */
export function isoDuration(v: string | undefined): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v ?? "");
  if (!m || !m.slice(1).some(Boolean)) return null;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0));
  return d! * 86_400 + h! * 3600 + min! * 60 + s!;
}

/** `shorts` null → YouTube türü bildirmedi; bir dakikaya kadar olanlar Shorts sayılır. */
export function mapYoutubeVideo(v: YtVideo, shorts: ReadonlySet<string> | null): FetchedPost | null {
  const at = v.snippet?.publishedAt ? new Date(v.snippet.publishedAt) : null;
  const seconds = isoDuration(v.contentDetails?.duration);
  // Gizli / liste dışı videolar ve başlamamış yayınlar analize girmez.
  if (!at || Number.isNaN(at.getTime()) || v.status?.privacyStatus !== "public" || !seconds) return null;
  if (v.snippet?.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") return null;
  const t = v.snippet?.thumbnails ?? {};
  const short = shorts ? shorts.has(v.id) : seconds <= 60;
  return {
    externalId: v.id,
    format: short ? "short" : "video",
    title: v.snippet?.title ?? "",
    caption: v.snippet?.description ?? "",
    publishedAt: at,
    likes: num(v.statistics?.likeCount),
    comments: num(v.statistics?.commentCount),
    views: num(v.statistics?.viewCount),
    saves: null,
    shares: null,
    totalLikes: null,
    totalComments: null,
    durationSec: seconds,
    permalink: short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
    thumbUrl: (t.maxres ?? t.standard ?? t.high ?? t.medium ?? t.default)?.url ?? null,
  };
}

const TRAFFIC_TR: Record<string, string> = {
  SHORTS: "Shorts akışı",
  YT_SEARCH: "YouTube araması",
  RELATED_VIDEO: "Önerilen videolar",
  SUBSCRIBER: "Ana sayfa ve abonelikler",
  YT_CHANNEL: "Kanal sayfası",
  YT_OTHER_PAGE: "Diğer YouTube sayfaları",
  EXT_URL: "Dış bağlantılar",
  NO_LINK_OTHER: "Doğrudan",
  NO_LINK_EMBEDDED: "Sitelere gömülü",
  PLAYLIST: "Oynatma listeleri",
  NOTIFICATION: "Bildirimler",
  ADVERTISING: "YouTube reklamları",
  END_SCREEN: "Bitiş ekranı",
  HASHTAGS: "Etiketler",
  SOUND_PAGE: "Ses sayfaları",
};

type Report = { rows?: Array<Array<string | number>> };

export function parseAudience(r: Report): Share[] {
  return (r.rows ?? []).map(([age, pct]) => ({ name: String(age).replace(/^age/, "").replace(/^65-$/, "65+"), value: num(pct) ?? 0 })).filter((x) => x.value > 0);
}

export function parseTraffic(r: Report): Share[] {
  const rows = (r.rows ?? []).map(([key, views]) => ({ name: TRAFFIC_TR[String(key)] ?? "Diğer", value: num(views) ?? 0 }));
  const total = rows.reduce((n, x) => n + x.value, 0);
  if (!total) return [];
  const merged = new Map<string, number>();
  for (const x of rows) merged.set(x.name, (merged.get(x.name) ?? 0) + (x.value / total) * 100);
  return [...merged].map(([name, value]) => ({ name, value })).filter((x) => x.value >= 0.5).sort((a, b) => b.value - a.value);
}

type YtChannel = {
  items?: Array<{
    snippet?: { description?: string; thumbnails?: Record<string, { url?: string } | undefined> };
    statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string };
    contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }>;
};
type YtPlaylist = { items?: Array<{ contentDetails?: { videoId?: string } }>; nextPageToken?: string };

/** Günlük geçmiş ilk çekimde bu kadar geriden alınır (önceki 90 günle kıyas için). */
const HISTORY_DAYS = POST_WINDOW_DAYS * 2;

export async function fetchYoutube(account: SocialAccount, now: Date): Promise<FetchedAccount> {
  const channel = (await readYoutube<YtChannel>(account, "channels", { part: "snippet,statistics,contentDetails", id: account.externalId })).items?.[0];
  const uploads = channel?.contentDetails?.relatedPlaylists?.uploads;
  if (!channel || !uploads) throw new Error("YouTube kanalı bulunamadı; hesabı yeniden bağlayın.");

  const today = istanbulYmd(now);
  const report = (days: number, params: Record<string, string>) =>
    readYoutube<Report>(account, "reports", { ids: "channel==MINE", startDate: addDaysYmd(today, -days), endDate: today, ...params });
  const [daily, audience, traffic, shortRows] = await Promise.allSettled([
    report(HISTORY_DAYS, { metrics: "views,subscribersGained,subscribersLost", dimensions: "day", sort: "day" }),
    report(POST_WINDOW_DAYS, { metrics: "viewerPercentage", dimensions: "ageGroup", sort: "ageGroup" }),
    report(POST_WINDOW_DAYS, { metrics: "views", dimensions: "insightTrafficSourceType", sort: "-views" }),
    report(HISTORY_DAYS, { metrics: "views", dimensions: "video", filters: "creatorContentType==SHORTS", sort: "-views", maxResults: "200" }),
  ]);
  const shorts = shortRows.status === "fulfilled" ? new Set((shortRows.value.rows ?? []).map(([id]) => String(id))) : null;

  const posts: FetchedPost[] = [];
  let pageToken: string | undefined;
  while (!enoughPosts(posts, now)) {
    const page = await readYoutube<YtPlaylist>(account, "playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "50", ...(pageToken ? { pageToken } : {}) });
    const ids = (page.items ?? []).map((i) => i.contentDetails?.videoId).filter((v): v is string => Boolean(v));
    if (ids.length) {
      const list = await readYoutube<{ items?: YtVideo[] }>(account, "videos", { part: "snippet,contentDetails,statistics,status", id: ids.join(","), maxResults: "50" });
      for (const v of list.items ?? []) {
        const post = mapYoutubeVideo(v, shorts);
        if (post) posts.push(post);
      }
    }
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  posts.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

  const failed = [daily, audience, traffic].find((r) => r.status === "rejected");
  return {
    pictureUrl: (channel.snippet?.thumbnails?.medium ?? channel.snippet?.thumbnails?.default)?.url ?? null,
    bio: channel.snippet?.description ?? "",
    followers: channel.statistics?.hiddenSubscriberCount ? null : num(channel.statistics?.subscriberCount),
    following: null,
    postCount: num(channel.statistics?.videoCount),
    posts: posts.slice(0, POST_LIMIT),
    days:
      daily.status === "fulfilled"
        ? (daily.value.rows ?? []).map(([date, views, gained, lost]) => ({ date: String(date), views: num(views), gained: (num(gained) ?? 0) - (num(lost) ?? 0) }))
        : [],
    audience: audience.status === "fulfilled" ? parseAudience(audience.value) : null,
    traffic: traffic.status === "fulfilled" ? parseTraffic(traffic.value) : null,
    warning: failed?.status === "rejected" ? `Günlük izlenme ve izleyici raporu alınamadı: ${errorText(failed.reason)}` : null,
  };
}
