/** GEO sorgu takibi: durum, potansiyel sorgular, fırsat puanı ve yapılacaklar (saf hesap). */
import type { GscRow } from "@/lib/integrations/google/gsc";
import { isQuestionQuery } from "@/lib/panel/ai-search";
import type { GeoCheckRow, GeoState } from "@/lib/panel/geo-visibility";

/* ───────────── Mevcut durum ───────────── */

export type GeoStatus = "cited" | "mentioned" | "rival" | "none" | "unmeasured";

export const GEO_STATUS: Record<GeoStatus, { label: string; tone: "good" | "info" | "bad" | "warn" | "plain" }> = {
  cited: { label: "Kaynak gösteriliyor", tone: "good" },
  mentioned: { label: "Adı geçiyor", tone: "info" },
  rival: { label: "Rakip var, biz yokuz", tone: "bad" },
  none: { label: "Kimse yok", tone: "warn" },
  unmeasured: { label: "Ölçülmedi", tone: "plain" },
};

const fold = (s: string) => s.trim().toLocaleLowerCase("tr-TR");

/** Aynı sorgunun yazım farklarını (büyük harf, noktalama, boşluk) eşitler. */
export function queryKey(s: string): string {
  return fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function statusOf(checks: GeoCheckRow[], brandName: string): GeoStatus {
  if (checks.length === 0) return "unmeasured";
  if (checks.some((c) => c.citations > 0)) return "cited";
  if (checks.some((c) => c.mentions > 0)) return "mentioned";
  return checks.some((c) => c.competitors.some((n) => fold(n) !== fold(brandName))) ? "rival" : "none";
}

export type GeoQuestionStatus = {
  id: string;
  text: string;
  status: GeoStatus;
  /** Sorunun son ölçüldüğü ay. */
  month: string | null;
  /** O aydaki platform sonuçları. */
  platforms: Array<GeoCheckRow & { status: GeoStatus }>;
  rivals: string[];
  /** Eskiden yeniye; sorunun ölçüldüğü her ay. */
  history: Array<{ month: string; runs: number; mentions: number; citations: number }>;
  /** Aynı sorgu Google'da da aranıyorsa gösterimi; eşleşme yoksa null. */
  impressions: number | null;
};

/** Takipteki sorular; her biri kendi son ölçümüyle değerlendirilir. */
export function questionStatuses(
  state: GeoState,
  brandName: string,
  searches: Array<{ query: string; impressions: number }> = [],
): GeoQuestionStatus[] {
  const impressions = new Map<string, number>();
  for (const s of searches) {
    const k = queryKey(s.query);
    if (k) impressions.set(k, Math.max(impressions.get(k) ?? 0, s.impressions));
  }
  return state.questions
    .filter((q) => q.active)
    .map((q) => {
      const checks = state.checks.filter((c) => c.questionId === q.id && c.runs > 0);
      const months = [...new Set(checks.map((c) => c.month))].sort();
      const month = months.at(-1) ?? null;
      const latest = checks.filter((c) => c.month === month);
      const rivals = new Map<string, string>();
      for (const n of latest.flatMap((c) => c.competitors)) {
        if (fold(n) !== fold(brandName) && !rivals.has(fold(n))) rivals.set(fold(n), n);
      }
      return {
        id: q.id,
        text: q.text,
        status: statusOf(latest, brandName),
        month,
        platforms: latest.map((c) => ({ ...c, status: statusOf([c], brandName) })),
        rivals: [...rivals.values()],
        history: months.map((m) => {
          const rows = checks.filter((c) => c.month === m);
          const sum = (k: "runs" | "mentions" | "citations") => rows.reduce((s, r) => s + r[k], 0);
          return { month: m, runs: sum("runs"), mentions: sum("mentions"), citations: sum("citations") };
        }),
        impressions: impressions.get(queryKey(q.text)) ?? null,
      };
    });
}

/* ───────────── Potansiyel sorgular ───────────── */

export type QueryIntent = "buy" | "compare" | "info" | "brand" | "other";

export const INTENT_LABEL: Record<QueryIntent, string> = {
  buy: "Satın alma",
  compare: "Karşılaştırma",
  info: "Bilgi",
  brand: "Marka araması",
  other: "Genel",
};

const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "u");
const BUY = word(
  "fiyat|fiyatı|fiyatları|ücreti|ücretleri|kaç tl|ne kadar|satın al|satın alma|sipariş|nereden alınır|nerede satılır|ucuz|en ucuz|indirim|indirimli|kampanya|randevu|teklif|price|buy",
);
const COMPARE = word(
  "en iyi|en iyisi|hangi|hangisi|öneri|önerisi|önerileri|tavsiye|tavsiyesi|tavsiyeleri|karşılaştırma|karşılaştırması|farkı|yorum|yorumları|alternatif|alternatifleri|vs|versus|best|compare|review|reviews",
);

