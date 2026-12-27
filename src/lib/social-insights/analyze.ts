/**
 * "Tutan içerik" kuralları. Her içerik, aynı türdeki içeriklerin ortancasıyla
 * kıyaslanır: Reels'i görselle, uzun videoyu Short'la yarıştırmayız.
 */
import type { DailyPoint, IgPeriod, InsightAccount, InsightPlatform, InsightPost, PostFormat } from "./types";
import { DATA_LAG_DAYS } from "./window";

const DAY = 86_400_000;
/** Bu kadar günlük olmayan içerik henüz sayı toplar; kıyasa ve sıralamaya girmez. */
export const MATURE_DAYS = 3;
/** Kendi türünün ortancasının en az bu katı → "tutan". */
export const WINNER_LIFT = 1.5;
/** Bundan az içerikle örüntü çıkarılmaz. */
export const MIN_GROUP = 3;
const PATTERN_RATIO = 1.2;

export const FORMAT_LABEL: Record<PostFormat, string> = {
  image: "Görsel",
  carousel: "Kaydırmalı",
  reel: "Reels",
  video: "Video",
  short: "Shorts",
};

export const WEEKDAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const SLOTS: Array<[number, string]> = [
  [6, "Gece (00-06)"],
  [12, "Sabah (06-12)"],
  [17, "Öğleden sonra (12-17)"],
  [21, "Akşam (17-21)"],
  [24, "Geç saat (21-24)"],
];

export type ScoredPost = InsightPost & {
  score: number | null;
  /** Kendi türünün ortancasına oran; henüz yeniyse ya da ortanca yoksa null. */
  lift: number | null;
  winner: boolean;
};

export type PatternKind = "format" | "weekday" | "slot";
export type PatternRow = { name: string; ratio: number; count: number };
export type Patterns = Record<PatternKind, PatternRow[]>;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Instagram: reklam hariç beğeni + yorum (erişim her hesapta gelmez). YouTube: izlenme. Bilinmiyorsa null. */
export function postScore(platform: InsightPlatform, p: InsightPost): number | null {
  if (platform === "youtube") return p.views;
  return p.likes == null ? null : p.likes + (p.comments ?? 0);
}

const isMature = (p: InsightPost, now: number) => now - Date.parse(p.publishedAt) >= MATURE_DAYS * DAY;

export function scorePosts(platform: InsightPlatform, posts: InsightPost[], now: number): ScoredPost[] {
  const mature = posts.filter((p) => isMature(p, now));
  const scoresOf = (list: InsightPost[]) => list.map((p) => postScore(platform, p)).filter((v): v is number => v != null);
  const all = median(scoresOf(mature));
  const byFormat = new Map<PostFormat, number | null>();
  for (const f of new Set(mature.map((p) => p.format))) {
    const same = mature.filter((p) => p.format === f);
    byFormat.set(f, same.length >= MIN_GROUP ? median(scoresOf(same)) : all);
  }
  return posts.map((p) => {
    const score = postScore(platform, p);
    const base = isMature(p, now) ? byFormat.get(p.format) : null;
    const lift = base && score != null ? score / base : null;
    return { ...p, score, lift, winner: lift != null && lift >= WINNER_LIFT };
  });
}

/** Türkiye saati yıl boyu UTC+3. */
function istanbul(iso: string): Date {
  return new Date(Date.parse(iso) + 3 * 3_600_000);
}
export const weekdayOf = (iso: string) => WEEKDAYS[(istanbul(iso).getUTCDay() + 6) % 7]!;
export function slotOf(iso: string): string {
  const h = istanbul(iso).getUTCHours();
  return SLOTS.find(([end]) => h < end)![1];
}

function keyOf(kind: PatternKind, p: InsightPost): string {
  if (kind === "format") return FORMAT_LABEL[p.format];
  return kind === "weekday" ? weekdayOf(p.publishedAt) : slotOf(p.publishedAt);
}

/** Gruplama: her grubun ortancası, tüm içeriklerin ortancasına oranla. `keyOf` null → içerik dışarıda. */
export function groupPosts(posts: ScoredPost[], keyOf: (p: ScoredPost) => string | null, value = (p: ScoredPost) => p.lift!): PatternRow[] {
  const mature = posts.filter((p) => p.lift != null && keyOf(p) != null);
  const base = median(mature.map(value));
  if (!base) return [];
  const groups = new Map<string, number[]>();
  for (const p of mature) {
    const k = keyOf(p)!;
    groups.set(k, [...(groups.get(k) ?? []), value(p)]);
  }
  return [...groups]
    .filter(([, v]) => v.length >= MIN_GROUP)
    .map(([name, v]) => ({ name, ratio: median(v)! / base, count: v.length }))
    .sort((a, b) => b.ratio - a.ratio);
}

export function findPatterns(posts: ScoredPost[]): Patterns {
  // Türler birbirleriyle ham sayı üzerinden, diğerleri türden arındırılmış oranla kıyaslanır.
  const group = (kind: PatternKind, value?: (p: ScoredPost) => number) => groupPosts(posts, (p) => keyOf(kind, p), value);
  return {
    format: group("format", (p) => p.score!),
    weekday: group("weekday"),
    slot: group("slot"),
  };
}

export type Finding = { kind: PatternKind; name: string; ratio: number; count: number };

