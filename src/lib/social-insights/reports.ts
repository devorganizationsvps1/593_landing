/** Aylık özet, paylaşım düzeni, zaman haritası, uzunluk ve reklam kıyasları (saf). */
import { addDaysYmd, daysInRangeYmd, istanbulYmd, startOfIstanbulMonthYmd, startOfWeekMondayYmd, subMonthsYmd } from "@/lib/date/tr";
import { MIN_GROUP, SLOTS, WEEKDAYS, groupPosts, median, slotOf, weekdayOf, type PatternRow, type ScoredPost } from "./analyze";
import type { InsightAccount } from "./types";
import { POST_LIMIT, POST_MIN, POST_WINDOW_DAYS } from "./window";

const dayOf = (p: { publishedAt: string }) => istanbulYmd(new Date(p.publishedAt));
const notNull = (v: number | null): v is number => v != null;

/** Elimizdeki gönderilerin eksiksiz olduğu ilk gün; null → hesabın tüm geçmişi var. */
export function coveredFrom(posts: Array<{ publishedAt: string }>, now: number): string | null {
  if (posts.length < POST_MIN) return null;
  const oldest = posts.map(dayOf).sort()[0]!;
  // Pencere saatiyle kesildiği için ilk gün yarım olabilir.
  const full = addDaysYmd(oldest, 1);
  const window = addDaysYmd(istanbulYmd(new Date(now)), -POST_WINDOW_DAYS + 1);
  return posts.length >= POST_LIMIT ? full : full < window ? full : window;
}

/* ───────── Aylık özet ───────── */

export type MonthStats = {
  posts: number;
  winners: number;
  /** Gönderi başına ortanca (IG: beğeni + yorum, YT: izlenme). */
  medianScore: number | null;
  likes: number;
  comments: number;
  /** Günlük kayıt yoksa null. */
  followerGain: number | null;
  /** Dönemin en az %90'ında günlük kayıt var. */
  gainComplete: boolean;
  views: number | null;
};

export type MonthReport = {
  from: string;
  to: string;
  /** Ay sürüyor: önceki ayın aynı günleriyle kıyaslanır. */
  partial: boolean;
  current: MonthStats;
  /** null → önceki ayın gönderileri eksik. */
  previous: MonthStats | null;
  best: ScoredPost[];
  worst: ScoredPost[];
};

function rangeStats(account: InsightAccount, posts: ScoredPost[], from: string, to: string): MonthStats {
  const inside = posts.filter((p) => dayOf(p) >= from && dayOf(p) <= to);
  const daily = account.daily.filter((d) => d.date >= from && d.date <= to);
  const gains = daily.map((d) => d.followers).filter(notNull);
  const views = daily.map((d) => d.views).filter(notNull);
  const sum = (list: number[]) => list.reduce((n, v) => n + v, 0);
  return {
    posts: inside.length,
    winners: inside.filter((p) => p.winner).length,
    medianScore: median(inside.map((p) => p.score).filter(notNull)),
    likes: sum(inside.map((p) => p.likes ?? 0)),
    comments: sum(inside.map((p) => p.comments ?? 0)),
    followerGain: gains.length ? sum(gains) : null,
    gainComplete: gains.length >= daysInRangeYmd(from, to) * 0.9,
    views: views.length ? sum(views) : null,
  };
}

/** Raporu çıkarılabilen aylar (ayın ilk günü), yeniden eskiye. */
export function reportMonths(posts: ScoredPost[], now: number): string[] {
  const current = startOfIstanbulMonthYmd(istanbulYmd(new Date(now)));
  const covered = coveredFrom(posts, now);
  const months = [0, 1, 2].map((n) => subMonthsYmd(current, n));
  return months.filter((m) => m === current || ((covered == null || m >= covered) && posts.some((p) => dayOf(p).slice(0, 7) === m.slice(0, 7))));
}

export function monthReport(account: InsightAccount, posts: ScoredPost[], month: string, now: number): MonthReport {
  const today = istanbulYmd(new Date(now));
  const end = addDaysYmd(subMonthsYmd(month, -1), -1);
  const partial = today < end;
  const to = partial ? today : end;
  const prevFrom = subMonthsYmd(month, 1);
  const prevEnd = addDaysYmd(month, -1);
  const sameDay = addDaysYmd(prevFrom, daysInRangeYmd(month, to) - 1);
  const covered = coveredFrom(posts, now);
  const ranked = posts.filter((p) => p.lift != null && dayOf(p) >= month && dayOf(p) <= to).sort((a, b) => b.lift! - a.lift!);
  const best = ranked.slice(0, 3);
  return {
    from: month,
    to,
    partial,
    current: rangeStats(account, posts, month, to),
    previous: covered == null || prevFrom >= covered ? rangeStats(account, posts, prevFrom, partial && sameDay < prevEnd ? sameDay : prevEnd) : null,
    best,
    worst: ranked.slice(3).reverse().slice(0, 3),
  };
}

export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month));

/* ───────── Paylaşım düzeni ───────── */

export type Rhythm = {
  weeks: Array<{ start: string; count: number }>;
  /** Tamamlanan haftaların ortalaması. */
  perWeek: number | null;
  /** Hiç paylaşım yoksa null. */
  idleDays: number | null;
  /** Alışılmış aralığın çok üstünde sessizlik. */
  silent: boolean;
  /** Sık ve seyrek haftalarda gönderi başına ilgi; kıyas için az örnekte null. */
  busy: { from: number; busy: number; quiet: number } | null;
};

export function idleDays(posts: Array<{ publishedAt: string }>, now: number): number | null {
  if (!posts.length) return null;
  const last = posts.map(dayOf).sort().at(-1)!;
  return Math.max(0, daysInRangeYmd(last, istanbulYmd(new Date(now))) - 1);
}

