/**
 * Kreatif puanları — SPEC §4.2: aynı formattaki akranlara göre yüzdelik sıra (0–100).
 * Yetersiz veri: gösterim < 1000 veya harcama < minSpend.
 */
import {
  metricsOf,
  primaryConversions,
  type CreativeFormat,
  type TenantKind,
  type Totals,
} from "@/lib/panel/ads-control/core";
import type { AdDestination, AdGoal } from "@/lib/panel/ads-control/core";
import type {
  ControlChangeWindow,
  ControlTopAudience,
} from "@/lib/panel/ads-control/load";

export const CREATIVE_SCORE_MIN_IMPR = 1000;
export const CREATIVE_SCORE_MIN_SPEND = 250;

export type ScoreTone = "good" | "mid" | "bad" | "insufficient";

export type CreativeScore = {
  value: number | null;
  tone: ScoreTone;
  /** Tooltip gövdesi (Türkçe). */
  hint: string;
};

export type CreativeScores = {
  hook: CreativeScore;
  hold: CreativeScore;
  click: CreativeScore;
  conversion: CreativeScore;
};

export type CreativeMetricRow = {
  id: string;
  name: string;
  format: CreativeFormat;
  destination: AdDestination;
  totals: Totals;
  thumbnailUrl?: string | null;
  permalinkUrl?: string | null;
  adsManagerUrl?: string | null;
  parent?: string;
  /** Set kırılımı — kreatif kartında kitle özeti. */
  topAudience?: ControlTopAudience | null;
  /** Reklamlar listesindeki son değişiklik / Meta güncelleme. */
  changeWindow?: ControlChangeWindow | null;
  /** Satın alma kampanyası lead markada da satış KPI'sıyla okunur. */
  resultKind?: TenantKind;
  /** Trafik / profil / bilinirlik reklamı satışla puanlanmaz. */
  goal?: AdGoal;
};

function toneOf(score: number | null): ScoreTone {
  if (score == null) return "insufficient";
  if (score >= 60) return "good";
  if (score >= 40) return "mid";
  return "bad";
}

/** 0–100 yüzdelik sıra: değerin altında kalan akran oranı. */
export function percentileRank(value: number, peers: number[]): number | null {
  if (!Number.isFinite(value) || peers.length === 0) return null;
  const usable = peers.filter((p) => Number.isFinite(p));
  if (usable.length === 0) return null;
  const below = usable.filter((p) => p < value).length;
  return Math.round((below / usable.length) * 100);
}

function insufficient(reason: string): CreativeScore {
  return { value: null, tone: "insufficient", hint: reason };
}

function scored(
  value: number | null,
  rawLabel: string,
  peerLabel: string,
): CreativeScore {
  if (value == null) return insufficient("Yetersiz veri");
  return {
    value,
    tone: toneOf(value),
    hint: `${rawLabel}. Bu hesabın aynı tür kreatiflerinin %${value}'inden iyi (${peerLabel}).`,
  };
}

export function hasEnoughData(
  t: Totals,
  minSpend = CREATIVE_SCORE_MIN_SPEND,
): boolean {
  return t.impressions >= CREATIVE_SCORE_MIN_IMPR && t.spend >= minSpend;
}

/**
 * Tek satırın ham oranları — akran havuzu için.
 */
export function rawRates(
  row: CreativeMetricRow,
  kind: TenantKind,
): {
  hookRate: number | null;
  holdRate: number | null;
  linkCtr: number | null;
  cvr: number | null;
} {
  const m = metricsOf(row.totals, {
    destination: row.destination,
    format: row.format,
  });
  const conv = primaryConversions(row.totals, row.destination);
  const clicks = row.totals.linkClicks > 0 ? row.totals.linkClicks : row.totals.clicks;
  const cvr =
    kind === "ecommerce" && row.totals.convValue > 0 && row.totals.spend > 0
      ? row.totals.convValue / row.totals.spend
      : clicks > 0
        ? (conv / clicks) * 100
        : null;
  return {
    hookRate: m.hookRate,
    holdRate: m.holdRate,
    linkCtr: m.ctrEff,
    cvr,
  };
}

