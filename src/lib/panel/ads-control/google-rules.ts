/**
 * "Google Ads Analizi – Kapsamlı Kural Kitabı" kuralları (saf, test edilebilir).
 * EĞER (metrik hareketleri) → TEŞHİS → AKSİYON. Yalnızca öneri üretir.
 * Eşikler başlangıç değerleridir (kitabın kendi ifadesiyle).
 */
import { goalFromName, type AdGoal, type TenantKind } from "./core";
import { direction, type Dir, type Finding } from "./rules";

export type GTotals = {
  cost: number;
  impr: number;
  clicks: number;
  conv: number;
  convValue: number;
};

export const emptyG = (): GTotals => ({ cost: 0, impr: 0, clicks: 0, conv: 0, convValue: 0 });

export function addG(t: GTotals, r: Partial<GTotals>): void {
  t.cost += r.cost ?? 0;
  t.impr += r.impr ?? 0;
  t.clicks += r.clicks ?? 0;
  t.conv += r.conv ?? 0;
  t.convValue += r.convValue ?? 0;
}

export type GMetrics = {
  ctr: number | null;
  cpc: number | null;
  cvr: number | null;
  cpa: number | null;
  roas: number | null;
};

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function gMetrics(t: GTotals): GMetrics {
  return {
    ctr: div(t.clicks * 100, t.impr),
    cpc: div(t.cost, t.clicks),
    cvr: div(t.conv * 100, t.clicks),
    cpa: div(t.cost, t.conv),
    roas: t.convValue > 0 ? div(t.convValue, t.cost) : null,
  };
}

export const G_THRESHOLDS = {
  minImprCtr: 300,
  minClicksCvr: 100,
  /** Kapatma kararı için hedef CPA'nın katı. */
  closeCpaMultiple: 2,
  ctrWeakNonBrand: 3,
  ctrWeakBrand: 15,
  /** Kaybedilen IS: bütçe %10+, sıralama %30+ = "yüksek". */
  budgetLostHigh: 0.1,
  rankLostHigh: 0.3,
  /** Marka kampanyası bütçeden kayıp vermemeli. */
  brandBudgetLostMax: 0.02,
  cvrWeakEcom: 1,
  cvrWeakLead: 3,
  cpcAboveAvgPct: 30,
  scaleRatio: 1.3,
  minDaysDecision: 14,
  minDaysCloseCampaign: 28,
  topKeywordSharePct: 70,
  irrelevantSpendSharePct: 15,
} as const;

/** Bilgi amaçlı / düşük niyetli arama terimleri (kitap s.6, s.13). */
export const INFO_INTENT =
  /\b(nedir|nasıl|nasil|bedava|ücretsiz|ucretsiz|pdf|örnek|ornek|iş ilanı|is ilani|maaş|maas|ikinci el|ne demek|indir|wikipedia)\b/i;
export const PRICE_INTENT = /\b(ucuz|en ucuz)\b/i;

const BRAND_NEG = /marka\s*dı[şs]ı|markasız|non[-\s]?brand/i;
export function isBrandCampaign(name: string): boolean {
  if (BRAND_NEG.test(name)) return false;
  return /marka|brand/i.test(name);
}
export const isPmaxCampaign = (name: string): boolean => /pmax|performance\s*max/i.test(name);
export const isNonSearchCampaign = (name: string): boolean =>
  /display|görüntülü|goruntulu|youtube|demand|video|discover/i.test(name);

const CLICK_BIDDING = new Set(["TARGET_SPEND", "TARGET_CPC"]);
const CONVERSION_BIDDING = new Set([
  "MAXIMIZE_CONVERSIONS",
  "MAXIMIZE_CONVERSION_VALUE",
  "TARGET_CPA",
  "TARGET_ROAS",
  "MANUAL_CPA",
  "COMMISSION",
]);
const AWARENESS_BIDDING = new Set([
  "TARGET_IMPRESSION_SHARE",
  "MANUAL_CPM",
  "TARGET_CPM",
  "FIXED_CPM",
  "MANUAL_CPV",
  "TARGET_CPV",
]);

