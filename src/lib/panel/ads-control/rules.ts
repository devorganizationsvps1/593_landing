/**
 * "Meta Reklam Analizi – Kapsamlı Kural Kitabı" kuralları (saf, test edilebilir).
 * EĞER (metrik hareketleri) → TEŞHİS → AKSİYON. Yalnızca öneri üretir; hiçbir şey uygulamaz.
 * Eşikler başlangıç değerleridir (kitabın kendi ifadesiyle).
 */
import {
  CREATIVE_PART_LABEL,
  creativeInterest,
  DESTINATION_LABEL,
  goalGroupName,
  metricsOf,
  primaryConversions,
  resolveCreativeFormat,
  salesLeadLabel,
  THRESHOLDS,
  tracksLpv,
  trafficCost,
  visitCostLabel,
  type AdDestination,
  type AdGoal,
  type CreativeFormat,
  type CreativePart,
  type TenantKind,
  type Totals,
} from "./core";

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
  /** Trafik: ziyaret maliyeti grup ortalamasının bu katı ve üstü = pahalı. */
  trafficCostHighMultiple: 1.5,
  /** Trafik: ziyaret maliyeti grup ortalamasının bu katı ve altı = verimli. */
  trafficCostGoodMultiple: 0.8,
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
  /** Kıyas tabanı: satırın hedef+yönlendirme yapısının marka toplamı. */
  benchmark: Totals;
  kind: TenantKind;
  /** Analiz hedefi (reklam seti yapısından) — varsayılan "sales". */
  goal?: AdGoal;
  /** Yönlendirme — LPV / huni kuralları yalnızca web sitesinde uygulanır. */
  destination?: AdDestination;
  /** Video / görsel — hook yalnızca videoda. */
  format?: CreativeFormat;
  /** Kampanya hedefi (Meta objective) — yapı uyumsuzluğu teşhisi için. */
  objective?: string;
  /** Hedef CPA (TenantThreshold.cplTarget) — yoksa null, yapı ortalaması kullanılır. */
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

/**
 * CPC × CPA tablosu (sayfa 6). Dönüşümün gerçekleştiği yer yönlendirmeye göre değişir:
 * form Meta içinde, mesaj WhatsApp/DM'de, site yalnızca web yönlendirmesinde.
 */
export function cpcCpa(
  cpc: Dir,
  cpa: Dir,
  destination: AdDestination = "unknown",
  kind: TenantKind = "ecommerce",
): Finding | null {
  const cost = destination === "form" ? "form maliyeti" : destination === "messaging" ? "mesaj maliyeti" : "CPA";
  const Cost = cost === "CPA" ? "CPA" : cost[0].toLocaleUpperCase("tr") + cost.slice(1);
  if (cpc === "up" && cpa === "up")
    return { code: "cpc-up-cpa-up", severity: "warning", title: `CPC ve ${cost} artıyor: sorun reklam tarafında (CPM veya CTR)`, action: "CPM × CTR ve CTR × sıklık tablolarına bakılır." };
  if (cpc === "flat" && cpa === "up") {
    if (destination === "form")
      return { code: "cpc-flat-cpa-up", severity: "warning", title: "CPC sabit, form maliyeti artıyor: form açılıyor ama daha az kişi tamamlıyor", action: "Form soruları ve zorunlu alanlar sadeleştirilir; teklif ve form giriş metni netleştirilir." };
    if (destination === "messaging")
      return { code: "cpc-flat-cpa-up", severity: "warning", title: "CPC sabit, mesaj maliyeti artıyor: tıklanıyor ama daha az konuşma başlıyor", action: "Hazır karşılama mesajı, WhatsApp bağlantısı ve çalışma saatleri kontrol edilir." };
    if (kind === "ecommerce")
      return { code: "cpc-flat-cpa-up", severity: "warning", title: "CPC sabit, CPA artıyor: sorun site tarafında (dönüşüm oranı düştü)", action: "Huni: stok, fiyat, site hızı, ödeme sürecine bakılır." };
    return { code: "cpc-flat-cpa-up", severity: "warning", title: "CPC sabit, CPA artıyor: sitedeki dönüşüm oranı düştü", action: "Açılış sayfası, site formu / randevu akışı ve dönüşüm etiketi kontrol edilir." };
  }
  if (cpc === "down" && cpa === "up")
    return {
      code: "cpc-down-cpa-up",
      severity: "warning",
      title:
        destination === "form" || destination === "messaging"
          ? `CPC düşüyor, ${cost} artıyor: ucuz ama niyetsiz tıklama`
          : "CPC düşüyor, CPA artıyor: ucuz ama niyetsiz trafik",
      action: "Optimizasyon olayı ve yerleşimler kontrol edilir.",
    };
  if (cpc === "up" && cpa === "down")
    return { code: "cpc-up-cpa-down", severity: "info", title: `CPC artıyor, ${cost} düşüyor: pahalı ama nitelikli tıklama`, action: `Sorun değil; ${Cost} esas alınır.` };
  return null;
}

const SALES_OBJECTIVE = /SALES|LEADS|CONVERSIONS|CATALOG/;

