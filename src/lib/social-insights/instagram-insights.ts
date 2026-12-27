/**
 * Instagram istatistikleri (`instagram_manage_insights`): hesap erişimi, kitle ve gönderi başına
 * erişim. İzin yoksa ya da bir bölüm okunamazsa temel veri etkilenmez.
 */
import type { IgDetails, IgPeriod, Share } from "./types";

type Result = { dimension_values?: string[]; value?: number };
export type IgReport = {
  data?: Array<{
    name?: string;
    values?: Array<{ value?: unknown; end_time?: string }>;
    total_value?: { value?: unknown; breakdowns?: Array<{ results?: Result[] }> };
  }>;
};
export type IgRead = (path: string, params: Record<string, unknown>) => Promise<IgReport>;

export type IgPostInsight = {
  reach: number | null;
  views: number | null;
  saves: number | null;
  shares: number | null;
  follows: number | null;
  profileVisits: number | null;
  avgWatchSec: number | null;
  skipRate: number | null;
};
export type IgDay = { date: string; reach: number | null; gained: number | null };
export type IgInsights = { days: IgDay[]; details: Partial<IgDetails>; posts: Map<string, IgPostInsight>; warning: string | null };

/** Meta tek sorguda en çok 30 gün verir; önceki 90 günle kıyas için altı pencere okunur. */
const WINDOW_SEC = 30 * 86_400;
const WINDOWS = 6;
/** 30 günden kısa dönemler ayrı sorulur: tekil kişi sayısı günlerden toplanamaz. */
const SHORT_DAYS = [7, 14];
const POST_BATCH = 5;
/** Bundan eski gönderinin sayıları artık pek değişmez: bir kez okununca yeniden sorulmaz. */
const POST_REFRESH_DAYS = 30;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const reason = (r: PromiseSettledResult<unknown>) => (r.status === "rejected" ? (r.reason instanceof Error ? r.reason.message : String(r.reason)).slice(0, 200) : null);

/**
 * Tamamlanan son günün bitişi (Pasifik gece yarısı, sn): Instagram günleri buna göre tutar.
 * Bugünün yarım verisi döneme katılırsa kısa dönemler hep düşük görünürdü.
 */
export function lastDayEnd(now: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return Math.floor(now.getTime() / 1000) - (p.hour! * 3600 + p.minute! * 60 + p.second!);
}

/** Tek sayılı ölçüler: `total_value` ya da `values[0]`. */
export function metricValues(r: IgReport): Record<string, number | null> {
  return Object.fromEntries((r.data ?? []).map((m) => [m.name ?? "", num(m.total_value?.value) ?? num(m.values?.[0]?.value)]));
}

/** Günlük dizi. `end_time` günün bitişidir (Pasifik gece yarısı) → ait olduğu gün bir öncekidir. */
export function metricDays(r: IgReport): Array<[string, number]> {
  return (r.data?.[0]?.values ?? []).flatMap((v): Array<[string, number]> => {
    const end = Date.parse(v.end_time ?? "");
    const value = num(v.value);
    return Number.isNaN(end) || value == null ? [] : [[new Date(end - 12 * 3_600_000).toISOString().slice(0, 10), value]];
  });
}