/**
 * Google kampanyasının analiz hedefi — teklif stratejisinden (kampanya yapısı):
 * tıklama odaklı teklif = trafik, dönüşüm/değer odaklı = satış, gösterim/izlenme = bilinirlik.
 * Elle TBM veya strateji okunamadıysa ada bakılır; o da yoksa dönüşüm hedefli sayılır.
 */
export function googleGoal(opts: {
  biddingStrategyType?: string | null;
  name: string;
}): Exclude<AdGoal, "profile"> {
  const b = (opts.biddingStrategyType ?? "").toUpperCase();
  if (CLICK_BIDDING.has(b)) return "traffic";
  if (CONVERSION_BIDDING.has(b)) return "sales";
  if (AWARENESS_BIDDING.has(b)) return "other";
  const fromName = goalFromName(opts.name);
  // Google'da Instagram profil hedefi yok; isimden gelen profile → trafik.
  if (fromName === "profile") return "traffic";
  return fromName ?? "sales";
}

const BIDDING_LABEL: Record<string, string> = {
  TARGET_SPEND: "Tıklamaları en üst düzeye çıkar",
  TARGET_CPC: "Hedef TBM",
  MANUAL_CPC: "Elle TBM",
  ENHANCED_CPC: "Geliştirilmiş TBM",
  MAXIMIZE_CONVERSIONS: "Dönüşümleri en üst düzeye çıkar",
  MAXIMIZE_CONVERSION_VALUE: "Dönüşüm değerini en üst düzeye çıkar",
  TARGET_CPA: "Hedef EBM",
  TARGET_ROAS: "Hedef ROAS",
  TARGET_IMPRESSION_SHARE: "Hedef gösterim payı",
  MANUAL_CPM: "Elle BGBM",
  TARGET_CPM: "Hedef BGBM",
  MANUAL_CPV: "Elle GBM",
};
const CHANNEL_LABEL: Record<string, string> = {
  SEARCH: "Arama",
  PERFORMANCE_MAX: "Performance Max",
  DISPLAY: "Görüntülü",
  VIDEO: "Video",
  SHOPPING: "Alışveriş",
  DEMAND_GEN: "Demand Gen",
  MULTI_CHANNEL: "Uygulama",
  LOCAL: "Yerel",
  SMART: "Akıllı",
};
const prettyEnum = (raw: string) => raw.replace(/_/g, " ").toLocaleLowerCase("tr");
export const biddingLabel = (raw: string | null): string =>
  !raw ? "–" : (BIDDING_LABEL[raw.toUpperCase()] ?? prettyEnum(raw));
export const channelLabel = (raw: string | null): string =>
  !raw ? "–" : (CHANNEL_LABEL[raw.toUpperCase()] ?? prettyEnum(raw));

const f1 = (n: number) =>
  new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(n);
const f0 = (n: number) =>
  new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(n);

/** CPC × CVR × CPA tablosu (kitap s.5). */
function cpcCvrCpa(cpc: Dir, cvr: Dir, cpa: Dir): Finding | null {
  if (cpc === "up" && cvr === "flat" && cpa === "up")
    return { code: "g-cpc-up-cvr-flat", severity: "warning", title: "CPC ve CPA artıyor, CVR sabit: rekabet arttı veya Kalite Puanı düştü", action: "Açık artırma analizi ve Kalite Puanı geçmişi incelenir." };
  if (cpc === "flat" && cvr === "down" && cpa === "up")
    return { code: "g-cvr-down", severity: "warning", title: "CPC sabit, CVR düşüyor, CPA artıyor: sorun sitede veya trafik niteliğinde", action: "Açılış sayfası, stok/fiyat ve arama terimi kalitesi kontrol edilir." };
  if (cpc === "down" && cvr === "down" && cpa === "up")
    return { code: "g-cheap-unqualified", severity: "warning", title: "CPC ve CVR düşüyor, CPA artıyor: ucuz ama niyetsiz trafik (geniş eşleme, Görüntülü Ağ, arama ortakları)", action: "Ağ kırılımı, arama terimleri ve negatifler kontrol edilir." };
  if (cpc === "up" && cvr === "up" && (cpa === "flat" || cpa === "down"))
    return { code: "g-expensive-qualified", severity: "info", title: "CPC ve CVR artıyor, CPA sabit/düşük: daha pahalı ama daha nitelikli trafik", action: "Sorun değil." };
  if (cpc === "down" && cvr === "up" && cpa === "down")
    return { code: "g-best", severity: "positive", title: "CPC düşüyor, CVR artıyor, CPA düşüyor: en iyi durum", action: "Ölçeklenir." };
  return null;
}

