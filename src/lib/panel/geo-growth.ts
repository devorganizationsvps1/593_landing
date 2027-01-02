/** GEO sayfasının GA4 verisi: seçili dönem, önceki dönem ve son 12 ay. */
import { previousRangeYmd } from "@/lib/date/tr";
import { fetchGa4AiMonths, fetchGa4AiTraffic } from "@/lib/integrations/google/ga4";
import {
  buildMockAiMonths,
  buildMockAiPrevious,
  buildMockAiTraffic,
  monthsBack,
  type AiMonthRow,
  type AiTrafficSummary,
} from "@/lib/panel/ai-search";

export type AiGrowth = {
  status: "ok" | "no_ga4" | "error";
  current: AiTrafficSummary | null;
  /** Karşılaştırma kapalı, okunamadı veya o dönemde GA4 verisi yoksa null. */
  previous: AiTrafficSummary | null;
  months: AiMonthRow[];
};

const MONTHS_TTL_MS = 6 * 60 * 60 * 1000;
const monthsCache = new Map<string, { at: number; rows: AiMonthRow[] }>();

/** 12 aylık tablo dönem seçiminden bağımsız; her açılışta yeniden çekilmez. */
async function loadMonths(propertyId: string, today: string): Promise<AiMonthRow[]> {
  const key = `${propertyId}|${today}`;
  const hit = monthsCache.get(key);
  if (hit && Date.now() - hit.at < MONTHS_TTL_MS) return hit.rows;
  const rows = await fetchGa4AiMonths({
    propertyId,
    months: monthsBack(today.slice(0, 7), 12),
    to: today,
  });
  for (const [k, v] of monthsCache) if (Date.now() - v.at >= MONTHS_TTL_MS) monthsCache.delete(k);
  monthsCache.set(key, { at: Date.now(), rows });
  return rows;
}

/** Hata fırlatmaz; sayfanın kalanı her durumda açılır. */
export async function loadAiGrowth(opts: {
  slug: string;
  propertyId: string | null | undefined;
  from: string;
  to: string;
  today: string;
  compare: boolean;
  mock: boolean;
}): Promise<AiGrowth> {
  const { slug, propertyId, from, to, today } = opts;
  if (!propertyId) return { status: "no_ga4", current: null, previous: null, months: [] };
  if (opts.mock) {
    return {
      status: "ok",
      current: buildMockAiTraffic(),
      previous: opts.compare ? buildMockAiPrevious() : null,
      months: buildMockAiMonths(today.slice(0, 7)),
    };
  }
  const optional = <T,>(label: string, fallback: T, p: Promise<T>) =>
    p.catch((err) => {
      console.warn(`[ga4-ai ${label}]`, slug, err instanceof Error ? err.message : err);
      return fallback;
    });
  try {
    const current = await fetchGa4AiTraffic({ propertyId, from, to });
    // Sırayla: GA4 bir mülkte aynı anda en fazla 10 istek kabul eder.
    const [previous, months] = await Promise.all([
      opts.compare
        ? optional("önceki dönem", null, fetchGa4AiTraffic({ propertyId, ...previousRangeYmd(from, to) }))
        : null,
      optional("aylar", [] as AiMonthRow[], loadMonths(propertyId, today)),
    ]);
    return {
      status: "ok",
      current,
      previous: previous && previous.siteSessions > 0 ? previous : null,
      months,
    };
  } catch (err) {
    console.error("[ga4-ai]", slug, err instanceof Error ? err.message : err);
    return { status: "error", current: null, previous: null, months: [] };
  }
}