/** Kırılım satırları; aynı ada düşenler toplanır, büyükten küçüğe. */
export function breakdown(r: IgReport, label: (key: string) => string): Share[] {
  const out = new Map<string, number>();
  for (const x of r.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? []) {
    const value = num(x.value);
    const key = x.dimension_values?.[0];
    if (value && key) out.set(label(key), (out.get(label(key)) ?? 0) + value);
  }
  return [...out].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function percents(rows: Share[]): Share[] {
  const total = rows.reduce((n, x) => n + x.value, 0);
  return total ? rows.map((x) => ({ name: x.name, value: (x.value / total) * 100 })) : [];
}

const FOLLOW_TR: Record<string, string> = { FOLLOWER: "Takipçiler", NON_FOLLOWER: "Takip etmeyenler" };
const CONTENT_TR: Record<string, string> = { POST: "Gönderi", FEED: "Gönderi", CAROUSEL_CONTAINER: "Kaydırmalı", REEL: "Reels", REELS: "Reels", STORY: "Hikâye", AD: "Reklam" };
const GENDER_TR: Record<string, string> = { F: "Kadın", M: "Erkek" };

async function readAccount(read: IgRead, id: string, end: number) {
  const path = `${id}/insights`;
  const range = (i: number) => ({ since: end - (i + 1) * WINDOW_SEC, until: end - i * WINDOW_SEC });
  const windows = Array.from({ length: WINDOWS }, (_, i) => range(i));
  const shortWindows = SHORT_DAYS.flatMap((d) => [0, 1].map((i) => ({ since: end - (i + 1) * d * 86_400, until: end - i * d * 86_400 })));
  const sums = [...windows, ...shortWindows];
  const total = (metric: string, extra: Record<string, unknown>) => read(path, { metric, period: "day", metric_type: "total_value", ...extra });
  const people = (by: string) => read(path, { metric: "follower_demographics", period: "lifetime", metric_type: "total_value", breakdown: by });

  // İzin yoksa burada anlaşılır; kalan sorgular boşuna gönderilmez.
  const firstDaily = await read(path, { metric: "reach", period: "day", metric_type: "time_series", ...windows[0] });
  const [daily, totals, views, growth, byFollow, byContent, age, gender, city] = await Promise.all([
    Promise.allSettled(windows.slice(1).map((w) => read(path, { metric: "reach", period: "day", metric_type: "time_series", ...w }))),
    Promise.allSettled(sums.map((w) => total("reach,accounts_engaged,total_interactions,profile_links_taps", w))),
    Promise.allSettled(sums.map((w) => total("views", w))),
    Promise.allSettled([read(path, { metric: "follower_count", period: "day", ...windows[0] })]),
    Promise.allSettled([total("reach", { breakdown: "follow_type", ...windows[0] })]),
    Promise.allSettled([total("reach", { breakdown: "media_product_type", ...windows[0] })]),
    Promise.allSettled([people("age")]),
    Promise.allSettled([people("gender")]),
    Promise.allSettled([people("city")]),
  ]);
  const ok = (r: PromiseSettledResult<IgReport> | undefined) => (r?.status === "fulfilled" ? r.value : null);

  const days = new Map<string, IgDay>();
  const day = (date: string) => days.get(date) ?? days.set(date, { date, reach: null, gained: null }).get(date)!;
  for (const r of [firstDaily, ...daily.map(ok)]) for (const [date, v] of r ? metricDays(r) : []) day(date).reach = v;
  const growthReport = ok(growth[0]);
  for (const [date, v] of growthReport ? metricDays(growthReport) : []) day(date).gained = v;

  const totalsOf = sums.map((_, i): IgPeriod => {
    const t = metricValues(ok(totals[i]) ?? {});
    return {
      reach: t.reach ?? null,
      views: metricValues(ok(views[i]) ?? {}).views ?? null,
      engaged: t.accounts_engaged ?? null,
      interactions: t.total_interactions ?? null,
      linkTaps: t.profile_links_taps ?? null,
    };
  });
  const details: Partial<IgDetails> = {};
  const filled = (list: IgPeriod[]) => list.some((p) => Object.values(p).some((v) => v != null));
  const periods = totalsOf.slice(0, WINDOWS);
  if (filled(periods)) details.periods = periods;
  const short = SHORT_DAYS.map((d, i) => [String(d), totalsOf.slice(WINDOWS + i * 2, WINDOWS + i * 2 + 2)] as const).filter(([, list]) => filled(list));
  if (short.length) details.short = Object.fromEntries(short);
  const put = (key: "reachBy" | "contentReach" | "ages" | "genders" | "cities", r: IgReport | null, make: (r: IgReport) => Share[]) => {
    const rows = r ? make(r) : [];
    if (rows.length) details[key] = rows;
  };
  put("reachBy", ok(byFollow[0]), (r) => breakdown(r, (k) => FOLLOW_TR[k] ?? "Bilinmiyor"));
  put("contentReach", ok(byContent[0]), (r) => breakdown(r, (k) => CONTENT_TR[k] ?? "Diğer"));
  put("ages", ok(age[0]), (r) => percents(breakdown(r, (k) => k)).sort((a, b) => a.name.localeCompare(b.name)));
  put("genders", ok(gender[0]), (r) => percents(breakdown(r, (k) => GENDER_TR[k] ?? "Belirtilmemiş")));
  // Şehir "İzmir, İzmir Province" biçiminde gelir; Meta yalnız ilk 45 şehri verir.
  put("cities", ok(city[0]), (r) => percents(breakdown(r, (k) => k.split(",")[0]!.trim())).slice(0, 8));

  // Kitle 100 takipçinin altında verilmez; bu bir sorun sayılmaz.
  const failed = [...daily, ...totals.slice(0, 2), ...views.slice(0, 2)].map(reason).find(Boolean) ?? null;
  return { days: [...days.values()], details, warning: failed && `Instagram istatistiklerinin bir bölümü alınamadı: ${failed}` };
}

const BASIC = "reach,saved,shares";
const POST_METRICS = { reel: `${BASIC},views,ig_reels_avg_watch_time,reels_skip_rate`, other: `${BASIC},views,follows,profile_visits` };

type PostRef = { externalId: string; format: string; publishedAt: Date };

async function readPosts(read: IgRead, posts: PostRef[]): Promise<{ posts: Map<string, IgPostInsight>; warning: string | null }> {
  const out = new Map<string, IgPostInsight>();
  let failure: string | null = null;
  const one = async (p: PostRef) => {
    const path = `${encodeURIComponent(p.externalId)}/insights`;
    const v = metricValues(
      // Bir ölçü o türde desteklenmezse Meta isteğin tamamını reddeder → temel ölçülerle yinelenir.
      await read(path, { metric: p.format === "reel" ? POST_METRICS.reel : POST_METRICS.other }).catch(() => read(path, { metric: BASIC })),
    );
    if (v.reach == null) return;
    const watch = v.ig_reels_avg_watch_time;
    out.set(p.externalId, {
      reach: v.reach,
      views: v.views ?? null,
      saves: v.saved ?? null,
      shares: v.shares ?? null,
      follows: v.follows ?? null,
      profileVisits: v.profile_visits ?? null,
      avgWatchSec: watch == null ? null : watch / 1000,
      skipRate: v.reels_skip_rate ?? null,
    });
  };
  for (let i = 0; i < posts.length; i += POST_BATCH) {
    const done = await Promise.allSettled(posts.slice(i, i + POST_BATCH).map(one));
    failure ??= done.map(reason).find(Boolean) ?? null;
    // Hiçbiri okunamıyorsa sorun gönderide değildir; kalanlar için Meta yorulmaz.
    if (done.every((r) => r.status === "rejected")) break;
  }
  return { posts: out, warning: failure && !out.size ? `Gönderi erişimleri alınamadı: ${failure}` : null };
}

/** `known`: erişimi daha önce okunmuş gönderiler; yalnız yenileri tazelenir. */
export async function fetchInstagramInsights(read: IgRead, id: string, posts: PostRef[], known: ReadonlySet<string>, now: Date): Promise<IgInsights> {
  let account: Awaited<ReturnType<typeof readAccount>>;
  try {
    account = await readAccount(read, id, lastDayEnd(now));
  } catch (err) {
    return { days: [], details: {}, posts: new Map(), warning: `Erişim ve kitle verisi alınamadı: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}` };
  }
  const fresh = now.getTime() - POST_REFRESH_DAYS * 86_400_000;
  const result = await readPosts(read, posts.filter((p) => !known.has(p.externalId) || p.publishedAt.getTime() > fresh));
  return { days: account.days, details: account.details, posts: result.posts, warning: account.warning ?? result.warning };
}