/** Gösterim × Tıklama × Dönüşüm trendi (kitap s.5). */
function trendCombos(i: Dir | null, ctr: Dir | null, cvr: Dir | null, clicks: Dir | null, conv: Dir | null): Finding[] {
  const out: Finding[] = [];
  if (i === "down" && ctr === "flat" && cvr === "flat")
    out.push({ code: "g-impr-down", severity: "info", title: "Gösterim düşüyor, CTR ve CVR sabit: arama hacmi (sezon) veya gösterim payı kaybı", action: "Google Trends ve IS sütunlarına bakılır." });
  if (i === "up" && conv === "flat")
    out.push({ code: "g-impr-up-conv-flat", severity: "warning", title: "Gösterim artıyor, dönüşüm sabit: yeni gösterimler alakasız aramalardan geliyor olabilir", action: "Arama terimleri raporu incelenir." });
  if (clicks === "flat" && conv === "down")
    out.push({ code: "g-clicks-flat-conv-down", severity: "critical", title: "Tıklama sabit, dönüşüm düşüyor: site, fiyat, stok veya dönüşüm takibi bozulmuş olabilir", action: "Önce dönüşüm takibi (etiket) kontrol edilir." });
  return out;
}

export type ShareInput = { budgetLost: number | null; rankLost: number | null };

/** Kaybedilen IS: bütçe × sıralama (kitap s.4). */
export function lostShareCombo(s: ShareInput): Finding | null {
  if (s.budgetLost == null || s.rankLost == null) return null;
  const b = s.budgetLost >= G_THRESHOLDS.budgetLostHigh;
  const r = s.rankLost >= G_THRESHOLDS.rankLostHigh;
  const lost = `bütçe %${f0(s.budgetLost * 100)} / sıralama %${f0(s.rankLost * 100)}`;
  if (b && !r)
    return { code: "g-is-budget", severity: "warning", title: `Kayıp IS ${lost}: kampanya rekabetçi ama bütçe yetmiyor`, action: "Kârlıysa bütçe %20 adımlarla artırılır; değilse hedef CPA/ROAS sıkılaştırılır." };
  if (!b && r)
    return { code: "g-is-rank", severity: "warning", title: `Kayıp IS ${lost}: bütçe var ama açık artırma kaybediliyor`, action: "Kalite Puanı, reklam alakası ve açılış sayfası; sonra teklif kontrol edilir." };
  if (b && r)
    return { code: "g-is-both", severity: "warning", title: `Kayıp IS ${lost}: kampanya çok geniş, bütçe ve kalite birlikte yetersiz`, action: "Anahtar kelimeler daraltılır, en kârlı terimlere odaklanılır." };
  return { code: "g-is-low", severity: "info", title: `Kayıp IS ${lost}: pazarın tamamına yakını alınıyor`, action: "Büyüme için yeni anahtar kelime / eşleme türü / kampanya türü gerekir." };
}

