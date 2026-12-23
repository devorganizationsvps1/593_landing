import { addDaysYmd, daysInRangeYmd } from "@/lib/date/tr";
import { isMeaningfulChangeSince } from "@/lib/panel/meta-creative-period";
import { addRow, emptyTotals, metricsOf, type AdDestination, type CreativeFormat, type Metrics, type RawRow, type Totals } from "./core";

/** Sürüm metriklerinin geriye bakış sınırı (gün). */
export const CREATIVE_HISTORY_DAYS = 90;
/** Yeni sürüm bu eşiklerin altındaysa kıyas erken sayılır. */
const MIN_DAYS = 3;
const MIN_IMPRESSIONS = 1000;

/** Reklamın bir kreatif sürümü ve yayında kaldığı günlerin metrikleri. */
export type CreativeVersion = {
  /** 1 = kayıtlı ilk sürüm. */
  no: number;
  /** Değişikliğin görüldüğü gün; ilk sürümde bilinmez. */
  from: string | null;
  /** Son gün (dahil); seçili dönem sonunda yayındaysa null. */
  to: string | null;
  /** Harcama olan gün sayısı. */
  activeDays: number;
  totals: Totals;
  metrics: Metrics;
  /** Kıyas için gün ya da gösterim az. */
  early: boolean;
};

export function creativeHistoryStart(endDate: string): string {
  return addDaysYmd(endDate, 1 - CREATIVE_HISTORY_DAYS);
}

/**
 * Reklamın kreatif sürümleri, yeniden eskiye. Seçili dönemin başlangıcından bağımsızdır:
 * son değişiklik dönemden önceyse de o günden bugüne okunur.
 * `endDate` sonrası değişiklikler sayılmaz. Değişiklik yoksa boş döner.
 */
export function buildCreativeHistory(opts: {
  /** Sürüm başlangıçları (YYYY-MM-DD); ilk kayıt epoch olabilir. */
  starts: readonly string[];
  rows: ReadonlyArray<{ date: string; raw: RawRow }>;
  endDate: string;
  destination: AdDestination;
  format: CreativeFormat;
}): CreativeVersion[] {
  const starts = [...new Set(opts.starts)].filter((d) => d <= opts.endDate).sort();
  if (starts.length < 2) return [];
  const windowStart = creativeHistoryStart(opts.endDate);
  const versions = starts.map((start, i): CreativeVersion => {
    const next = starts[i + 1];
    const to = next ? addDaysYmd(next, -1) : null;
    const last = to ?? opts.endDate;
    const totals = emptyTotals();
    const days = new Set<string>();
    for (const r of opts.rows) {
      if (r.date < start || r.date > last || r.date < windowStart) continue;
      addRow(totals, r.raw);
      if (r.raw.spend > 0) days.add(r.date);
    }
    return {
      no: i + 1,
      from: isMeaningfulChangeSince(start) ? start : null,
      to,
      activeDays: days.size,
      totals,
      metrics: metricsOf(totals, { destination: opts.destination, format: opts.format }),
      early: days.size < MIN_DAYS || totals.impressions < MIN_IMPRESSIONS,
    };
  });
  return versions.reverse();
}

/** Son değişiklikten dönem sonuna kadar geçen gün (değişiklik günü dahil). */
export function daysSinceChange(version: CreativeVersion, endDate: string): number | null {
  return version.from ? daysInRangeYmd(version.from, endDate) : null;
}
