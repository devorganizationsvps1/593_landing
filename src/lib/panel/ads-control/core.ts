/**
 * Reklam kontrol analizi — saf hesaplama (DB / Next bağımlılığı yok, test edilebilir).
 * Yalnızca okuma: hiçbir platform yazması yapmaz.
 */

export type TenantKind = "ecommerce" | "lead";

export type Totals = {
  spend: number;
  impressions: number;
  /** Günlük reach toplamı — dönem reach'i değildir (günlük sıklık için). */
  reach: number;
  clicks: number;
  conversions: number;
  convValue: number;
  videoPlay: number;
  thruplay: number;
  engagement: number;
  /** Huni adımları (Meta actions). */
  linkClicks: number;
  lpv: number;
  addToCart: number;
  checkout: number;
  purchases: number;
};

export function emptyTotals(): Totals {
  return {
    spend: 0,
    impressions: 0,
    reach: 0,
    clicks: 0,
    conversions: 0,
    convValue: 0,
    videoPlay: 0,
    thruplay: 0,
    engagement: 0,
    linkClicks: 0,
    lpv: 0,
    addToCart: 0,
    checkout: 0,
    purchases: 0,
  };
}

export type RawRow = {
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  conversions: number;
  convValue: number;
  actions?: Record<string, number>;
};

export function addRow(t: Totals, r: RawRow): void {
  t.spend += r.spend;
  t.impressions += r.impressions;
  t.reach += r.reach;
  t.clicks += r.clicks;
  t.conversions += r.conversions;
  t.convValue += r.convValue;
  const a = r.actions ?? {};
  t.videoPlay += Number(a.video_play ?? 0);
  t.thruplay += Number(a.video_thruplay ?? 0);
  t.engagement += Number(a.post_engagement ?? 0);
  t.linkClicks += Number(a.link_click ?? 0);
  t.lpv += Number(a.landing_page_view ?? 0);
  t.addToCart += Number(a.add_to_cart ?? a.omni_add_to_cart ?? 0);
  t.checkout += Number(a.initiate_checkout ?? a.omni_initiated_checkout ?? 0);
  t.purchases += Number(a.purchase ?? a.omni_purchase ?? 0);
}

export type Metrics = {
  /** Tüm tıklamalar / gösterim. */
  ctr: number | null;
  /** Bağlantı tıklaması / gösterim. */
  linkCtr: number | null;
  /** Kural kitabı CTR'ı: bağlantı CTR'ı varsa o, yoksa tüm tıklama CTR'ı. */
  ctrEff: number | null;
  cpc: number | null;
  /** Harcama / bağlantı tıklaması. */
  linkCpc: number | null;
  /** LPV / bağlantı tıklaması (%). */
  lpvRate: number | null;
  /** Sepete ekleme / LPV (%). */
  atcRate: number | null;
  /** Ödeme başlatma / sepete ekleme (%). */
  icRate: number | null;
  /** Satın alma / ödeme başlatma (%). */
  buyRate: number | null;
  /** Dönüşüm / bağlantı tıklaması (%). */
  cvr: number | null;
  cpm: number | null;
  /** Günlük ortalama sıklık = gösterim / günlük reach toplamı. */
  frequency: number | null;
  cpa: number | null;
  roas: number | null;
  /** Video oynatma / gösterim. */
  hookRate: number | null;
  /** ThruPlay / video oynatma. */
  holdRate: number | null;
  /** Gönderi etkileşimi / gösterim. */
  engagementRate: number | null;
};

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function metricsOf(t: Totals): Metrics {
  // Bağlantı tıklaması verisi yoksa (eski satırlar) null — ctrEff tüm tıklama CTR'ına düşer.
  const linkCtr = t.linkClicks > 0 ? div(t.linkClicks * 100, t.impressions) : null;
  const ctr = div(t.clicks * 100, t.impressions);
  return {
    ctr,
    linkCtr,
    ctrEff: linkCtr ?? ctr,
    linkCpc: div(t.spend, t.linkClicks),
    lpvRate: div(t.lpv * 100, t.linkClicks),
    atcRate: div(t.addToCart * 100, t.lpv),
    icRate: div(t.checkout * 100, t.addToCart),
    buyRate: div(t.purchases * 100, t.checkout),
    cvr: div(t.conversions * 100, t.linkClicks),
    cpc: div(t.spend, t.clicks),
    cpm: div(t.spend * 1000, t.impressions),
    frequency: div(t.impressions, t.reach),
    cpa: div(t.spend, t.conversions),
    roas: t.convValue > 0 ? div(t.convValue, t.spend) : null,
    hookRate: div(t.videoPlay * 100, t.impressions),
    holdRate: div(t.thruplay * 100, t.videoPlay),
    engagementRate: div(t.engagement * 100, t.impressions),
  };
}

export type Verdict = "good" | "watch" | "bad" | "insufficient";

export const VERDICT_LABEL: Record<Verdict, string> = {
  good: "İyi",
  watch: "İzle",
  bad: "Kötü",
  insufficient: "Veri az",
};

export const THRESHOLDS = {
  /** Verimlilik oranı (marka ortalamasına göre) — üstü iyi. */
  goodRatio: 1.2,
  /** Verimlilik oranı — altı kötü. */
  badRatio: 0.7,
  /** Sıklık bu değer ve üstünde uyarı. */
  highFrequency: 3,
  /** Önceki döneme göre bu oranda kötüleşme uyarı sayılır (%). */
  trendDropPct: 20,
  /** Trend kıyası için önceki dönemde gereken en az gösterim. */
  trendMinImpressions: 1000,
  /** Kreatif ilgi kıyası için gereken en az gösterim. */
  creativeMinImpressions: 1000,
} as const;