/** Marka adı ve alan adı; "593 eMarketing" → "593 emarketing", "593emarketing". */
export function brandTerms(name: string, site: string | null | undefined): string[] {
  const host = (site ?? "")
    .replace(/^sc-domain:/, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/.]/)[0]!;
  const key = queryKey(name);
  return [...new Set([key, key.replaceAll(" ", ""), queryKey(host)])].filter((t) => t.length >= 3);
}

export function queryIntent(query: string, brands: string[]): QueryIntent {
  const q = ` ${queryKey(query)} `;
  if (brands.some((b) => q.includes(` ${b} `) || (b.length >= 6 && q.includes(b)))) return "brand";
  if (BUY.test(q)) return "buy";
  if (COMPARE.test(q)) return "compare";
  return isQuestionQuery(query) ? "info" : "other";
}

const INTENT_POINTS: Record<QueryIntent, number> = { buy: 30, compare: 30, info: 18, other: 8, brand: 0 };

/**
 * 0-100: talep 50 (en çok gösterim alan sorguya göre, logaritmik), niyet 30, konum 20.
 * 4-20. sıra en yüksek konum puanını alır: sayfa var ama öne çıkmıyor.
 */
export function opportunityScore(
  q: { impressions: number; position: number; intent: QueryIntent },
  maxImpressions: number,
): number {
  const demand =
    maxImpressions > 0 ? Math.min(1, Math.log1p(q.impressions) / Math.log1p(maxImpressions)) * 50 : 0;
  if (q.intent === "brand") return Math.round(demand / 5);
  const place = q.position < 4 ? 10 : q.position <= 20 ? 20 : 8;
  return Math.round(demand + INTENT_POINTS[q.intent] + place);
}

export type PotentialQuery = {
  query: string;
  intent: QueryIntent;
  question: boolean;
  clicks: number;
  impressions: number;
  position: number;
  /** Bu sorguda en çok gösterim alan sayfa. */
  page: string | null;
  score: number;
};

/** Google'da görünen soru, satın alma, karşılaştırma veya 4+ kelimelik sorgular. */
export function potentialQueries(opts: {
  queries: GscRow[];
  /** keys: [sorgu, sayfa] */
  pages: GscRow[];
  brands: string[];
  limit?: number;
}): PotentialQuery[] {
  const pageOf = new Map<string, { page: string; impressions: number }>();
  for (const r of opts.pages) {
    const [query = "", page = ""] = r.keys;
    const top = pageOf.get(query);
    if (page && (!top || r.impressions > top.impressions)) pageOf.set(query, { page, impressions: r.impressions });
  }

  const seen = new Set<string>();
  const rows: Array<Omit<PotentialQuery, "score">> = [];
  for (const r of [...opts.queries].sort((a, b) => b.impressions - a.impressions)) {
    const query = (r.keys[0] ?? "").trim();
    const key = queryKey(query);
    if (!key || query.length > 200 || seen.has(key)) continue;
    const intent = queryIntent(query, opts.brands);
    const question = isQuestionQuery(query);
    if (!question && intent !== "buy" && intent !== "compare" && key.split(" ").length < 4) continue;
    seen.add(key);
    rows.push({
      query,
      intent,
      question,
      clicks: r.clicks,
      impressions: r.impressions,
      position: r.position,
      page: pageOf.get(r.keys[0] ?? "")?.page ?? null,
    });
  }
  // Marka aramaları hacimce baskındır; diğer sorguların talep puanını ezmesin.
  const max = Math.max(0, ...rows.filter((r) => r.intent !== "brand").map((r) => r.impressions));
  return rows
    .map((r) => ({ ...r, score: opportunityScore(r, max) }))
    .sort((a, b) => b.score - a.score || b.impressions - a.impressions)
    .slice(0, opts.limit ?? 200);
}