/** Tüm kreatifler için puanları hesapla (akran = yeterli verili aynı format). */
export function scoreCreatives(
  rows: CreativeMetricRow[],
  kind: TenantKind,
  minSpend = CREATIVE_SCORE_MIN_SPEND,
): Map<string, CreativeScores> {
  const videoPeers = rows.filter(
    (r) =>
      (r.format === "video" || r.totals.videoPlay >= 100) &&
      hasEnoughData(r.totals, minSpend),
  );
  const allPeers = rows.filter((r) => hasEnoughData(r.totals, minSpend));

  const hookPool = videoPeers
    .map((r) => rawRates(r, kind).hookRate)
    .filter((n): n is number => n != null);
  const holdPool = videoPeers
    .map((r) => rawRates(r, kind).holdRate)
    .filter((n): n is number => n != null);
  const clickPool = allPeers
    .map((r) => rawRates(r, kind).linkCtr)
    .filter((n): n is number => n != null);
  const salesRow = (r: CreativeMetricRow) => (r.goal ?? "sales") === "sales";
  const cvrPool = allPeers
    .filter(salesRow)
    .map((r) => rawRates(r, kind).cvr)
    .filter((n): n is number => n != null && n > 0);

  const out = new Map<string, CreativeScores>();
  for (const row of rows) {
    const rates = rawRates(row, kind);
    const enough = hasEnoughData(row.totals, minSpend);
    const isVideo =
      row.format === "video" ||
      (row.format === "unknown" && row.totals.videoPlay >= 100);

    if (!enough) {
      out.set(row.id, {
        hook: insufficient("Yetersiz veri"),
        hold: insufficient("Yetersiz veri"),
        click: insufficient("Yetersiz veri"),
        conversion: insufficient("Yetersiz veri"),
      });
      continue;
    }

    const hook =
      isVideo && rates.hookRate != null
        ? scored(
            percentileRank(rates.hookRate, hookPool),
            `Kanca oranı %${rates.hookRate.toFixed(1)}`,
            "video",
          )
        : insufficient(isVideo ? "Yetersiz veri" : "Yalnızca videoda");

    const hold =
      isVideo && rates.holdRate != null
        ? scored(
            percentileRank(rates.holdRate, holdPool),
            `Tutma oranı %${rates.holdRate.toFixed(1)}`,
            "video",
          )
        : insufficient(isVideo ? "Yetersiz veri" : "Yalnızca videoda");

    const click =
      rates.linkCtr != null
        ? scored(
            percentileRank(rates.linkCtr, clickPool),
            `Bağlantı TO %${rates.linkCtr.toFixed(2)}`,
            "tüm kreatifler",
          )
        : insufficient("Yetersiz veri");

    const conversion = !salesRow(row)
      ? insufficient("Trafik reklamı — satışla puanlanmaz")
      : rates.cvr != null && rates.cvr > 0
        ? scored(
            percentileRank(rates.cvr, cvrPool),
            kind === "ecommerce"
              ? `ROAS ${rates.cvr.toFixed(2)}x`
              : `Dönüşüm oranı %${rates.cvr.toFixed(1)}`,
            "tüm kreatifler",
          )
        : insufficient("Yetersiz veri");

    out.set(row.id, { hook, hold, click, conversion });
  }
  return out;
}

export type CreativeSortKey = "spend" | "hook" | "click" | "conversion";

/**
 * Yüksekten düşüğe sıralar. Puanı olmayan kreatifler sonda kalır;
 * eşitlikte ham oran, sonra harcama belirler.
 */
export function sortCreatives(
  rows: readonly CreativeMetricRow[],
  key: CreativeSortKey,
  scores: ReadonlyMap<string, CreativeScores>,
  kind: TenantKind,
): CreativeMetricRow[] {
  const raw = (r: CreativeMetricRow): number => {
    if (key === "spend") return r.totals.spend;
    const rates = rawRates(r, kind);
    if (key === "click") return rates.linkCtr ?? -1;
    if (key === "conversion") {
      return (r.goal ?? "sales") === "sales" ? (rates.cvr ?? -1) : -1;
    }
    const isVideo =
      r.format === "video" || (r.format === "unknown" && r.totals.videoPlay >= 100);
    return isVideo ? (rates.hookRate ?? -1) : -1;
  };
  return rows
    .map((row) => ({
      row,
      score: key === "spend" ? 0 : (scores.get(row.id)?.[key].value ?? -1),
      raw: raw(row),
    }))
    .sort(
      (a, b) =>
        b.score - a.score || b.raw - a.raw || b.row.totals.spend - a.row.totals.spend,
    )
    .map((x) => x.row);
}

export const SCORE_LABEL = {
  hook: "Kanca puanı",
  hold: "Tutma puanı",
  click: "Tıklama puanı",
  conversion: "Dönüşüm puanı",
} as const;

/** Google Ads satırını Meta Totals şekline çevir (video alanları 0). */
export function googleTotalsAsCreative(t: {
  cost: number;
  impr: number;
  clicks: number;
  conv: number;
  convValue: number;
}): Totals {
  return {
    spend: t.cost,
    impressions: t.impr,
    reach: 0,
    clicks: t.clicks,
    conversions: t.conv,
    convValue: t.convValue,
    videoPlay: 0,
    thruplay: 0,
    engagement: 0,
    linkClicks: t.clicks,
    lpv: 0,
    addToCart: 0,
    checkout: 0,
    purchases: t.conv,
    formLeads: 0,
    messagingStarts: 0,
  };
}
