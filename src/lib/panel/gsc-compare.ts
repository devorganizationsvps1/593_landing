/** Search Console dönem karşılaştırması (saf hesap). */
import { addDaysYmd, daysInRangeYmd } from "@/lib/date/tr";
import type { GscRow } from "@/lib/integrations/google/gsc";

/**
 * Google arama verisi 2-3 gün geriden gelir. Önceki dönem, bu dönemin verisi
 * olan günleri kadar uzun seçilir; yoksa her zaman düşüş görünürdü.
 */
export function gscPreviousRange(from: string, dailyRows: GscRow[]): { from: string; to: string } | null {
  const last = dailyRows.map((r) => r.keys[0] ?? "").sort().at(-1);
  if (!last || last < from) return null;
  const to = addDaysYmd(from, -1);
  return { from: addDaysYmd(to, -(daysInRangeYmd(from, last) - 1)), to };
}

export type GscTotals = { clicks: number; impressions: number; ctr: number; position: number | null };

/** Günlük satırların toplamı; konum gösterim ağırlıklıdır. */
export function gscTotals(rows: GscRow[]): GscTotals {
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    position: impressions > 0 ? rows.reduce((s, r) => s + r.position * r.impressions, 0) / impressions : null,
  };
}

export type RisingQuery = { query: string; clicks: number; prevClicks: number; position: number; prevPosition: number };

/** İki dönemde de görünen ve tıklaması en az 3 artan aramalar. */
export function risingQueries(current: GscRow[], previous: GscRow[], max = 10): RisingQuery[] {
  const prev = new Map(previous.map((r) => [r.keys[0], r]));
  return current
    .flatMap((r) => {
      const p = prev.get(r.keys[0]);
      return p && r.clicks - p.clicks >= 3
        ? [{ query: r.keys[0] ?? "", clicks: r.clicks, prevClicks: p.clicks, position: r.position, prevPosition: p.position }]
        : [];
    })
    .sort((a, b) => b.clicks - b.prevClicks - (a.clicks - a.prevClicks))
    .slice(0, max);
}