/* ───────────── Yapılacaklar ───────────── */

export type GeoTask = { questionId: string; text: string; status: GeoStatus; advice: string };

const TASK_ORDER: GeoStatus[] = ["rival", "none", "mentioned", "unmeasured"];

/** Kaynak gösterilen sorular dışında, öncelik sırasıyla yapılacak işler. */
export function geoTasks(rows: GeoQuestionStatus[]): GeoTask[] {
  const advice = (r: GeoQuestionStatus): string => {
    switch (r.status) {
      case "rival":
        return `Cevaplarda ${r.rivals.slice(0, 3).join(", ")} geçiyor. Bu soruyu ilk paragrafta doğrudan cevaplayan bir sayfa hazırlayın.`;
      case "none":
        return "Cevaplarda hiçbir marka geçmiyor. Soruyu net cevaplayan ilk kaynak olmak için içerik ekleyin.";
      case "mentioned":
        return "Marka geçiyor ama siteye bağlantı verilmiyor. İlgili sayfaya kaynak gösterilebilecek veri, tablo veya SSS ekleyin.";
      default:
        return "Henüz ölçüm yok. Platformlarda sorup sonucu girin.";
    }
  };
  return rows
    .filter((r) => r.status !== "cited")
    .sort(
      (a, b) =>
        TASK_ORDER.indexOf(a.status) - TASK_ORDER.indexOf(b.status) || (b.impressions ?? 0) - (a.impressions ?? 0),
    )
    .map((r) => ({ questionId: r.id, text: r.text, status: r.status, advice: advice(r) }));
}

/* ───────────── Google yapay zeka sonuçları ───────────── */

export type GenAiTotals = { clicks: number; impressions: number; ctr: number };
export type GenAiSummary = {
  from: string;
  to: string;
  current: GenAiTotals;
  /** Önceki 28 günün tamamında veri yoksa null. */
  previous: GenAiTotals | null;
  months: Array<{ month: string; clicks: number; impressions: number }>;
  pages: Array<{ page: string; clicks: number; impressions: number; ctr: number }>;
};

export function genAiTotals(rows: GscRow[]): GenAiTotals {
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  return { clicks, impressions, ctr: impressions > 0 ? clicks / impressions : 0 };
}

export function genAiMonths(daily: GscRow[]): GenAiSummary["months"] {
  const by = new Map<string, { clicks: number; impressions: number }>();
  for (const r of daily) {
    const m = (r.keys[0] ?? "").slice(0, 7);
    if (!m) continue;
    const t = by.get(m) ?? { clicks: 0, impressions: 0 };
    by.set(m, { clicks: t.clicks + r.clicks, impressions: t.impressions + r.impressions });
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([month, t]) => ({ month, ...t }));
}

/* ───────────── Sekmeye giden veri ───────────── */

export type GeoSource<T> = { status: "ok"; data: T } | { status: "not_connected" | "error"; data: null };
/** Son 28 gün; `share` tüm site oturumları içindeki yüzde. */
export type GeoTraffic = { sessions: number; previous: number | null; share: number | null };
export type GeoDiscoveryView = {
  search: GeoSource<{
    from: string;
    to: string;
    candidates: PotentialQuery[];
    /** Takipteki sorularla birebir aynı olan Google sorguları. */
    matched: Array<{ query: string; impressions: number }>;
  }>;
  genAi: GeoSource<GenAiSummary | null>;
  traffic: GeoSource<GeoTraffic>;
};