export type GCampaignEval = {
  cur: GTotals;
  prev: GTotals | null;
  benchmark: GTotals;
  kind: TenantKind;
  targetCpa: number | null;
  name: string;
  shares: ShareInput | null;
  /** Analiz hedefi (teklif stratejisinden) — varsayılan "sales". */
  goal?: AdGoal;
  /** campaign.advertising_channel_type — varsa ad tahmininin yerine geçer. */
  channelType?: string | null;
};

/** Arama CTR eşikleri yalnızca Arama ağında anlamlıdır. */
function isSearchLike(name: string, channelType?: string | null): boolean {
  if (channelType) return channelType.toUpperCase() === "SEARCH";
  return !isPmaxCampaign(name) && !isNonSearchCampaign(name);
}

export function evaluateGoogleCampaign(i: GCampaignEval): Finding[] {
  const T = G_THRESHOLDS;
  const out: Finding[] = [];
  const brand = isBrandCampaign(i.name);
  const m = gMetrics(i.cur);
  const b = gMetrics(i.benchmark);
  const goal = i.goal ?? "sales";
  const sales = goal === "sales";
  const searchLike = isSearchLike(i.name, i.channelType);

  if (i.cur.impr < T.minImprCtr) {
    return [{ code: "g-min-data", severity: "info", title: `Veri az (${f0(i.cur.impr)} gösterim; CTR yorumu için en az ${T.minImprCtr})`, action: "Karar verilmez; veri biriktirilir." }];
  }

  if (searchLike && m.ctr != null) {
    if (brand && m.ctr < T.ctrWeakBrand)
      out.push({ code: "g-ctr-brand", severity: "info", title: `Marka kampanyası CTR'ı %${f1(m.ctr)} (beklenen %15–30+)`, action: "Marka reklam metni ve konum (üst IS) kontrol edilir; rakip marka aramasına girmiş olabilir." });
    if (!brand && m.ctr < T.ctrWeakNonBrand)
      out.push({ code: "g-ctr-weak", severity: "info", title: `Marka dışı CTR %${f1(m.ctr)} (zayıf eşik %${T.ctrWeakNonBrand})`, action: "Reklam metni/teklif yenilenir; alakasız terimler için arama terimleri raporuna bakılır." });
  }
  if (goal !== "other" && b.cpc != null && m.cpc != null && m.cpc > b.cpc * (1 + T.cpcAboveAvgPct / 100) && i.cur.clicks >= 30) {
    out.push({
      code: "g-cpc-high",
      // Trafik hedefinde tıklama maliyeti ana KPI'dır: uyarı düzeyi.
      severity: goal === "traffic" ? "warning" : "info",
      title: `CPC (${f1(m.cpc)}) ${goal === "traffic" ? "trafik" : "hesap"} ortalamasının %${f0((m.cpc / b.cpc - 1) * 100)} üstünde`,
      action: "Kalite Puanı ve açık artırma analizi; marka dışıysa eşleme türü kontrol edilir.",
    });
  }
  if (goal === "traffic" && b.cpc != null && m.cpc != null && i.cur.clicks >= 30 && m.cpc <= b.cpc * 0.8) {
    out.push({ code: "g-traffic-cheap", severity: "positive", title: `CPC trafik ortalamasının %${f0((1 - m.cpc / b.cpc) * 100)} altında: verimli tıklama`, action: "Bütçe kademeli artırılır; ziyaret kalitesi (GA4 etkileşim süresi) doğrulanır." });
  }
  if (goal === "traffic" && i.cur.conv > 0) {
    out.push({ code: "g-traffic-converts", severity: "info", title: `Tıklama hedefli ama ${f1(i.cur.conv)} dönüşüm getirdi`, action: "Dönüşüm tabanlı teklif stratejisiyle test edilebilir; bu kampanya satış KPI'larıyla yargılanmaz." });
  }
  const cvrWeak = i.kind === "ecommerce" ? T.cvrWeakEcom : T.cvrWeakLead;
  if (sales && i.cur.clicks >= T.minClicksCvr && m.cvr != null && m.cvr < cvrWeak && !brand) {
    out.push({ code: "g-cvr-weak", severity: "warning", title: `CVR %${f1(m.cvr)} (zayıf eşik %${cvrWeak})`, action: "Açılış sayfası, fiyat/teklif ve arama terimi kalitesi kontrol edilir." });
  }

  const p = i.prev && i.prev.impr >= T.minImprCtr ? gMetrics(i.prev) : null;
  if (p && i.prev) {
    const cpcD = direction(m.cpc, p.cpc);
    const cvrD = i.cur.clicks >= T.minClicksCvr && i.prev.clicks >= T.minClicksCvr ? direction(m.cvr, p.cvr) : null;
    const cpaD = direction(m.cpa, p.cpa);
    if (sales) {
      if (cpcD && cvrD && cpaD) {
        const f = cpcCvrCpa(cpcD, cvrD, cpaD);
        if (f) out.push(f);
      }
      out.push(
        ...trendCombos(
          direction(i.cur.impr, i.prev.impr),
          direction(m.ctr, p.ctr),
          cvrD,
          direction(i.cur.clicks, i.prev.clicks),
          direction(i.cur.conv, i.prev.conv),
        ),
      );
    } else if (goal === "traffic" && cpcD === "up" && direction(m.ctr, p.ctr) === "down") {
      // Dönüşüm tabloları trafik kampanyasına uygulanmaz; tıklama maliyeti ve alaka okunur.
      out.push({ code: "g-traffic-cost-up", severity: "warning", title: "CPC artıyor, CTR düşüyor: reklam alakası / Kalite Puanı zayıflıyor", action: "Reklam metni ve arama terimleri yenilenir; rekabet için açık artırma analizine bakılır." });
    }
  }

  if (i.shares) {
    if (brand && (i.shares.budgetLost ?? 0) > T.brandBudgetLostMax) {
      out.push({ code: "g-brand-budget", severity: "critical", title: `Marka kampanyası bütçe nedeniyle %${f0((i.shares.budgetLost ?? 0) * 100)} gösterim kaybediyor`, action: "Marka kampanyası hiçbir zaman bütçe nedeniyle sınırlı kalmamalı; ucuzdur ve rakipler marka trafiğini alır." });
    } else {
      const f = lostShareCombo(i.shares);
      if (f) out.push(f);
    }
  }

  const refCpa = i.targetCpa ?? b.cpa;
  if (sales && refCpa != null && i.cur.conv <= 0 && i.cur.cost >= refCpa * T.closeCpaMultiple && !brand) {
    out.push({ code: "g-no-conv", severity: "critical", title: `Maliyet ${i.targetCpa != null ? "hedef" : "ortalama"} CPA'nın ${T.closeCpaMultiple} katını geçti, dönüşüm yok`, action: "Önce dönüşüm takibi kontrol edilir; sorun yoksa kampanya/anahtar kelime duraklatılır." });
  }
  return out;
}