export function postingRhythm(posts: ScoredPost[], now: number): Rhythm {
  const thisWeek = startOfWeekMondayYmd(istanbulYmd(new Date(now)));
  const covered = coveredFrom(posts, now);
  const oldest = posts.map(dayOf).sort()[0];
  const weekOf = (p: ScoredPost) => startOfWeekMondayYmd(dayOf(p));
  const weeks = Array.from({ length: 13 }, (_, i) => addDaysYmd(thisWeek, (i - 12) * 7))
    .filter((w) => oldest != null && (covered == null ? addDaysYmd(w, 6) >= oldest : w >= covered))
    .map((start) => ({ start, count: posts.filter((p) => weekOf(p) === start).length }));
  const full = weeks.filter((w) => w.start < thisWeek);
  const perWeek = full.length ? full.reduce((n, w) => n + w.count, 0) / full.length : null;
  const idle = idleDays(posts, now);

  const middle = median(full.map((w) => w.count));
  const count = new Map(full.map((w) => [w.start, w.count]));
  const rated = posts.filter((p) => p.lift != null && count.has(weekOf(p)));
  const lifts = (pick: (n: number) => boolean) => rated.filter((p) => pick(count.get(weekOf(p))!)).map((p) => p.lift!);
  const busyLifts = middle == null ? [] : lifts((n) => n > middle);
  const quietLifts = middle == null ? [] : lifts((n) => n <= middle);
  return {
    weeks,
    perWeek,
    idleDays: idle,
    silent: idle != null && idle > Math.max(7, perWeek ? (7 / perWeek) * 2 : 0),
    busy: busyLifts.length >= MIN_GROUP && quietLifts.length >= MIN_GROUP
      ? { from: Math.floor(middle!) + 1, busy: median(busyLifts)!, quiet: median(quietLifts)! }
      : null,
  };
}

/* ───────── Gün ve saat haritası ───────── */

export type HeatCell = { count: number; lift: number | null };
export const SLOT_NAMES = SLOTS.map(([, name]) => name);

/** Satır: gün, sütun: saat aralığı. Tek gönderilik hücrede oran verilmez. */
export function timeMap(posts: ScoredPost[]): Array<{ day: string; cells: HeatCell[] }> {
  const rated = posts.filter((p) => p.lift != null);
  return WEEKDAYS.map((day) => ({
    day,
    cells: SLOT_NAMES.map((slot) => {
      const lifts = rated.filter((p) => weekdayOf(p.publishedAt) === day && slotOf(p.publishedAt) === slot).map((p) => p.lift!);
      return { count: lifts.length, lift: lifts.length >= 2 ? median(lifts) : null };
    }),
  }));
}

/* ───────── Açıklama ve süre ───────── */

type Bucket = [max: number, label: string];
const CAPTION: Bucket[] = [[0, "Açıklamasız"], [125, "Kısa (1-125 karakter)"], [500, "Orta (126-500)"], [Infinity, "Uzun (500+)"]];
const SHORT_VIDEO: Bucket[] = [[15, "15 sn'ye kadar"], [30, "16-30 sn"], [60, "31-60 sn"], [Infinity, "1 dk'dan uzun"]];
const LONG_VIDEO: Bucket[] = [[300, "Video, 5 dk'ya kadar"], [600, "Video, 5-10 dk"], [1200, "Video, 10-20 dk"], [Infinity, "Video, 20 dk'dan uzun"]];

function buckets(posts: ScoredPost[], order: Bucket[], size: (p: ScoredPost) => number | null): PatternRow[] {
  const rows = groupPosts(posts, (p) => {
    const n = size(p);
    return n == null ? null : order.find(([max]) => n <= max)![1];
  });
  return order.flatMap(([, label]) => rows.find((r) => r.name === label) ?? []);
}

export const captionLengths = (posts: ScoredPost[]) => buckets(posts, CAPTION, (p) => [...p.caption.trim()].length);
export const videoLengths = (posts: ScoredPost[]) => [
  ...buckets(posts, SHORT_VIDEO, (p) => (p.format === "video" ? null : p.durationSec)),
  ...buckets(posts, LONG_VIDEO, (p) => (p.format === "video" ? p.durationSec : null)),
];

/* ───────── Reklam ve organik ───────── */

export type AdGroup = { posts: number; spend: number; impressions: number; clicks: number; conversions: number; ctr: number | null; cpc: number | null; cpa: number | null };
export type AdComparison = {
  /** Harcaması olan gönderiler, çoktan aza. */
  posts: ScoredPost[];
  winners: AdGroup;
  others: AdGroup;
  /** Her iki grupta da yeterli gönderi var. */
  comparable: boolean;
};

export function adGroup(posts: ScoredPost[]): AdGroup {
  const total = (key: "spend" | "impressions" | "clicks" | "conversions") => posts.reduce((n, p) => n + (p.ad?.[key] ?? 0), 0);
  const [spend, impressions, clicks, conversions] = [total("spend"), total("impressions"), total("clicks"), total("conversions")];
  return {
    posts: posts.length, spend, impressions, clicks, conversions,
    ctr: impressions ? (clicks / impressions) * 100 : null,
    cpc: clicks ? spend / clicks : null,
    cpa: conversions ? spend / conversions : null,
  };
}

export function compareAds(posts: ScoredPost[]): AdComparison {
  const used = posts.filter((p) => p.ad && p.ad.spend > 0).sort((a, b) => b.ad!.spend - a.ad!.spend);
  const winners = used.filter((p) => p.winner);
  const others = used.filter((p) => p.lift != null && !p.winner);
  return { posts: used, winners: adGroup(winners), others: adGroup(others), comparable: winners.length >= MIN_GROUP && others.length >= MIN_GROUP };
}
