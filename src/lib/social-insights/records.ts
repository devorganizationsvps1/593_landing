/** Kayıtlı satırları sayfa biçimine çeviren saf kurallar. */
import { addDaysYmd } from "@/lib/date/tr";
import type { DailyPoint, InsightAd } from "./types";

/** instagram.com/p/<kod>, /reel/<kod>, /<kullanıcı>/p/<kod> → kod. Reklam ve gönderi bununla eşleşir. */
export function postShortcode(url: string | null | undefined): string | null {
  return /^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)/i.exec(url ?? "")?.[1] ?? null;
}

type DayRow = { date: string; followers: number | null; gained: number | null; views: number | null; reach?: number | null };

/** Bugün dahil son `days` günün kesintisiz dizisi. Artış platformdan, yoksa toplamların farkından. */
export function toDaily(rows: DayRow[], today: string, days: number): DailyPoint[] {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const useGained = rows.some((r) => r.gained != null);
  const from = addDaysYmd(today, -(days - 1));
  let last: number | null = null;
  for (const r of rows) if (r.date < from && r.followers != null) last = r.followers;
  return Array.from({ length: days }, (_, i) => {
    const date = addDaysYmd(from, i);
    const r = byDate.get(date);
    let gain = r?.gained ?? null;
    if (r?.followers != null) {
      if (!useGained && last != null) gain = r.followers - last;
      last = r.followers;
    }
    return { date, followers: gain, views: r?.views ?? null, reach: r?.reach ?? null };
  });
}

export function summarizeAds(opts: {
  ads: Array<{ adId: string; code: string; active: boolean }>;
  rows: Array<{ adId: string; date: string; spend: number; impressions: number; clicks: number; conversions: number }>;
  versions: Array<{ adId: string; from: string; current: boolean }>;
  currency: string;
}): Map<string, InsightAd> {
  // Reklam sonradan bu gönderiye geçtiyse önceki kreatifin harcaması gönderiye yazılmaz.
  const changed = new Set(opts.versions.filter((v) => !v.current).map((v) => v.adId));
  const since = new Map(opts.versions.filter((v) => v.current && changed.has(v.adId)).map((v) => [v.adId, v.from]));
  const out = new Map<string, InsightAd>();
  for (const ad of opts.ads) {
    const acc = out.get(ad.code) ?? { active: false, ads: 0, spend: 0, impressions: 0, clicks: 0, conversions: 0, from: null, to: null, currency: opts.currency };
    acc.ads += 1;
    acc.active ||= ad.active;
    for (const r of opts.rows) {
      if (r.adId !== ad.adId || r.date < (since.get(ad.adId) ?? "")) continue;
      acc.spend += r.spend;
      acc.impressions += r.impressions;
      acc.clicks += r.clicks;
      acc.conversions += r.conversions;
      if (r.spend > 0) {
        if (!acc.from || r.date < acc.from) acc.from = r.date;
        if (!acc.to || r.date > acc.to) acc.to = r.date;
      }
    }
    out.set(ad.code, acc);
  }
  return out;
}