/** Hesabın normalinden belirgin iyi gruplar, en güçlüsü önce; tür başına bir tane. */
export function topFindings(patterns: Patterns): Finding[] {
  return (Object.keys(patterns) as PatternKind[])
    .flatMap((kind) => {
      const best = patterns[kind][0];
      return best && patterns[kind].length > 1 && best.ratio >= PATTERN_RATIO ? [{ kind, ...best }] : [];
    })
    .sort((a, b) => b.ratio - a.ratio);
}

export type Trait = { kind: PatternKind; name: string; ratio: number | null };

/** İçeriğin türü ve zamanı; her birinin hesaptaki genel gidişi (az örnekte null). */
export function postTraits(post: ScoredPost, patterns: Patterns): Trait[] {
  return (["format", "weekday", "slot"] as const).map((kind) => {
    const name = keyOf(kind, post);
    return { kind, name, ratio: patterns[kind].find((r) => r.name === name)?.ratio ?? null };
  });
}

export type PostComparison = {
  /** Aynı türdeki olgun içerikler arasında sırası (1 = en iyi). */
  rank: number;
  peers: number;
  /** Aynı türün ortancasına oran. */
  views: number | null;
  likes: number | null;
  comments: number | null;
};

/** Aynı türdeki içeriklerle kıyas; yeni içerikte ya da yeterli örnek yoksa null. */
export function comparePost(post: ScoredPost, scored: ScoredPost[]): PostComparison | null {
  if (post.lift == null) return null;
  const peers = scored.filter((p) => p.lift != null && p.format === post.format);
  if (peers.length < MIN_GROUP) return null;
  const ratio = (pick: (p: ScoredPost) => number | null) => {
    const own = pick(post);
    const base = median(peers.map(pick).filter((v): v is number => v != null));
    return own == null || !base ? null : own / base;
  };
  return {
    rank: peers.filter((p) => p.score! > post.score!).length + 1,
    peers: peers.length,
    views: ratio((p) => p.views),
    likes: ratio((p) => p.likes),
    comments: ratio((p) => p.comments),
  };
}

/** Instagram: takipçiye oranla; YouTube: izlenmeye oranla (%). */
export function engagementRate(p: InsightPost, followers: number | null): number | null {
  const base = p.views ?? followers;
  return base && p.likes != null ? ((p.likes + (p.comments ?? 0)) / base) * 100 : null;
}

export type PeriodStats = {
  posts: number;
  winners: number;
  medianScore: number | null;
  /** (beğeni + yorum) / takipçi, içerik başına ortanca, %. */
  engagementRate: number | null;
  /** Dönemde hiç günlük kayıt yoksa null. */
  followerGain: number | null;
  /** Dönemin en az %90'ında günlük kayıt var: önceki dönemle kıyaslanabilir. */
  dailyComplete: boolean;
  views: number | null;
};

export function periodPosts<T extends InsightPost>(posts: T[], days: number, now: number, offset = 0): T[] {
  const end = now - offset * days * DAY;
  return posts.filter((p) => {
    const t = Date.parse(p.publishedAt);
    return t <= end && t > end - days * DAY;
  });
}

/** Dönemin günleri. Platform son günleri henüz vermediyse dönem, verisi gelen son günde biter. */
export function dailyWindow(daily: DailyPoint[], key: "followers" | "views" | "reach", days: number, offset = 0): DailyPoint[] {
  let end = daily.length;
  while (end > daily.length - DATA_LAG_DAYS && end > 0 && daily[end - 1]![key] == null) end--;
  // Bu kadar geride de veri yoksa gecikme değil eksik kayıttır; takvim kaydırılmaz.
  if (end === 0 || daily[end - 1]![key] == null) end = daily.length;
  return daily.slice(Math.max(0, end - days * (offset + 1)), Math.max(0, end - days * offset));
}

/** Instagram hesap toplamı; tekil kişi sayan ölçüler 30 günden uzun dönemde toplanamaz → null. */
export function instagramTotal(account: InsightAccount, key: keyof IgPeriod, days: number, offset = 0): number | null {
  const ig = account.instagram;
  if (!ig) return null;
  if (days < 30) return ig.short[days]?.[offset]?.[key] ?? null;
  if (days > 30 && (key === "reach" || key === "engaged")) return null;
  const n = days / 30;
  const values = ig.periods.slice(offset * n, (offset + 1) * n).map((p) => p[key]);
  return values.length === n && values.every((v) => v != null) ? values.reduce<number>((a, v) => a + v!, 0) : null;
}

export function periodStats(account: InsightAccount, scored: ScoredPost[], days: number, now: number, offset = 0, posts = periodPosts(scored, days, now, offset)): PeriodStats {
  const daily = dailyWindow(account.daily, "followers", days, offset);
  const views = dailyWindow(account.daily, "views", days, offset);
  const rates = posts.map((p) => engagementRate({ ...p, views: null }, account.followers)).filter((v): v is number => v != null);
  const gains = daily.map((d) => d.followers).filter((v): v is number => v != null);
  return {
    posts: posts.length,
    winners: posts.filter((p) => p.winner).length,
    medianScore: median(posts.map((p) => p.score).filter((v): v is number => v != null)),
    engagementRate: median(rates),
    followerGain: gains.length ? gains.reduce((n, v) => n + v, 0) : null,
    dailyComplete: gains.length >= days * 0.9,
    views: views.some((d) => d.views != null) ? views.reduce((n, d) => n + (d.views ?? 0), 0) : null,
  };
}

export function formatLift(v: number): string {
  return new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
}