/**
 * Ziyaret hedefli satır (web sitesi trafik veya Instagram trafik): amaç nitelikli ziyaret.
 * Ziyaret maliyeti kendi hedef grubunun ortalamasıyla kıyaslanır. Web sitesinde tıklamanın
 * sayfaya ulaşma oranı da okunur; profil yönlendirmesinde sitede ölçüm yoktur.
 * "Dönüşüm yok → kapat" kuralları bilinçli olarak uygulanmaz.
 */
function evaluateVisits(i: EvalInput, already: Finding[]): Finding[] {
  const T = RULE_THRESHOLDS;
  const out: Finding[] = [];
  const goal: AdGoal = i.goal === "profile" ? "profile" : "traffic";
  const destination = i.destination ?? "unknown";
  const m = metricsOf(i.cur);
  const lpv = tracksLpv(goal, destination, i.cur.lpv);
  const tc = trafficCost(i.cur, i.benchmark, { lpv });
  const label = visitCostLabel(goal, tc.basis);
  const group = goalGroupName(goal);

  if (goal === "profile" && SALES_OBJECTIVE.test(i.objective ?? "")) {
    out.push({ code: "structure-sales-to-profile", severity: "warning", title: "Kampanya hedefi satış/dönüşüm ama reklam Instagram/Facebook profiline yönleniyor: sitede dönüşüm ölçülemez", action: "Satış bekleniyorsa yönlendirme web sitesine alınır; amaç profil büyütmekse kampanya hedefi trafik/etkileşim olmalı." });
  }

  const enoughClicks = i.cur.linkClicks >= THRESHOLDS.trafficMinLinkClicks;
  // LPV sıfırsa sızıntı değil, ölçüm eksikliğidir (aşağıda ayrı teşhis).
  const lpvLeak =
    lpv && enoughClicks && i.cur.lpv > 0 && m.lpvRate != null && m.lpvRate < THRESHOLDS.lpvRateWeak;
  if (lpvLeak && m.lpvRate != null) {
    out.push({ code: "traffic-lpv-leak", severity: "warning", title: `Bağlantı tıklamalarının yalnızca %${f1(m.lpvRate)}'i sayfaya ulaşıyor (zayıf eşik %${THRESHOLDS.lpvRateWeak}): yavaş açılış, yanlışlıkla tıklama veya kalitesiz yerleşim`, action: "PageSpeed testi ve yerleşim kırılımı (Audience Network) incelenir; optimizasyon 'açılış sayfası görüntüleme'ye alınır. Bütçe artırılmaz." });
  } else if (goal === "traffic" && destination === "website" && enoughClicks && i.cur.lpv <= 0) {
    out.push({ code: "traffic-no-lpv", severity: "warning", title: "Yönlendirme web sitesi ama açılış sayfası görüntüleme (LPV) hiç ölçülmemiş", action: "Meta Pixel ve sayfa görüntüleme olayı kontrol edilir; ölçüm yokken ziyaret kalitesi yorumlanamaz." });
  }

  if (tc.cur != null && tc.ref != null && tc.ref > 0) {
    const r = tc.cur / tc.ref;
    if (r >= T.trafficCostHighMultiple) {
      out.push({ code: "traffic-cost-high", severity: "warning", title: `${label} ${group} ortalamasının ${f1(r)} katı: pahalı ziyaret`, action: "Hook/görsel ve kitle test edilir; bütçe ucuz ziyaret getiren setlere kaydırılır." });
    } else if (r <= T.trafficCostGoodMultiple && !lpvLeak) {
      out.push({
        code: "traffic-cost-good",
        severity: "positive",
        title: `${label} ${group} ortalamasının %${f1((1 - r) * 100)} altında: verimli ziyaret`,
        action:
          goal === "profile"
            ? "Bütçe kademeli artırılır; Instagram'da takip ve mesaj artışı ayrıca doğrulanır."
            : "Bütçe kademeli artırılır; web ziyaret kalitesi (GA4 etkileşim süresi, hemen çıkma) doğrulanır.",
      });
    }
  }

  if (i.prev && i.prev.impressions >= T.minImpressionsCtr) {
    const pc = trafficCost(i.cur, i.prev, { lpv });
    const ch = pctDelta(pc.cur, pc.ref);
    const explained = already.some((f) => f.code.startsWith("cpm-") || f.code === "creative-fatigue");
    if (ch != null && ch >= T.ctrDropActionPct && !explained) {
      out.push({ code: "traffic-cost-up", severity: "warning", title: `${visitCostLabel(goal, pc.basis)} önceki döneme göre %${f1(ch)} arttı`, action: "CPM ve CTR'a bakılır: CPM arttıysa rekabet, CTR düştüyse kreatif yorgunluğu." });
    }
  }

  if (goal === "traffic" && i.cur.conversions > 0) {
    out.push({
      code: "traffic-converts",
      severity: "info",
      title: `Web sitesi trafik hedefli ama ${f1(i.cur.conversions)} dönüşüm getirdi`,
      action: "Dönüşüm hedefli kampanyada test edilebilir; bu kampanya satış KPI'larıyla yargılanmaz.",
    });
  }
  return out;
}