export type Assessment = { verdict: Verdict; reasons: string[] };

function pctChange(cur: number | null, prev: number | null): number | null {
  if (cur == null || prev == null || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

const fmt = (n: number, d = 1) =>
  new Intl.NumberFormat("tr-TR", {
    maximumFractionDigits: d,
    minimumFractionDigits: 0,
  }).format(n);

/**
 * Bir satırı (kampanya / reklam seti / reklam / kırılım) marka ortalamasına göre
 * değerlendirir. `prev` verilirse CTR, sıklık, ROAS/CPA trendleri uyarı üretir.
 */
export function assess(opts: {
  cur: Totals;
  prev?: Totals | null;
  benchmark: Totals;
  kind: TenantKind;
  minSpend: number;
}): Assessment {
  const { cur, prev, benchmark, kind, minSpend } = opts;
  const reasons: string[] = [];
  if (cur.spend < minSpend) return { verdict: "insufficient", reasons };

  const m = metricsOf(cur);
  const b = metricsOf(benchmark);
  let verdict: Verdict = "watch";

  if (cur.conversions <= 0 && cur.spend >= minSpend * 2) {
    verdict = "bad";
    reasons.push("Harcama var, dönüşüm yok");
  } else {
    const ratio =
      kind === "ecommerce"
        ? m.roas != null && b.roas != null
          ? m.roas / b.roas
          : null
        : m.cpa != null && b.cpa != null
          ? b.cpa / m.cpa
          : null;
    if (ratio != null) {
      if (ratio >= THRESHOLDS.goodRatio) {
        verdict = "good";
        reasons.push(
          kind === "ecommerce"
            ? `ROAS marka ortalamasının %${fmt((ratio - 1) * 100, 0)} üstünde`
            : `CPA marka ortalamasının %${fmt((1 - 1 / ratio) * 100, 0)} altında`,
        );
      } else if (ratio < THRESHOLDS.badRatio) {
        verdict = "bad";
        reasons.push(
          kind === "ecommerce"
            ? `ROAS marka ortalamasının %${fmt((1 - ratio) * 100, 0)} altında`
            : `CPA marka ortalamasının %${fmt((1 / ratio - 1) * 100, 0)} üstünde`,
        );
      }
    }
  }

  const warnings: string[] = [];
  if (m.frequency != null && m.frequency >= THRESHOLDS.highFrequency) {
    warnings.push(`Sıklık yüksek (${fmt(m.frequency)})`);
  }
  if (prev && prev.impressions >= THRESHOLDS.trendMinImpressions) {
    const p = metricsOf(prev);
    const ctrCh = pctChange(m.ctrEff, p.ctrEff);
    if (ctrCh != null && ctrCh <= -THRESHOLDS.trendDropPct) {
      warnings.push(`CTR %${fmt(Math.abs(ctrCh), 0)} düştü`);
    }
    const freqCh = pctChange(m.frequency, p.frequency);
    if (freqCh != null && freqCh >= THRESHOLDS.trendDropPct) {
      warnings.push(`Sıklık %${fmt(freqCh, 0)} arttı`);
    }
    if (kind === "ecommerce") {
      const ch = pctChange(m.roas, p.roas);
      if (ch != null && ch <= -THRESHOLDS.trendDropPct) {
        warnings.push(`ROAS %${fmt(Math.abs(ch), 0)} düştü`);
      }
    } else {
      const ch = pctChange(m.cpa, p.cpa);
      if (ch != null && ch >= THRESHOLDS.trendDropPct) {
        warnings.push(`CPA %${fmt(ch, 0)} arttı`);
      }
    }
  }
  if (warnings.length > 0 && verdict === "good") verdict = "watch";
  return { verdict, reasons: [...reasons, ...warnings] };
}

export type CreativeInterest = "high" | "medium" | "low" | "insufficient";

export const CREATIVE_INTEREST_LABEL: Record<CreativeInterest, string> = {
  high: "İlgi çekiyor",
  medium: "Orta",
  low: "Zayıf",
  insufficient: "Veri az",
};

/**
 * Kreatif ilgisi: CTR, kanca oranı (video oynatma/gösterim) ve etkileşim oranını
 * marka ortalamasına böler; mevcut oranların ortalamasına göre sınıflar.
 */
export function creativeInterest(opts: {
  cur: Totals;
  benchmark: Totals;
}): { level: CreativeInterest; score: number | null } {
  const { cur, benchmark } = opts;
  if (cur.impressions < THRESHOLDS.creativeMinImpressions) {
    return { level: "insufficient", score: null };
  }
  const m = metricsOf(cur);
  const b = metricsOf(benchmark);
  const ratios: number[] = [];
  for (const k of ["ctrEff", "hookRate", "engagementRate"] as const) {
    const cv = m[k];
    const bv = b[k];
    if (cv != null && bv != null && bv > 0) ratios.push(cv / bv);
  }
  if (ratios.length === 0) return { level: "insufficient", score: null };
  const score = ratios.reduce((a, c) => a + c, 0) / ratios.length;
  return {
    score,
    level: score >= 1.15 ? "high" : score < 0.8 ? "low" : "medium",
  };
}

export function previousRange(
  startYmd: string,
  endYmd: string,
): { start: string; end: string } {
  const ms = (y: string) =>
    Date.UTC(Number(y.slice(0, 4)), Number(y.slice(5, 7)) - 1, Number(y.slice(8, 10)));
  const toYmd = (t: number) => new Date(t).toISOString().slice(0, 10);
  const days = Math.round((ms(endYmd) - ms(startYmd)) / 86_400_000) + 1;
  const prevEnd = ms(startYmd) - 86_400_000;
  return { start: toYmd(prevEnd - (days - 1) * 86_400_000), end: toYmd(prevEnd) };
}
