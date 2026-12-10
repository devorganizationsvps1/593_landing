/**
 * "Meta Reklam Analizi – Kapsamlı Kural Kitabı" kuralları (saf, test edilebilir).
 * EĞER (metrik hareketleri) → TEŞHİS → AKSİYON. Yalnızca öneri üretir; hiçbir şey uygulamaz.
 * Eşikler başlangıç değerleridir (kitabın kendi ifadesiyle).
 */
import { metricsOf, type TenantKind, type Totals } from "./core";

export type Severity = "critical" | "warning" | "info" | "positive";

export type Finding = {
  code: string;
  severity: Severity;
  /** Teşhis. */
  title: string;
  /** Önerilen aksiyon. */
  action: string;
};

export const RULE_THRESHOLDS = {
  minImpressionsCtr: 1000,
  minLinkClicksCvr: 100,
  /** "Sabit" bandı: bu orandan az değişim yatay sayılır (%). */
  flatBandPct: 10,
  ctrDropActionPct: 20,
  /** Sıklık (yeni kitle / remarketing). */
  freqNew: 3,
  freqRemarketing: 8,
  weakLinkCtr: 0.8,
  hookWeak: 25,
  hookGood: 30,
  holdWeak: 20,
  allCtrToLinkRatio: 3,
  lpvRateWeak: 70,
  atcRateWeak: 5,
  icRateWeak: 40,
  buyRateWeak: 50,
  totalBuyWeak: 20,
  dominantSpendShare: 80,
  adsPerSetMax: 6,
  segmentMinConversions: 5,
  segmentCpaMultiple: 2,
  placementMinSharePct: 20,
  audienceNetworkSharePct: 5,
  demographicMismatchPp: 15,
  hourMinDays: 14,
} as const;

export type Dir = "up" | "down" | "flat";

/** İki dönem arasında yön; ±band içinde "flat". Veri yoksa null. */
export function direction(
  cur: number | null,
  prev: number | null,
  band: number = RULE_THRESHOLDS.flatBandPct,
): Dir | null {
  if (cur == null || prev == null || prev === 0) return null;
  const ch = ((cur - prev) / prev) * 100;
  if (ch > band) return "up";
  if (ch < -band) return "down";
  return "flat";
}

const pctDelta = (cur: number | null, prev: number | null): number | null =>
  cur == null || prev == null || prev === 0 ? null : ((cur - prev) / prev) * 100;

const f1 = (n: number) =>
  new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(n);

export const REMARKETING_NAME = /remarket|retarget|rmkt|\brt\b|sepet|abandon|dpa|katalog/i;
export function isRemarketingName(...names: string[]): boolean {
  return names.some((n) => REMARKETING_NAME.test(n));
}

export type EvalInput = {
  cur: Totals;
  prev: Totals | null;
  /** Marka (hesap) toplamı — kıyas tabanı. */
  benchmark: Totals;
  kind: TenantKind;
  /** Hedef CPA (TenantThreshold.cplTarget) — yoksa null, marka ortalaması kullanılır. */
  targetCpa: number | null;
  remarketing: boolean;
  /** İlk harcama son 7 günde ve önceki dönemde veri yok. */
  learning: boolean;
  level: "campaign" | "adset" | "ad";
};

/** CTR × Sıklık tablosu (sayfa 5). */
function ctrFrequency(ctr: Dir, freq: Dir): Finding | null {
  if (ctr === "up" && freq === "up")
    return { code: "ctr-up-freq-up", severity: "info", title: "CTR ve sıklık artıyor: kitle hâlâ ilgili, tekrar görmek ikna ediyor", action: "Sorun yok; CPA ve ROAS izlenir." };
  if (ctr === "up")
    return { code: "ctr-up-freq-flat", severity: "positive", title: "CTR artıyor, sıklık sabit/düşük: kreatif yeni kişilerde çalışıyor", action: "Bütçe kademeli artırılır (en fazla %20–30, 2–3 gün arayla)." };
  if (ctr === "flat" && freq === "up")
    return { code: "freq-up-ctr-flat", severity: "info", title: "Sıklık artıyor, CTR sabit: kitle daralmaya başladı, henüz zarar yok", action: "Yeni kreatif hazırlanır, 3–5 gün içinde eklenir." };
  if (ctr === "down" && freq === "up")
    return { code: "creative-fatigue", severity: "critical", title: "CTR düşüyor, sıklık artıyor: kreatif yorgunluğu / kitle doygunluğu", action: "Yeni kreatif veya varyasyon eklenir (ilk 3 sn değiştirmek en hızlısı); kitle genişletilir. Kazanan tamamen kapatılmaz." };
  if (ctr === "down" && freq === "down")
    return { code: "delivery-shift", severity: "warning", title: "CTR ve sıklık birlikte düşüyor: teslimat daha ilgisiz kişilere kaymış olabilir", action: "Yerleşim ve demografi kırılımı incelenir." };
  if (ctr === "down")
    return { code: "creative-no-interest", severity: "warning", title: "CTR düşüyor, sıklık sabit/düşük: kreatif ilgi çekmiyor ya da kitle yanlış", action: "Hook ve görsel değiştirilir; hedefleme kontrol edilir." };
  return null;
}