const CREATIVE_WEAK_ACTION: Record<CreativePart, string> = {
  ctr: "CTA ve teklif netleştirilir; görsel/başlık kitleye göre yeniden yazılır.",
  hook: "İlk 3 saniye değiştirilir: hareketle açılış, yüz/ürün ilk karede, büyük yazılı hook.",
  engagement: "Mesaj ve görsel kitleyle uyumlu mu kontrol edilir; soru/fayda odaklı metin denenir.",
};

/**
 * Kreatif okuması — format (video/görsel) ve yönlendirmeye göre bileşenler.
 * Görselde kanca yok; mesaj/formda etkileşim CTR kadar kritik.
 */
export function creativeFindings(opts: {
  cur: Totals;
  benchmark: Totals;
  format?: CreativeFormat;
  destination?: AdDestination;
  goal?: AdGoal;
}): Finding[] {
  const format =
    opts.format ??
    resolveCreativeFormat({
      videoPlay: opts.cur.videoPlay,
      impressions: opts.cur.impressions,
    });
  const c = creativeInterest({
    cur: opts.cur,
    benchmark: opts.benchmark,
    format,
    destination: opts.destination,
  });
  if (c.score == null) return [];
  const part = c.weakest;
  const partText =
    part && c.parts[part] != null
      ? ` (en zayıf: ${CREATIVE_PART_LABEL[part]} ${f1(c.parts[part] ?? 0)}×)`
      : "";
  const formatNote = format === "image" ? "görsel" : format === "video" ? "video" : "kreatif";
  if (c.level === "low") {
    // Reklamın asıl sonucu (form / mesaj / dönüşüm maliyeti) aynı yapıdan iyiyse ilgi skoru teşhis değildir.
    if (opts.goal === "sales") {
      const destination = opts.destination ?? "unknown";
      const conv = primaryConversions(opts.cur, destination);
      const cpa = metricsOf(opts.cur, { destination }).cpa;
      const refCpa = metricsOf(opts.benchmark, { destination }).cpa;
      if (conv > 0 && cpa != null && refCpa != null && cpa <= refCpa) return [];
    }
    return [
      {
        code: "creative-weak",
        severity: "warning",
        title: `${formatNote} ilgisi zayıf: aynı yapı ortalamasının %${f1((1 - c.score) * 100)} altında${partText}`,
        action:
          part === "hook" && format === "image"
            ? CREATIVE_WEAK_ACTION.ctr
            : part
              ? CREATIVE_WEAK_ACTION[part]
              : format === "video"
                ? "İlk 3 sn ve CTA yenilenir."
                : "Görsel, başlık ve CTA yenilenir.",
      },
    ];
  }
  if (c.level === "high") {
    return [
      {
        code: "creative-strong",
        severity: "positive",
        title: `${formatNote} ilgi çekiyor: aynı yapı ortalamasının %${f1((c.score - 1) * 100)} üstünde`,
        action: "Varyasyonları üretilir ve aynı yapıdaki diğer setlere taşınır; sıklık izlenir.",
      },
    ];
  }
  return [];
}

/**
 * Tek satır (kampanya / set / reklam) için teşhisler: yapıya (hedef + yönlendirme + format)
 * göre KPI kuralları + her satırda kreatif okuması.
 */
export function evaluateEntity(i: EvalInput): Finding[] {
  const format =
    i.format ??
    resolveCreativeFormat({
      videoPlay: i.cur.videoPlay,
      impressions: i.cur.impressions,
    });
  const out = evaluateStructure({ ...i, format });
  if (out.some((f) => f.code === "min-data")) return out;
  return [
    ...out,
    ...creativeFindings({
      cur: i.cur,
      benchmark: i.benchmark,
      format,
      destination: i.destination,
      goal: i.goal ?? "sales",
    }),
  ];
}