export type GDecision = "scale" | "keep" | "fix" | "close" | "wait";
export const G_DECISION_LABEL: Record<GDecision, string> = {
  scale: "Ölçekle", keep: "Koru", fix: "Düzelt", close: "Kapat / yeniden kur", wait: "Bekle",
};

/** Kampanya karar tablosu (kitap s.15). Başabaş yoksa hedef CPA, o da yoksa marka ortalaması. */
export function googleCampaignDecision(opts: {
  cur: GTotals;
  benchmark: GTotals;
  kind: TenantKind;
  targetCpa: number | null;
  daysOfData: number;
  budgetLost: number | null;
  name: string;
  /** Analiz hedefi — varsayılan "sales". */
  goal?: AdGoal;
}): { decision: GDecision; reason: string } {
  const T = G_THRESHOLDS;
  const m = gMetrics(opts.cur);
  const b = gMetrics(opts.benchmark);
  const goal = opts.goal ?? "sales";
  if (opts.daysOfData < T.minDaysDecision) {
    return { decision: "wait", reason: `Karar en az ${T.minDaysDecision} günlük (dönüşüm gecikmesi tamamlanmış) veriyle verilir` };
  }
  if (goal === "other") {
    return { decision: "keep", reason: "Bilinirlik hedefi: dönüşüm KPI'larıyla yargılanmaz; gösterim payı ve maliyet izlenir" };
  }
  if (goal === "traffic") {
    // Tıklama hedefli kampanya tıklama maliyetiyle yargılanır; dönüşüm beklenmez.
    if (m.cpc == null || b.cpc == null || m.cpc <= 0) {
      return { decision: "wait", reason: "Karar için yeterli tıklama verisi yok" };
    }
    const r = b.cpc / m.cpc;
    const lost = opts.budgetLost ?? 0;
    if (r >= T.scaleRatio && lost >= T.budgetLostHigh)
      return { decision: "scale", reason: `CPC trafik ortalamasının %${f0((1 - 1 / r) * 100)} altında ve bütçeden %${f0(lost * 100)} kayıp: bütçe %20 artırılır, 1 hafta beklenir` };
    if (r >= 1) return { decision: "keep", reason: "CPC trafik ortalamasında/altında: reklam metni ve negatif kelime iyileştirmeleri" };
    if (r >= 0.7) return { decision: "fix", reason: `CPC trafik ortalamasının %${f0((1 / r - 1) * 100)} üstünde: Kalite Puanı, eşleme türü ve teklif gözden geçirilir` };
    if (opts.daysOfData >= T.minDaysCloseCampaign)
      return { decision: "close", reason: `CPC trafik ortalamasının %${f0((1 / r - 1) * 100)} üstünde ve ${T.minDaysCloseCampaign}+ gün: bütçe verimli kampanyalara kaydırılır` };
    return { decision: "fix", reason: `CPC trafik ortalamasının %${f0((1 / r - 1) * 100)} üstünde: düzeltmelere rağmen sürerse (4+ hafta) kapat/yeniden kur` };
  }
  const refCpa = opts.targetCpa ?? b.cpa;
  if (opts.cur.conv <= 0 && refCpa != null && opts.cur.cost >= refCpa * T.closeCpaMultiple) {
    return { decision: "fix", reason: "Dönüşüm yok: önce takip, sonra anahtar kelime/arama terimi temizliği" };
  }
  let ratio: number | null = null;
  let basis = "";
  if (opts.kind === "ecommerce" && m.roas != null && b.roas != null) {
    ratio = m.roas / b.roas; basis = "ROAS marka ortalamasına göre";
  } else if (m.cpa != null && refCpa != null) {
    ratio = refCpa / m.cpa; basis = opts.targetCpa != null ? "CPA hedefe göre" : "CPA marka ortalamasına göre";
  }
  if (ratio == null) return { decision: "wait", reason: "Karar için yeterli dönüşüm verisi yok" };
  const ctrGood = m.ctr != null && b.ctr != null && m.ctr >= b.ctr;
  if (ratio >= T.scaleRatio && (opts.budgetLost ?? 0) >= T.budgetLostHigh)
    return { decision: "scale", reason: `${basis} %${f0((ratio - 1) * 100)} üstte ve bütçeden %${f0((opts.budgetLost ?? 0) * 100)} kayıp: bütçe %20 artırılır, 1 hafta beklenir` };
  if (ratio >= 1) return { decision: "keep", reason: `${basis} dengede/üstte: negatif, reklam metni ve sayfa iyileştirmeleri` };
  if (ratio >= 0.7 && ctrGood) return { decision: "fix", reason: `${basis} biraz altta ama CTR iyi: sayfa, fiyat, arama terimi temizliği` };
  if (opts.daysOfData >= T.minDaysCloseCampaign)
    return { decision: "close", reason: `${basis} %${f0((1 - ratio) * 100)} altta ve ${T.minDaysCloseCampaign}+ gün: bütçe kazanan kampanyalara kaydırılır` };
  return { decision: "fix", reason: `${basis} %${f0((1 - ratio) * 100)} altta: düzeltmelere rağmen sürerse (4+ hafta) kapat/yeniden kur` };
}