/** CPM × CTR tablosu (sayfa 5). */
function cpmCtr(cpm: Dir, ctr: Dir): Finding | null {
  if (cpm === "up" && ctr === "flat")
    return { code: "cpm-up-ctr-flat", severity: "info", title: "CPM artıyor, CTR sabit: açık artırma rekabeti arttı (sezon / rakip)", action: "Kreatif sorunu değil; sabır veya teklif stratejisi gözden geçirilir." };
  if (cpm === "up" && ctr === "down")
    return { code: "cpm-up-ctr-down", severity: "warning", title: "CPM artıyor, CTR düşüyor: Meta reklamı daha az ilgili buluyor (kalite sıralaması düşmüş olabilir)", action: "Kreatif yenilenir." };
  if (cpm === "down" && ctr === "down")
    return { code: "cpm-down-ctr-down", severity: "warning", title: "CPM ve CTR düşüyor: teslimat ucuz ama düşük kaliteli envantere kaymış olabilir (Audience Network, kenar Reels)", action: "Yerleşim kırılımına bakılır." };
  if (cpm === "down" && ctr === "up")
    return { code: "cpm-down-ctr-up", severity: "positive", title: "CPM düşüyor, CTR artıyor: ilgili ve ucuz teslimat (en iyi durum)", action: "Ölçeklenir." };
  return null;
}

/** CPC × CPA tablosu (sayfa 6). */
function cpcCpa(cpc: Dir, cpa: Dir): Finding | null {
  if (cpc === "up" && cpa === "up")
    return { code: "cpc-up-cpa-up", severity: "warning", title: "CPC ve CPA artıyor: sorun reklam tarafında (CPM veya CTR)", action: "CPM × CTR ve CTR × sıklık tablolarına bakılır." };
  if (cpc === "flat" && cpa === "up")
    return { code: "cpc-flat-cpa-up", severity: "warning", title: "CPC sabit, CPA artıyor: sorun site tarafında (dönüşüm oranı düştü)", action: "Huni: stok, fiyat, site hızı, ödeme sürecine bakılır." };
  if (cpc === "down" && cpa === "up")
    return { code: "cpc-down-cpa-up", severity: "warning", title: "CPC düşüyor, CPA artıyor: ucuz ama niyetsiz trafik", action: "Optimizasyon olayı ve yerleşimler kontrol edilir." };
  if (cpc === "up" && cpa === "down")
    return { code: "cpc-up-cpa-down", severity: "info", title: "CPC artıyor, CPA düşüyor: pahalı ama nitelikli trafik", action: "Sorun değil; CPA esas alınır." };
  return null;
}