function evaluateStructure(i: EvalInput): Finding[] {
  const T = RULE_THRESHOLDS;
  const out: Finding[] = [];
  const goal = i.goal ?? "sales";
  const destination = i.destination ?? "unknown";
  const format =
    i.format ??
    resolveCreativeFormat({
      videoPlay: i.cur.videoPlay,
      impressions: i.cur.impressions,
    });
  const metricOpts = { destination, format };
  const m = metricsOf(i.cur, metricOpts);
  const b = metricsOf(i.benchmark, metricOpts);
  const conv = primaryConversions(i.cur, destination);
  const salesLabel = salesLeadLabel(i.kind, destination);

  if (i.cur.impressions < T.minImpressionsCtr) {
    return [{ code: "min-data", severity: "info", title: `Veri az (${i.cur.impressions} gösterim; CTR yorumu için en az ${T.minImpressionsCtr})`, action: "Karar verilmez; veri biriktirilir." }];
  }
  if (i.learning) {
    out.push({ code: "learning", severity: "info", title: "Öğrenme aşamasında olabilir (ilk 7 gün): dalgalanma normal", action: "3–7 gün dokunulmaz; sadece ciddi kayıpta müdahale." });
  }

  const p =
    i.prev && i.prev.impressions >= T.minImpressionsCtr
      ? metricsOf(i.prev, metricOpts)
      : null;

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
    // CPC × CPA yalnızca dönüşüm hedefli kampanyada anlamlıdır.
    if (goal === "sales" && cpcD && cpaD) {
      const f = cpcCpa(cpcD, cpaD, destination, i.kind);
      if (f) out.push(f);
    }
    const ctrCh = pctDelta(m.ctrEff, p.ctrEff);
    if (ctrCh != null && ctrCh <= -T.ctrDropActionPct && !out.some((f) => f.code === "creative-fatigue")) {
      out.push({ code: "ctr-drop", severity: "warning", title: `CTR %${f1(Math.abs(ctrCh))} düştü (erken uyarı: önce CTR düşer, ${salesLabel} en son bozulur)`, action: `${salesLabel} bozulması beklenmez; %20 düşüş aksiyon sinyalidir.` });
    }
  }

  // Yorgunluk eşiği (sıklık)
  const freqLimit = i.remarketing ? T.freqRemarketing : T.freqNew;
  if (m.frequency != null && m.frequency >= freqLimit && p && direction(m.ctrEff, p.ctrEff) === "down") {
    out.push({ code: "freq-limit", severity: "critical", title: `Sıklık ${f1(m.frequency)} (${i.remarketing ? "remarketing" : "yeni kitle"} sınırı ${freqLimit}) ve CTR düşüyor: kreatif yorgun`, action: "Yeni varyasyon ekle; kitle doygunsa genişlet / süre penceresini uzat." });
  } else if (m.frequency != null && m.frequency >= freqLimit) {
    out.push({ code: "freq-high", severity: "warning", title: `Sıklık yüksek (${f1(m.frequency)}; sınır ${freqLimit}). Not: günlük ortalama hesaplanır, 7 günlük sıklık daha yüksek olabilir`, action: "CTR'ı izle; düşüyorsa yeni kreatif." });
  }

  // İlgi çekmeme — bilinirlik/etkileşim hedefinde tıklama beklenmez.
  const clickGoal = goal !== "other";
  const websiteLike = destination === "website" || destination === "unknown";
  if (clickGoal) {
    if (m.linkCtr != null && b.linkCtr != null && b.linkCtr > 0 && m.linkCtr < b.linkCtr / 2) {
      out.push({
        code: "ctr-half-of-avg",
        severity: "warning",
        title: `Bağlantı CTR'ı (%${f1(m.linkCtr)}) aynı yapı ortalamasının (%${f1(b.linkCtr)}) yarısının altında: kreatif tutmamış`,
        action:
          format === "video"
            ? "Kapat veya ilk 3 sn / CTA kökten değiştir."
            : "Kapat veya görsel/başlık kökten değiştir.",
      });
    } else if (m.linkCtr != null && m.linkCtr < T.weakLinkCtr) {
      out.push({
        code: "link-ctr-weak",
        severity: "info",
        title: `Bağlantı CTR'ı %${f1(m.linkCtr)} (zayıf eşik %${T.weakLinkCtr})`,
        action:
          format === "video"
            ? "Remarketing değilse hook ve CTA gözden geçirilir."
            : "Remarketing değilse görsel ve CTA gözden geçirilir.",
      });
    }
    // Site dışı yapılarda “tıklama siteye gitmiyor” teşhisi yanıltıcıdır.
    if (
      websiteLike &&
      m.ctr != null &&
      m.linkCtr != null &&
      m.linkCtr > 0 &&
      m.ctr / m.linkCtr > T.allCtrToLinkRatio
    ) {
      out.push({ code: "all-ctr-gap", severity: "warning", title: "Tüm CTR, bağlantı CTR'ının 3 katından fazla: tıklamalar siteye gitmiyor (profil/yorum/görsel)", action: "CTA ve yerleşim kontrol edilir." });
    }
  }

  // Hook / hold — yalnızca video kreatif.
  const videoCreative =
    format === "video" || (format === "unknown" && i.cur.videoPlay >= 100);
  if (videoCreative && i.cur.videoPlay >= 100 && m.hookRate != null) {
    const hook = m.hookRate;
    const hold = m.holdRate;
    if (hook < T.hookWeak) {
      out.push({ code: "hook-weak", severity: "warning", title: `Hook rate %${f1(hook)} (zayıf eşik %${T.hookWeak}): ilk kare durdurmuyor`, action: "Hareketle başla, yüz/ürün ilk saniyede, büyük yazılı hook, sorun-çözüm açılışı." });
    } else if (hook >= T.hookGood && hold != null && hold < T.holdWeak) {
      out.push({ code: "hold-weak", severity: "warning", title: `Hook iyi (%${f1(hook)}) ama hold kötü (%${f1(hold)}): video uzun veya yavaş`, action: "Kısalt, ürünü ve faydayı erkene al." });
    } else if (clickGoal && hook >= T.hookGood && hold != null && hold >= T.holdWeak && m.linkCtr != null && m.linkCtr < T.weakLinkCtr) {
      out.push({
        code: "watch-no-click",
        severity: "warning",
        title:
          destination === "messaging"
            ? "Hook ve hold iyi, CTR kötü: izleniyor ama mesaja dönmüyor"
            : destination === "form"
              ? "Hook ve hold iyi, CTR kötü: izleniyor ama form açılmıyor"
              : "Hook ve hold iyi, CTR kötü: izleniyor ama eyleme dönmüyor",
        action:
          destination === "messaging"
            ? "WhatsApp CTA netleştirilir; teklif ve ilk mesaj metni güçlendirilir."
            : destination === "form"
              ? "Form açma CTA’sı ve teklif netleştirilir; form alan sayısı azaltılır."
              : "Net CTA, fiyat/teklif, aciliyet (stok, süre).",
      });
    }
  }

  // Ziyaret hedefi (web / profil): satış KPI'larıyla yargılanmaz.
  if (goal === "traffic" || goal === "profile") {
    out.push(...evaluateVisits(i, out));
    return out;
  }
  if (goal === "other") return out;

  // Satış — yönlendirmeye göre ayrı teşhis.
  if (destination === "messaging") {
    out.push(...evaluateMessagingSales(i, m, b, conv, salesLabel));
  } else if (destination === "form") {
    out.push(...evaluateFormSales(i, m, b, conv, salesLabel));
  } else if (i.kind === "ecommerce" && websiteLike) {
    out.push(...evaluateWebsiteSalesFunnel(i, m, T));
  }

  // Kapatma / bekleme (hedef CPA veya aynı yapı ortalaması)
  const refCpa = i.targetCpa ?? b.cpa;
  // Kıyas maliyet üzerinden; ROAS okunan satırda da metin CPA yazar (yüksek CPA = kötü).
  const costLabel = salesLabel === "ROAS" ? "CPA" : salesLabel;
  const refName = i.targetCpa != null ? "hedef CPA" : `${DESTINATION_LABEL[destination]} ortalama ${costLabel}`;
  if (refCpa != null && !i.learning) {
    if (i.level !== "campaign" && conv <= 0 && i.cur.spend >= refCpa * 2) {
      out.push({
        code: "close-no-sales",
        severity: "critical",
        title:
          destination === "messaging"
            ? `Harcama ${refName} eşiğinin 2 katını geçti, başlayan mesaj yok`
            : destination === "form"
              ? `Harcama ${refName} eşiğinin 2 katını geçti, form lead yok`
              : `Harcama ${refName}'nın 2 katını geçti, hiç dönüşüm yok`,
        action: "Kapatılır (kitap: kapat).",
      });
    } else if (m.cpa != null && m.cpa >= refCpa * 1.5 && p && direction(m.ctrEff, p.ctrEff) === "down") {
      out.push({
        code: "close-cpa-ctr",
        severity: "critical",
        title: `${costLabel}, ${refName}'nın ${f1(m.cpa / refCpa)} katı ve CTR düşüyor`,
        action: "Kapatılır veya varyasyonu yapılır.",
      });
    }
  }
  return out;
}