export type TermRow = {
  term: string;
  campaign: string;
  adGroup: string;
  totals: GTotals;
  /** Kampanyanın hedefi — trafik kampanyasında dönüşüm kuralları uygulanmaz. */
  goal?: AdGoal;
};

/** Arama terimi kuralları (kitap s.5–6). */
export function evaluateSearchTerms(opts: {
  rows: TermRow[];
  keywordTexts: Set<string>;
  targetCpa: number | null;
  benchmark: GTotals;
}): Map<string, Finding[]> {
  const T = G_THRESHOLDS;
  const out = new Map<string, Finding[]>();
  const refCpa = opts.targetCpa ?? gMetrics(opts.benchmark).cpa;
  const add = (k: string, f: Finding) => out.set(k, [...(out.get(k) ?? []), f]);
  const avg = gMetrics(opts.benchmark);
  for (const r of opts.rows) {
    const key = `${r.campaign}~${r.adGroup}~${r.term}`;
    const m = gMetrics(r.totals);
    if (INFO_INTENT.test(r.term)) {
      add(key, { code: "g-term-info", severity: r.totals.cost > 0 ? "warning" : "info", title: "Bilgi amaçlı terim (nedir/nasıl/bedava/pdf/örnek/ilan/maaş/ikinci el)", action: "E-ticaret ve hizmette genelde negatif eklenir." });
    } else if (PRICE_INTENT.test(r.term)) {
      add(key, { code: "g-term-price", severity: "info", title: "Fiyat odaklı terim (ucuz/en ucuz): düşük kaliteli lead/sipariş getirebilir", action: "Markanın konumuna göre negatif düşünülür." });
    }
    const sales = (r.goal ?? "sales") === "sales";
    if (sales && refCpa != null && r.totals.conv <= 0 && r.totals.cost >= refCpa) {
      const twice = r.totals.cost >= refCpa * 2;
      add(key, { code: "g-term-no-conv", severity: twice ? "critical" : "warning", title: `Harcama hedef CPA'yı ${twice ? "2 katı " : ""}geçti, dönüşüm yok`, action: twice ? "Negatif eklenir (kısmen alakalıysa 2 kat CPA'dan sonra)." : "Kesin alakasızsa hemen negatif; kısmen alakalıysa 2 kat CPA'ya kadar izlenir." });
    }
    if (r.totals.conv > 0 && !opts.keywordTexts.has(r.term.toLowerCase())) {
      add(key, { code: "g-term-winner", severity: "positive", title: "Dönüşüm getiren terim anahtar kelime olarak yok", action: "Tam/sıralı eşleme olarak eklenir; teklif ve reklam metni terime özelleştirilir." });
    }
    // CTR × CVR (terim düzeyi) — yalnızca dönüşüm hedefli kampanyada
    if (sales && r.totals.impr >= T.minImprCtr && r.totals.clicks >= T.minClicksCvr && m.ctr != null && m.cvr != null && avg.ctr != null && avg.cvr != null) {
      const hiCtr = m.ctr >= avg.ctr, hiCvr = m.cvr >= avg.cvr;
      if (hiCtr && hiCvr) add(key, { code: "g-term-win2", severity: "positive", title: "CTR ve CVR yüksek: kazanan terim", action: "Tam eşleme olarak ayrı eklenir; teklif/bütçe korunur." });
      else if (hiCtr && !hiCvr) add(key, { code: "g-term-curious", severity: "warning", title: "CTR yüksek, CVR düşük: merak var, satın alma niyeti yok ya da sayfa vaadi karşılamıyor", action: "Negatif veya ayrı açılış sayfası." });
      else if (!hiCtr && hiCvr) add(key, { code: "g-term-adtext", severity: "info", title: "CTR düşük, CVR yüksek: niyet doğru, reklam metni zayıf", action: "Reklam metni terime göre yazılır." });
      else add(key, { code: "g-term-irrelevant", severity: "warning", title: "CTR ve CVR düşük: alakasız terim", action: "Negatif eklenir / anahtar kelime durdurulur." });
    }
  }
  return out;
}