/** Tek satır (kampanya / set / reklam) için kural kitabı teşhisleri. */
export function evaluateEntity(i: EvalInput): Finding[] {
  const T = RULE_THRESHOLDS;
  const out: Finding[] = [];
  const m = metricsOf(i.cur);
  const b = metricsOf(i.benchmark);

  if (i.cur.impressions < T.minImpressionsCtr) {
    return [{ code: "min-data", severity: "info", title: `Veri az (${i.cur.impressions} gösterim; CTR yorumu için en az ${T.minImpressionsCtr})`, action: "Karar verilmez; veri biriktirilir." }];
  }
  if (i.learning) {
    out.push({ code: "learning", severity: "info", title: "Öğrenme aşamasında olabilir (ilk 7 gün): dalgalanma normal", action: "3–7 gün dokunulmaz; sadece ciddi kayıpta müdahale." });
  }

  const p = i.prev && i.prev.impressions >= T.minImpressionsCtr ? metricsOf(i.prev) : null;

  // Trend tabloları
  if (p) {
    const ctrD = direction(m.ctrEff, p.ctrEff);
    const freqD = direction(m.frequency, p.frequency);
    const cpmD = direction(m.cpm, p.cpm);
    const cpcD = direction(m.linkCpc ?? m.cpc, p.linkCpc ?? p.cpc);
    const cpaD = direction(m.cpa, p.cpa);
    if (ctrD && freqD) {
      const f = ctrFrequency(ctrD, freqD);
      if (f) out.push(f);
    }
    if (cpmD && ctrD) {
      const f = cpmCtr(cpmD, ctrD);
      if (f) out.push(f);
    }
    if (cpcD && cpaD) {
      const f = cpcCpa(cpcD, cpaD);
      if (f) out.push(f);
    }
    const ctrCh = pctDelta(m.ctrEff, p.ctrEff);
    if (ctrCh != null && ctrCh <= -T.ctrDropActionPct && !out.some((f) => f.code === "creative-fatigue")) {
      out.push({ code: "ctr-drop", severity: "warning", title: `CTR %${f1(Math.abs(ctrCh))} düştü (erken uyarı: önce CTR düşer, CPA en son bozulur)`, action: "CPA'nın bozulması beklenmez; %20 düşüş aksiyon sinyalidir." });
    }
  }

  // Yorgunluk eşiği (sıklık)
  const freqLimit = i.remarketing ? T.freqRemarketing : T.freqNew;
  if (m.frequency != null && m.frequency >= freqLimit && p && direction(m.ctrEff, p.ctrEff) === "down") {
    out.push({ code: "freq-limit", severity: "critical", title: `Sıklık ${f1(m.frequency)} (${i.remarketing ? "remarketing" : "yeni kitle"} sınırı ${freqLimit}) ve CTR düşüyor: kreatif yorgun`, action: "Yeni varyasyon ekle; kitle doygunsa genişlet / süre penceresini uzat." });
  } else if (m.frequency != null && m.frequency >= freqLimit) {
    out.push({ code: "freq-high", severity: "warning", title: `Sıklık yüksek (${f1(m.frequency)}; sınır ${freqLimit}). Not: günlük ortalama hesaplanır, 7 günlük sıklık daha yüksek olabilir`, action: "CTR'ı izle; düşüyorsa yeni kreatif." });
  }

  // İlgi çekmeme (sayfa 8)
  if (m.linkCtr != null && b.linkCtr != null && b.linkCtr > 0 && m.linkCtr < b.linkCtr / 2) {
    out.push({ code: "ctr-half-of-avg", severity: "warning", title: `Bağlantı CTR'ı (%${f1(m.linkCtr)}) hesap ortalamasının (%${f1(b.linkCtr)}) yarısının altında: kreatif tutmamış`, action: "Kapat veya hook/görseli kökten değiştir." });
  } else if (m.linkCtr != null && m.linkCtr < T.weakLinkCtr) {
    out.push({ code: "link-ctr-weak", severity: "info", title: `Bağlantı CTR'ı %${f1(m.linkCtr)} (zayıf eşik %${T.weakLinkCtr})`, action: "Remarketing değilse hook ve görsel gözden geçirilir." });
  }
  if (m.ctr != null && m.linkCtr != null && m.linkCtr > 0 && m.ctr / m.linkCtr > T.allCtrToLinkRatio) {
    out.push({ code: "all-ctr-gap", severity: "warning", title: "Tüm CTR, bağlantı CTR'ının 3 katından fazla: tıklamalar siteye gitmiyor (profil/yorum/görsel)", action: "CTA ve yerleşim kontrol edilir." });
  }

  // Hook / hold (video)
  if (i.cur.videoPlay >= 100 && m.hookRate != null) {
    const hook = m.hookRate;
    const hold = m.holdRate;
    if (hook < T.hookWeak) {
      out.push({ code: "hook-weak", severity: "warning", title: `Hook rate %${f1(hook)} (zayıf eşik %${T.hookWeak}): ilk kare durdurmuyor`, action: "Hareketle başla, yüz/ürün ilk saniyede, büyük yazılı hook, sorun-çözüm açılışı." });
    } else if (hook >= T.hookGood && hold != null && hold < T.holdWeak) {
      out.push({ code: "hold-weak", severity: "warning", title: `Hook iyi (%${f1(hook)}) ama hold kötü (%${f1(hold)}): video uzun veya yavaş`, action: "Kısalt, ürünü ve faydayı erkene al." });
    } else if (hook >= T.hookGood && hold != null && hold >= T.holdWeak && m.linkCtr != null && m.linkCtr < T.weakLinkCtr) {
      out.push({ code: "watch-no-click", severity: "warning", title: "Hook ve hold iyi, CTR kötü: izleniyor ama eyleme dönmüyor", action: "Net CTA, fiyat/teklif, aciliyet (stok, süre)." });
    }
  }

  // Huni (sadece e-ticaret)
  if (i.kind === "ecommerce") {
    const steps: Array<{ name: string; v: number | null; weak: number; den: number; action: string }> = [
      { name: "LPV / bağlantı tıklaması", v: m.lpvRate, weak: T.lpvRateWeak, den: i.cur.linkClicks, action: "PageSpeed testi, yerleşim kırılımı, link kontrolü; optimizasyonu LPV'ye almayı düşün." },
      { name: "Sepete ekleme / LPV", v: m.atcRate, weak: T.atcRateWeak, den: i.cur.lpv, action: "Reklam-sayfa eşleşmesi, stok, fiyat, fotoğraf, yorum ve iade bilgisi kontrolü (kreatif değil, sayfa ve teklif)." },
      { name: "Ödeme başlatma / sepete ekleme", v: m.icRate, weak: T.icRateWeak, den: i.cur.addToCart, action: "Kargo bilgisini ürün sayfasına taşı, misafir ödeme aç, minimum tutarı kontrol et." },
      { name: "Satın alma / ödeme başlatma", v: m.buyRate, weak: T.buyRateWeak, den: i.cur.checkout, action: "Ödeme sayfası test satın alması; taksit/kapıda ödeme, 3D Secure, güven. Bütçe artırmak parayı boşa harcar." },
    ];
    let worst: { s: (typeof steps)[number]; gap: number } | null = null;
    for (const s of steps) {
      if (s.v == null || s.den < T.minLinkClicksCvr / 2) continue;
      if (s.v < s.weak) {
        const gap = s.v / s.weak;
        if (!worst || gap < worst.gap) worst = { s, gap };
      }
    }
    if (worst) {
      out.push({ code: "funnel-leak", severity: "warning", title: `Huni: ${worst.s.name} %${f1(worst.s.v ?? 0)} (zayıf eşik %${worst.s.weak}) — en büyük kayıp burada`, action: worst.s.action });
    }
    if (m.linkCtr != null && m.linkCtr >= 1 && m.cvr != null && i.cur.linkClicks >= T.minLinkClicksCvr && m.cvr < 1) {
      out.push({ code: "ctr-high-cvr-low", severity: "warning", title: `CTR yüksek (%${f1(m.linkCtr)}) ama dönüşüm oranı düşük (%${f1(m.cvr)}): reklam vaadi ile sayfa uyuşmuyor / clickbait / fiyat şoku`, action: "Açılış sayfası, fiyat, teklif ve mesaj uyumu kontrol edilir." });
    } else if (m.linkCtr != null && m.linkCtr < T.weakLinkCtr && m.cvr != null && i.cur.linkClicks >= T.minLinkClicksCvr && m.cvr >= 2) {
      out.push({ code: "ctr-low-cvr-high", severity: "info", title: "CTR düşük, dönüşüm oranı yüksek: kreatif doğru kişiyi seçiyor ama az kişiyi çekiyor", action: "Mesaj korunur; sadece hook ve görsel test edilir." });
    }
  }

  // Kapatma / bekleme (hedef CPA veya marka ortalaması)
  const refCpa = i.targetCpa ?? b.cpa;
  const refName = i.targetCpa != null ? "hedef CPA" : "marka ortalama CPA";
  if (refCpa != null && !i.learning) {
    if (i.level !== "campaign" && i.cur.conversions <= 0 && i.cur.spend >= refCpa * 2) {
      out.push({ code: "close-no-sales", severity: "critical", title: `Harcama ${refName}'nın 2 katını geçti, hiç dönüşüm yok`, action: "Kapatılır (kitap: kapat)." });
    } else if (m.cpa != null && m.cpa >= refCpa * 1.5 && p && direction(m.ctrEff, p.ctrEff) === "down") {
      out.push({ code: "close-cpa-ctr", severity: "critical", title: `CPA ${refName}'nın ${f1(m.cpa / refCpa)} katı ve CTR düşüyor`, action: "Kapatılır veya varyasyonu yapılır." });
    }
  }
  return out;
}