/** WhatsApp / DM satış: site hunisi yok; konuşma CPA + CTR/etkileşim. */
function evaluateMessagingSales(
  i: EvalInput,
  m: ReturnType<typeof metricsOf>,
  b: ReturnType<typeof metricsOf>,
  conv: number,
  salesLabel: string,
): Finding[] {
  const out: Finding[] = [];
  const T = RULE_THRESHOLDS;
  if (m.cpa != null && b.cpa != null && b.cpa > 0 && m.cpa >= b.cpa * T.trafficCostHighMultiple) {
    out.push({
      code: "msg-cpa-high",
      severity: "warning",
      title: `${salesLabel} aynı yapı ortalamasının ${f1(m.cpa / b.cpa)} katı: pahalı mesaj`,
      action: "CTA (WhatsApp), teklif ve kitle test edilir; ucuz konuşma getiren setlere bütçe kaydırılır.",
    });
  } else if (
    conv > 0 &&
    m.cpa != null &&
    b.cpa != null &&
    b.cpa > 0 &&
    m.cpa <= b.cpa * T.trafficCostGoodMultiple
  ) {
    out.push({
      code: "msg-cpa-good",
      severity: "positive",
      title: `${salesLabel} aynı yapı ortalamasının %${f1((1 - m.cpa / b.cpa) * 100)} altında: verimli mesaj`,
      action: "Bütçe kademeli artırılır; yanıt süresi ve ilk mesaj kalitesi ayrıca izlenir.",
    });
  }
  if (
    m.linkCtr != null &&
    m.linkCtr >= 1 &&
    m.cvr != null &&
    (i.cur.linkClicks >= T.minLinkClicksCvr || i.cur.clicks >= T.minLinkClicksCvr) &&
    m.cvr < 2
  ) {
    out.push({
      code: "msg-click-no-start",
      severity: "warning",
      title: `CTR iyi ama konuşma oranı düşük (%${f1(m.cvr)}): tıklanıyor, sohbet açılmıyor`,
      action: "Click-to-WhatsApp akışı, ön doldurulmuş mesaj ve çalışma saatleri kontrol edilir.",
    });
  }
  return out;
}