/** Terim listesi geneli: alakasız harcama payı (kitap s.2). */
export function irrelevantSpendShare(rows: TermRow[]): { sharePct: number; total: number } {
  const total = rows.reduce((s, r) => s + r.totals.cost, 0);
  if (total <= 0) return { sharePct: 0, total };
  const bad = rows
    .filter((r) => INFO_INTENT.test(r.term))
    .reduce((s, r) => s + r.totals.cost, 0);
  return { sharePct: (bad / total) * 100, total };
}

export type KeywordRow = {
  keyword: string;
  matchType: string;
  campaign: string;
  adGroup: string;
  totals: GTotals;
  goal?: AdGoal;
};

/** Anahtar kelime kuralları (kitap s.7). */
export function evaluateKeywords(opts: { rows: KeywordRow[]; targetCpa: number | null; benchmark: GTotals }): {
  byKey: Map<string, Finding[]>;
  general: Finding[];
} {
  const T = G_THRESHOLDS;
  const byKey = new Map<string, Finding[]>();
  const general: Finding[] = [];
  const refCpa = opts.targetCpa ?? gMetrics(opts.benchmark).cpa;
  const add = (k: string, f: Finding) => byKey.set(k, [...(byKey.get(k) ?? []), f]);
  const keyOf = (r: KeywordRow) => `${r.campaign}~${r.adGroup}~${r.keyword}~${r.matchType}`;

  for (const r of opts.rows) {
    if ((r.goal ?? "sales") === "sales" && refCpa != null && r.totals.conv <= 0 && r.totals.cost >= refCpa * T.closeCpaMultiple) {
      add(keyOf(r), { code: "g-kw-no-conv", severity: "critical", title: `Gösterim alıyor, harcama ${T.closeCpaMultiple}× CPA'yı geçti, 0 dönüşüm`, action: "Duraklatılır veya eşleme daraltılır (önce dönüşüm takibi kontrol edilir)." });
    }
  }
  const total = opts.rows.reduce((s, r) => s + r.totals.cost, 0);
  if (total > 0 && opts.rows.length >= 5) {
    const sorted = [...opts.rows].sort((a, b) => b.totals.cost - a.totals.cost);
    let acc = 0, n = 0;
    for (const r of sorted) { acc += r.totals.cost; n++; if ((acc / total) * 100 >= T.topKeywordSharePct) break; }
    if (n <= Math.ceil(sorted.length * 0.2)) {
      general.push({ code: "g-kw-concentrated", severity: "info", title: `Harcamanın %${f0((acc / total) * 100)}'i ${n} kelimeden geliyor`, action: "Bu kelimeler ayrı reklam grubuna/kampanyaya alınıp ayrı bütçe/hedefle yönetilebilir." });
    }
  }
  // Aynı kelime+eşleme birden çok reklam grubunda → kendi kendine rekabet
  const seen = new Map<string, Set<string>>();
  for (const r of opts.rows) {
    const k = `${r.keyword.toLowerCase()}~${r.matchType}`;
    const set = seen.get(k) ?? new Set();
    set.add(`${r.campaign}/${r.adGroup}`);
    seen.set(k, set);
  }
  for (const r of opts.rows) {
    const set = seen.get(`${r.keyword.toLowerCase()}~${r.matchType}`);
    if (set && set.size > 1) {
      add(keyOf(r), { code: "g-kw-dup", severity: "warning", title: `Aynı kelime ${set.size} reklam grubunda tekrar ediyor: kendi kendine rekabet`, action: "Tekrarlar temizlenir." });
    }
  }
  return { byKey, general };
}