export type CampaignDecision = "scale" | "keep" | "fix" | "close" | "wait";
export const DECISION_LABEL: Record<CampaignDecision, string> = {
  scale: "Ölçekle",
  keep: "Koru",
  fix: "Düzelt",
  close: "Kapat",
  wait: "Bekle",
};

/**
 * Kampanya karar tablosu (sayfa 15–16). Başabaş ROAS/CPA tanımlı olmadığından
 * e-ticarette marka ortalaması ROAS'ı, lead'de hedef CPA (yoksa ortalama CPA) esas alınır.
 */
export function campaignDecision(opts: {
  cur: Totals;
  prev: Totals | null;
  benchmark: Totals;
  kind: TenantKind;
  targetCpa: number | null;
  learning: boolean;
}): { decision: CampaignDecision; reason: string } {
  const { cur, prev, benchmark, kind, targetCpa, learning } = opts;
  const m = metricsOf(cur);
  const b = metricsOf(benchmark);
  const refCpa = targetCpa ?? b.cpa;
  if (learning) return { decision: "wait", reason: "Öğrenme aşaması: 3–7 gün beklenir" };
  if (cur.conversions <= 0 && refCpa != null && cur.spend >= refCpa * 2) {
    return { decision: "close", reason: "Harcama hedef CPA'nın 2 katını geçti, dönüşüm yok" };
  }
  const freqLow = m.frequency == null || m.frequency < RULE_THRESHOLDS.freqNew;
  const ctrGood = m.ctrEff != null && b.ctrEff != null && m.ctrEff >= b.ctrEff;
  let ratio: number | null = null;
  let basis = "";
  if (kind === "ecommerce" && m.roas != null && b.roas != null) {
    ratio = m.roas / b.roas;
    basis = "ROAS marka ortalamasına göre";
  } else if (m.cpa != null && refCpa != null) {
    ratio = refCpa / m.cpa;
    basis = targetCpa != null ? "CPA hedefe göre" : "CPA marka ortalamasına göre";
  }
  if (ratio == null) return { decision: "wait", reason: "Karar için yeterli dönüşüm verisi yok" };
  const ctrTrendDown = prev && direction(m.ctrEff, metricsOf(prev).ctrEff) === "down";
  if (ratio >= 1.3 && freqLow && !ctrTrendDown) return { decision: "scale", reason: `${basis} %${f1((ratio - 1) * 100)} üstte, sıklık düşük: bütçe %20 artırılır, 2–3 gün beklenir` };
  if (ratio >= 1) return { decision: "keep", reason: `${basis} dengede/üstte: dokunulmaz, yeni kreatif eklenir` };
  if (ratio >= 0.7 && ctrGood) return { decision: "fix", reason: `${basis} biraz altta ama CTR iyi: sorun sitede/teklifte, huni incelenir` };
  return { decision: "close", reason: `${basis} %${f1((1 - ratio) * 100)} altta: set bazında kapatma/bütçe kaydırma değerlendirilir (en az 7–14 gün veriyle)` };
}