/** Anlık form satış: site hunisi yok; form lead CPA. */
function evaluateFormSales(
  i: EvalInput,
  m: ReturnType<typeof metricsOf>,
  b: ReturnType<typeof metricsOf>,
  conv: number,
  salesLabel: string,
): Finding[] {
  const out: Finding[] = [];
  const T = RULE_THRESHOLDS;
  if (m.cpa != null && b.cpa != null && b.cpa > 0 && m.cpa >= b.cpa * T.trafficCostHighMultiple) {
    out.push({
      code: "form-cpa-high",
      severity: "warning",
      title: `${salesLabel} aynı yapı ortalamasının ${f1(m.cpa / b.cpa)} katı: pahalı lead`,
      action: "Form alan sayısı azaltılır; teklif ve kreatif test edilir.",
    });
  } else if (
    conv > 0 &&
    m.cpa != null &&
    b.cpa != null &&
    b.cpa > 0 &&
    m.cpa <= b.cpa * T.trafficCostGoodMultiple
  ) {
    out.push({
      code: "form-cpa-good",
      severity: "positive",
      title: `${salesLabel} aynı yapı ortalamasının %${f1((1 - m.cpa / b.cpa) * 100)} altında: verimli form`,
      action: "Bütçe kademeli artırılır; lead kalitesi (iletişim / randevu) ayrıca doğrulanır.",
    });
  }
  if (
    m.linkCtr != null &&
    m.linkCtr >= 1 &&
    m.cvr != null &&
    (i.cur.linkClicks >= T.minLinkClicksCvr || i.cur.clicks >= T.minLinkClicksCvr) &&
    m.cvr < 5
  ) {
    out.push({
      code: "form-open-no-submit",
      severity: "warning",
      title: `CTR iyi ama form tamamlanma oranı düşük (%${f1(m.cvr)}): form açılıyor ama bitmiyor olabilir`,
      action: "Zorunlu alanlar sadeleştirilir; gizlilik metni ve teşvik netleştirilir.",
    });
  }
  return out;
}