/** Set içi reklam harcama dağılımı (sayfa 9). */
export function adsetSpendDistribution(opts: {
  ads: Array<{ id: string; name: string; totals: Totals }>;
  targetCpa: number | null;
  benchmark: Totals;
}): Finding[] {
  const T = RULE_THRESHOLDS;
  const out: Finding[] = [];
  const active = opts.ads.filter((a) => a.totals.spend > 0);
  const total = active.reduce((s, a) => s + a.totals.spend, 0);
  if (active.length > T.adsPerSetMax) {
    out.push({ code: "too-many-ads", severity: "info", title: `Sette ${active.length} aktif reklam var (ideal 3–6): bütçe dağılır, öğrenme yavaşlar`, action: "Zayıfları kapat; gerçek test için A/B Testi veya ayrı set kullan." });
  }
  if (total <= 0) return out;
  const top = [...active].sort((a, b) => b.totals.spend - a.totals.spend)[0];
  const share = (top.totals.spend / total) * 100;
  if (active.length > 1 && share >= T.dominantSpendShare) {
    const cpa = metricsOf(top.totals).cpa;
    const ref = opts.targetCpa ?? metricsOf(opts.benchmark).cpa;
    if (cpa != null && ref != null) {
      out.push(
        cpa <= ref
          ? { code: "dominant-good", severity: "info", title: `"${top.name}" harcamanın %${f1(share)}'ini alıyor ve CPA hedefin altında: Meta doğru kazananı seçmiş`, action: "Dokunulmaz; diğerleri yeni kreatiflerle değiştirilir." }
          : { code: "dominant-bad", severity: "critical", title: `"${top.name}" harcamanın %${f1(share)}'ini alıyor ama CPA hedefin üstünde: Meta yanlış kreatife yığılmış olabilir`, action: "O kreatif kapatılır; bütçe diğerlerine dağılır." },
      );
    }
  }
  return out;
}