/** Web sitesi e-ticaret hunisi. */
function evaluateWebsiteSalesFunnel(
  i: EvalInput,
  m: ReturnType<typeof metricsOf>,
  T: typeof RULE_THRESHOLDS,
): Finding[] {
  const out: Finding[] = [];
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
    out.push({ code: "ctr-low-cvr-high", severity: "info", title: "CTR düşük, dönüşüm oranı yüksek: kreatif doğru kişiyi seçiyor ama az kişiyi çekiyor", action: "Mesaj korunur; sadece görsel/hook test edilir." });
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
  /** Analiz hedefi — varsayılan "sales" (dönüşüm hedefli). */
  goal?: AdGoal;
  destination?: AdDestination;
}): { decision: CampaignDecision; reason: string } {
  const { cur, prev, benchmark, kind, targetCpa, learning } = opts;
  const goal = opts.goal ?? "sales";
  const destination = opts.destination ?? "unknown";
  const m = metricsOf(cur, { destination });
  const b = metricsOf(benchmark, { destination });
  const refCpa = targetCpa ?? b.cpa;
  const conv = primaryConversions(cur, destination);
  const salesLabel = salesLeadLabel(kind, destination);
  const useRoas =
    kind === "ecommerce" &&
    (destination === "website" || destination === "unknown");
  if (learning) return { decision: "wait", reason: "Öğrenme aşaması: 3–7 gün beklenir" };

  if (goal === "traffic" || goal === "profile") {
    const lpv = tracksLpv(goal, opts.destination ?? "unknown", cur.lpv);
    const tc = trafficCost(cur, benchmark, { lpv });
    if (tc.cur == null || tc.ref == null || tc.cur <= 0) {
      return { decision: "wait", reason: "Karar için yeterli tıklama verisi yok" };
    }
    const label = visitCostLabel(goal, tc.basis);
    const group = goalGroupName(goal);
    if (
      lpv &&
      cur.lpv > 0 &&
      cur.linkClicks >= THRESHOLDS.trafficMinLinkClicks &&
      m.lpvRate != null &&
      m.lpvRate < THRESHOLDS.lpvRateWeak
    ) {
      return { decision: "fix", reason: `Tıklamaların %${f1(m.lpvRate)}'i sayfaya ulaşıyor: önce site hızı ve yerleşim düzeltilir, bütçe artırılmaz` };
    }
    const r = tc.ref / tc.cur;
    const lowFreq = m.frequency == null || m.frequency < RULE_THRESHOLDS.freqNew;
    const ctrDown = prev && direction(m.ctrEff, metricsOf(prev).ctrEff) === "down";
    if (r >= 1.3 && lowFreq && !ctrDown) return { decision: "scale", reason: `${label} ${group} ortalamasının %${f1((1 - 1 / r) * 100)} altında, sıklık düşük: bütçe %20 artırılır, 2–3 gün beklenir` };
    if (r >= 1) return { decision: "keep", reason: `${label} ${group} ortalamasında/altında: dokunulmaz, yeni kreatif eklenir` };
    if (r >= 0.7) return { decision: "fix", reason: `${label} ${group} ortalamasının %${f1((1 / r - 1) * 100)} üstünde: hook/görsel ve kitle test edilir` };
    return { decision: "close", reason: `${label} ${group} ortalamasının %${f1((1 / r - 1) * 100)} üstünde: bütçe verimli ${group} kampanyalarına kaydırılır` };
  }

  if (goal === "other") {
    if (m.cpm == null || b.cpm == null || m.cpm <= 0) {
      return { decision: "wait", reason: "Karar için yeterli gösterim verisi yok" };
    }
    const r = b.cpm / m.cpm;
    if (r >= 0.7) return { decision: "keep", reason: "Bilinirlik/etkileşim hedefi: satış KPI'larıyla yargılanmaz; CPM grup ortalaması düzeyinde" };
    return { decision: "fix", reason: `CPM grup ortalamasının %${f1((1 / r - 1) * 100)} üstünde: kitle ve yerleşim gözden geçirilir` };
  }

  if (conv <= 0 && refCpa != null && cur.spend >= refCpa * 2) {
    return {
      decision: "close",
      reason:
        destination === "messaging"
          ? `Harcama ${salesLabel} eşiğinin 2 katını geçti, başlayan mesaj yok`
          : destination === "form"
            ? `Harcama ${salesLabel} eşiğinin 2 katını geçti, form lead yok`
            : "Harcama hedef CPA'nın 2 katını geçti, dönüşüm yok",
    };
  }
  const freqLow = m.frequency == null || m.frequency < RULE_THRESHOLDS.freqNew;
  const ctrGood = m.ctrEff != null && b.ctrEff != null && m.ctrEff >= b.ctrEff;
  let ratio: number | null = null;
  let basis = "";
  if (useRoas && m.roas != null && b.roas != null) {
    ratio = m.roas / b.roas;
    basis = "ROAS aynı yapı ortalamasına göre";
  } else if (m.cpa != null && refCpa != null) {
    ratio = refCpa / m.cpa;
    basis =
      targetCpa != null
        ? `${salesLabel} hedefe göre`
        : `${salesLabel} aynı yapı ortalamasına göre`;
  }
  if (ratio == null) return { decision: "wait", reason: "Karar için yeterli dönüşüm verisi yok" };
  const ctrTrendDown =
    prev && direction(m.ctrEff, metricsOf(prev, { destination }).ctrEff) === "down";
  if (ratio >= 1.3 && freqLow && !ctrTrendDown)
    return {
      decision: "scale",
      reason: `${basis} %${f1((ratio - 1) * 100)} üstte, sıklık düşük: bütçe %20 artırılır, 2–3 gün beklenir`,
    };
  if (ratio >= 1)
    return { decision: "keep", reason: `${basis} dengede/üstte: dokunulmaz, yeni kreatif eklenir` };
  if (ratio >= 0.7 && ctrGood) {
    const fixHint =
      destination === "messaging"
        ? "sorun mesaj akışında/yanıtta olabilir"
        : destination === "form"
          ? "sorun form alanlarında/teklifte olabilir"
          : "sorun sitede/teklifte, huni incelenir";
    return { decision: "fix", reason: `${basis} biraz altta ama CTR iyi: ${fixHint}` };
  }
  return {
    decision: "close",
    reason: `${basis} %${f1((1 - ratio) * 100)} altta: set bazında kapatma/bütçe kaydırma değerlendirilir (en az 7–14 gün veriyle)`,
  };
}

/** Set içi reklam harcama dağılımı (sayfa 9). */
export function adsetSpendDistribution(opts: {
  ads: Array<{ id: string; name: string; totals: Totals }>;
  targetCpa: number | null;
  benchmark: Totals;
  /** Setin kampanya hedefi — varsayılan "sales". */
  goal?: AdGoal;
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
  const goal = opts.goal ?? "sales";
  if (goal === "other") return out;
  if (goal === "traffic" || goal === "profile") {
    if (active.length > 1 && share >= T.dominantSpendShare) {
      const tc = trafficCost(top.totals, opts.benchmark, { lpv: goal === "traffic" });
      if (tc.cur != null && tc.ref != null) {
        const label = visitCostLabel(goal, tc.basis).toLocaleLowerCase("tr");
        const group = goalGroupName(goal);
        out.push(
          tc.cur <= tc.ref
            ? { code: "dominant-good", severity: "info", title: `"${top.name}" harcamanın %${f1(share)}'ini alıyor ve ${label} ${group} ortalamasının altında: Meta doğru kazananı seçmiş`, action: "Dokunulmaz; diğerleri yeni kreatiflerle değiştirilir." }
            : { code: "dominant-bad", severity: "warning", title: `"${top.name}" harcamanın %${f1(share)}'ini alıyor ama ${label} ${group} ortalamasının üstünde`, action: "Diğer kreatiflere pay açılır; düzelmezse o kreatif kapatılır." },
        );
      }
    }
    return out;
  }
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

/**
 * Kırılım kuralları (sayfa 14–15). Segmentler setin hedefine göre okunur: satışta
 * dönüşüm ve CPA; web sitesi trafikte LPV maliyeti; Instagram trafikte profil ziyareti.
 * Bilinirlik hedefinde sonuç tabanlı kural uygulanmaz.
 */
export function evaluateBreakdown(opts: {
  breakdown: "placement" | "age" | "gender" | "region" | "hour" | "device";
  rows: SegmentInput[];
  tenantKind: TenantKind;
  daysOfData: number;
  /** Varsayılan "sales" (hesap geneli kırılım). */
  goal?: AdGoal;
}): Map<string, Finding[]> {
  const T = RULE_THRESHOLDS;
  const out = new Map<string, Finding[]>();
  const push = (key: string, f: Finding) => out.set(key, [...(out.get(key) ?? []), f]);
  const goal = opts.goal ?? "sales";
  const totalSpend = opts.rows.reduce((s, r) => s + r.totals.spend, 0);
  if (totalSpend <= 0 || goal === "other") return out;

  // Sonuç: hedefin ürettiği şey. Trafikte LPV varsa LPV, yoksa bağlantı tıklaması.
  const sum = (f: (t: Totals) => number) => opts.rows.reduce((s, r) => s + f(r.totals), 0);
  const useLpv = goal === "traffic" && sum((t) => t.lpv) > 0;
  const useLink = sum((t) => t.linkClicks) > 0;
  const result = (t: Totals): number =>
    goal === "sales" ? t.conversions : useLpv ? t.lpv : useLink ? t.linkClicks : t.clicks;
  const noun = goal === "sales" ? "dönüşüm" : goal === "profile" ? "Instagram ziyareti" : "web ziyaret";
  const costName =
    goal === "sales" ? "CPA" : goal === "profile" ? "Instagram ziyaret maliyeti" : "Web ziyaret maliyeti";
  // Ziyaret hacmi dönüşümden çok daha büyük: segment yorumu için daha yüksek taban.
  const minResults = goal === "sales" ? T.segmentMinConversions : THRESHOLDS.trafficMinLinkClicks;
  const minTotal = goal === "sales" ? 10 : THRESHOLDS.trafficMinLinkClicks * 2;

  const totalRes = sum(result);
  const avgCost = totalRes > 0 ? totalSpend / totalRes : null;

  for (const r of opts.rows) {
    const share = (r.totals.spend / totalSpend) * 100;
    const res = result(r.totals);
    const resShare = totalRes > 0 ? (res / totalRes) * 100 : 0;
    const cost = res > 0 ? r.totals.spend / res : null;
    const enough = res >= minResults;
    const pricey = enough && cost != null && avgCost != null && cost >= avgCost * T.segmentCpaMultiple;

    if (opts.breakdown === "placement") {
      if (r.key === "audience_network" && share >= T.audienceNetworkSharePct) {
        if (goal === "sales" && opts.tenantKind === "ecommerce") {
          push(r.key, { code: "audience-network", severity: "warning", title: `Audience Network harcamanın %${f1(share)}'ini alıyor: genelde kalitesiz trafik`, action: "Satış kampanyalarında genelde kapatılır." });
        } else if (goal === "traffic") {
          push(r.key, { code: "audience-network", severity: "warning", title: `Audience Network harcamanın %${f1(share)}'ini alıyor: yanlışlıkla tıklama ve sayfaya ulaşmayan ziyaret üretir`, action: "Trafik kampanyasında hariç tutulur veya optimizasyon 'açılış sayfası görüntüleme'ye alınır." });
        }
      }
      if (share >= T.placementMinSharePct && pricey && cost != null && avgCost != null) {
        push(r.key, { code: "placement-cpa", severity: "warning", title: `Harcamanın %${f1(share)}'ini alıyor, ${costName} ortalamanın ${f1(cost / avgCost)} katı`, action: "Kreatif o yerleşime uyarlanır (Reels için 9:16); düzelmezse hariç tutulur." });
      }
    } else if (opts.breakdown === "age" || opts.breakdown === "gender") {
      if (totalRes >= minTotal && Math.abs(share - resShare) >= T.demographicMismatchPp && share >= 10) {
        push(r.key, { code: "demo-mismatch", severity: "info", title: `Harcama payı %${f1(share)}, ${noun} payı %${f1(resShare)}: harcama ile ${noun} uyumsuz`, action: `Kreatif ${noun} getiren segmente göre uyarlanır; dışlama son çaredir.` });
      }
    } else if (opts.breakdown === "region") {
      if (pricey && cost != null && avgCost != null) {
        push(r.key, { code: "region-cpa", severity: "info", title: `${costName} ortalamanın ${f1(cost / avgCost)} katı`, action: "Kargo/teslimat süresine bakılır; ayrı bütçe veya mesaj düşünülür." });
      }
    } else if (opts.breakdown === "hour") {
      if (opts.daysOfData >= T.hourMinDays && pricey && cost != null && avgCost != null) {
        push(r.key, { code: "hour-cpa", severity: "info", title: `Bu saatte ${costName} ortalamanın ${f1(cost / avgCost)} katı`, action: "2–3 haftalık sürekli kötü saatlerde plan düşünülür; yalnızca ömür boyu bütçeyle mümkündür, dikkatli kullanılır." });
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