export type SegmentInput = { key: string; label: string; totals: Totals };

/** Kırılım kuralları (sayfa 14–15). `kind` kırılım türü. */
export function evaluateBreakdown(opts: {
  breakdown: "placement" | "age" | "gender" | "region" | "hour" | "device";
  rows: SegmentInput[];
  tenantKind: TenantKind;
  daysOfData: number;
}): Map<string, Finding[]> {
  const T = RULE_THRESHOLDS;
  const out = new Map<string, Finding[]>();
  const push = (key: string, f: Finding) => out.set(key, [...(out.get(key) ?? []), f]);
  const totalSpend = opts.rows.reduce((s, r) => s + r.totals.spend, 0);
  const totalConv = opts.rows.reduce((s, r) => s + r.totals.conversions, 0);
  if (totalSpend <= 0) return out;
  const avgCpa = totalConv > 0 ? totalSpend / totalConv : null;

  for (const r of opts.rows) {
    const share = (r.totals.spend / totalSpend) * 100;
    const convShare = totalConv > 0 ? (r.totals.conversions / totalConv) * 100 : 0;
    const cpa = r.totals.conversions > 0 ? r.totals.spend / r.totals.conversions : null;
    const enough = r.totals.conversions >= T.segmentMinConversions;

    if (opts.breakdown === "placement") {
      if (r.key === "audience_network" && share >= T.audienceNetworkSharePct && opts.tenantKind === "ecommerce") {
        push(r.key, { code: "audience-network", severity: "warning", title: `Audience Network harcamanın %${f1(share)}'ini alıyor: genelde kalitesiz trafik`, action: "Satış kampanyalarında genelde kapatılır." });
      }
      if (share >= T.placementMinSharePct && enough && cpa != null && avgCpa != null && cpa >= avgCpa * T.segmentCpaMultiple) {
        push(r.key, { code: "placement-cpa", severity: "warning", title: `Harcamanın %${f1(share)}'ini alıyor, CPA ortalamanın ${f1(cpa / avgCpa)} katı`, action: "Kreatif o yerleşime uyarlanır (Reels için 9:16); düzelmezse hariç tutulur." });
      }
    } else if (opts.breakdown === "age" || opts.breakdown === "gender") {
      if (totalConv >= 10 && Math.abs(share - convShare) >= T.demographicMismatchPp && share >= 10) {
        push(r.key, { code: "demo-mismatch", severity: "info", title: `Harcama payı %${f1(share)}, dönüşüm payı %${f1(convShare)}: harcama ile satış uyumsuz`, action: "Kreatif satış getiren segmente göre uyarlanır; dışlama son çaredir." });
      }
    } else if (opts.breakdown === "region") {
      if (enough && cpa != null && avgCpa != null && cpa >= avgCpa * T.segmentCpaMultiple) {
        push(r.key, { code: "region-cpa", severity: "info", title: `CPA ortalamanın ${f1(cpa / avgCpa)} katı`, action: "Kargo/teslimat süresine bakılır; ayrı bütçe veya mesaj düşünülür." });
      }
    } else if (opts.breakdown === "hour") {
      if (opts.daysOfData >= T.hourMinDays && enough && cpa != null && avgCpa != null && cpa >= avgCpa * T.segmentCpaMultiple) {
        push(r.key, { code: "hour-cpa", severity: "info", title: `Bu saatte CPA ortalamanın ${f1(cpa / avgCpa)} katı`, action: "2–3 haftalık sürekli kötü saatlerde plan düşünülür; yalnızca ömür boyu bütçeyle mümkündür, dikkatli kullanılır." });
      }
    }
  }
  return out;
}

/** En fazla `max` aksiyon: önem sırası, sonra harcama. */
export function topActions<T extends { severity: Severity; spend: number }>(
  items: T[],
  max = 5,
): T[] {
  const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2, positive: 3 };
  return items
    .filter((x) => x.severity === "critical" || x.severity === "warning")
    .sort((a, b) => rank[a.severity] - rank[b.severity] || b.spend - a.spend)
    .slice(0, max);
}
