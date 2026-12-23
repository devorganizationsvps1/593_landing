/**
 * Reklam kontrol analizi — saf hesaplama (DB / Next bağımlılığı yok, test edilebilir).
 * Yalnızca okuma: hiçbir platform yazması yapmaz.
 */

import { deriveMetaLeadParts, deriveMetaPurchase } from "@/lib/integrations/meta/metrics";

export type TenantKind = "ecommerce" | "lead";

/**
 * Analiz hedefi — reklam setinin yapısından (optimizasyon hedefi + yönlendirme) ve
 * kampanya hedefinden çıkar. KPI'lar hedefe göre okunur:
 *  - sales:   dönüşüm hedefli → ROAS (e-ticaret) / CPA (lead), huni
 *  - traffic: web sitesi trafik → ziyaret (LPV) maliyeti, sayfaya ulaşma, CTR
 *  - profile: Instagram (profil) trafik → Instagram ziyaret maliyeti, CTR, etkileşim
 *  - other:   bilinirlik / etkileşim / video → CPM, kanca-tutma, etkileşim
 * Kreatif metrikleri (CTR, kanca, tutma, etkileşim) her hedefte ayrıca incelenir.
 * Web sitesi ve Instagram trafik ayrı gruplardır; KPI ve gidişat birbirine karışmaz.
 */
export type AdGoal = "sales" | "traffic" | "profile" | "other";
export const AD_GOALS: readonly AdGoal[] = ["sales", "traffic", "profile", "other"];

export function goalLabel(goal: AdGoal, kind: TenantKind): string {
  if (goal === "sales") return kind === "ecommerce" ? "Satış" : "Dönüşüm (lead)";
  if (goal === "traffic") return "Web sitesi trafik";
  if (goal === "profile") return "Instagram trafik";
  return "Bilinirlik / etkileşim";
}

const PURCHASE_OBJECTIVES = new Set(["OUTCOME_SALES", "PRODUCT_CATALOG_SALES"]);
const LEAD_OBJECTIVES = new Set(["OUTCOME_LEADS", "LEAD_GENERATION", "MESSAGES"]);
const PURCHASE_OPTIMIZATIONS = new Set(["VALUE", "IN_APP_VALUE", "MESSAGING_PURCHASE_CONVERSION"]);
const LEAD_OPTIMIZATIONS = new Set([
  "LEAD_GENERATION",
  "QUALITY_LEAD",
  "QUALITY_CALL",
  "CONVERSATIONS",
  "MESSAGING_APPOINTMENT_CONVERSION",
]);
/** Satın alma adı. "dönüşüm" / "lead" burada yok — ikisi de satış sayılmaz. */
const PURCHASE_NAME = /sat[ıi][şs]|\bsales\b|\bpurchase\b|katalog|catalog/i;
const LEADISH_NAME = /\blead\b|\bform\b|mesaj|whatsapp|message/i;

export type PurchaseSignal = "purchase" | "lead" | "unknown";

/**
 * Satış hedefindeki kampanya satın alma mı, lead mi?
 * Marka tipi (lead / e-ticaret) bunu belirlemez. Belirsizse "unknown" —
 * ekran o zaman marka tipine düşer.
 */
export function purchaseSignal(input: {
  name?: string | null;
  objective?: string | null;
  optimizationGoal?: string | null;
  destination?: string | null;
  purchases?: number;
  formLeads?: number;
  messagingStarts?: number;
}): PurchaseSignal {
  const objective = (input.objective ?? "").trim().toUpperCase();
  const optimization = (input.optimizationGoal ?? "").trim().toUpperCase();
  const destination = (input.destination ?? "").trim().toLowerCase();

  if (LEAD_OBJECTIVES.has(objective)) return "lead";
  if (LEAD_OPTIMIZATIONS.has(optimization)) return "lead";
  if (destination === "form") return "lead";

  if (PURCHASE_OBJECTIVES.has(objective)) return "purchase";
  if (PURCHASE_OPTIMIZATIONS.has(optimization)) return "purchase";
  if (destination === "messaging") return "lead";

  const name = input.name ?? "";
  if (PURCHASE_NAME.test(name) && !LEADISH_NAME.test(name)) return "purchase";
  if (LEADISH_NAME.test(name) && !PURCHASE_NAME.test(name)) return "lead";

  const purchases = input.purchases ?? 0;
  const formLeads = input.formLeads ?? 0;
  const messagingStarts = input.messagingStarts ?? 0;
  if (purchases > 0 && formLeads <= 0 && messagingStarts <= 0) return "purchase";
  if ((formLeads > 0 || messagingStarts > 0) && purchases <= 0) return "lead";
  return "unknown";
}

export type PurchaseRow = {
  id: string;
  campaignId?: string;
  name?: string | null;
  objective?: string | null;
  optimizationGoal?: string | null;
  destination?: string | null;
  purchases?: number;
  formLeads?: number;
  messagingStarts?: number;
};

/** Satır belirsizse kampanya satırına bakar. Açık lead yapısı kampanyadan devralınmaz. */
export function readsAsPurchase(row: PurchaseRow, campaigns: readonly PurchaseRow[]): boolean {
  const signal = purchaseSignal(row);
  if (signal === "purchase") return true;
  if (signal === "lead") return false;
  if (!row.campaignId || row.campaignId === row.id) return false;
  const parent = campaigns.find((c) => c.id === row.campaignId);
  return parent ? purchaseSignal(parent) === "purchase" : false;
}

/**
 * Satış hedefindeki setin sonucu: satın alma ("ecommerce") mı, lead mi?
 * Marka tipi yalnızca kurgu bunu söylemiyorsa kullanılır.
 */
export function resultKindOf(i: {
  goal: AdGoal;
  destination: AdDestination;
  objective: string;
  optimizationGoal: string;
  name?: string;
  tenantKind: TenantKind;
  purchases: number;
  formLeads: number;
  messagingStarts: number;
}): TenantKind {
  if (i.goal !== "sales") return i.tenantKind;
  if (i.destination === "messaging" || i.destination === "form") return "lead";
  const { purchases, formLeads, messagingStarts } = i;
  const isLeadBrand = i.tenantKind === "lead";
  const signal = purchaseSignal({
    name: i.name,
    objective: i.objective,
    optimizationGoal: i.optimizationGoal,
    destination: i.destination,
    ...(isLeadBrand ? { purchases, formLeads, messagingStarts } : {}),
  });
  if (signal === "lead") return "lead";
  if (signal === "unknown") return i.tenantKind;
  // Satış hedefi piksel "lead" olayıyla da kurulabilir; olayın adı senkronlanmıyor.
  // Lead markada hiç satın alma yok ama lead varsa satır lead okunur.
  const valueOptimized = PURCHASE_OPTIMIZATIONS.has(i.optimizationGoal.toUpperCase());
  if (isLeadBrand && !valueOptimized && purchases <= 0 && formLeads + messagingStarts > 0) return "lead";
  return "ecommerce";
}

/** Setin sonuç sayısı: yalnızca açıldığı amacın sonucu; yan etkileşimler sayılmaz. */
export function countResults(
  st: { destination: AdDestination; resultKind: TenantKind; inferred: boolean },
  t: Pick<Totals, "purchases" | "formLeads" | "messagingStarts">,
): number {
  if (st.destination === "messaging") return t.messagingStarts;
  if (st.destination === "form") return t.formLeads;
  if (st.resultKind === "ecommerce") return t.purchases;
  if (st.destination === "website" && !st.inferred) return t.formLeads;
  return t.formLeads + t.messagingStarts;
}

/** Bu hedef grubunun hangi KPI'larla okunduğu (ekran açıklaması). */
export function goalKpiNote(goal: AdGoal, kind: TenantKind): string {
  if (goal === "sales")
    return kind === "ecommerce"
      ? "ROAS, CPA, dönüşüm oranı ve satın alma hunisiyle okunur; mesaj/form setleri kendi CPA’sıyla ayrılır."
      : "CPA (dönüşüm başına maliyet) ve dönüşüm oranıyla okunur; WhatsApp mesaj ile anlık form ayrı kıyaslanır.";
  if (goal === "traffic")
    return "Web sitesi trafik: ziyaret (LPV) maliyeti, tıklamanın sayfaya ulaşma oranı ve bağlantı CTR'ıyla okunur; Instagram KPI'larıyla karıştırılmaz.";
  if (goal === "profile")
    return "Instagram trafik: profil ziyareti maliyeti, bağlantı CTR'ı ve etkileşimle okunur; LPV / site hunisi beklenmez.";
  return "CPM, kanca / tutma ve etkileşim oranıyla okunur; tıklama ve satış beklenmez.";
}

/**
 * Satış satırının yönlendirmesine göre ana KPI adı.
 * Site e-ticaret → ROAS; mesaj → mesaj CPA; form → form CPA; aksi CPA.
 */
export function salesLeadLabel(
  kind: TenantKind,
  destination: AdDestination,
): string {
  if (destination === "messaging") return "Mesaj CPA";
  if (destination === "form") return "Form CPA";
  if (kind === "ecommerce" && (destination === "website" || destination === "unknown"))
    return "ROAS";
  return "CPA";
}

/** Kreatif medya tipi — görselde kanca (hook) yoktur. */
export type CreativeFormat = "video" | "image" | "unknown";

export const CREATIVE_FORMAT_LABEL: Record<CreativeFormat, string> = {
  video: "Video",
  image: "Görsel",
  unknown: "Kreatif",
};

/**
 * Meta object_type + video oynatma sinyalinden format.
 * Görsel reklamda hook/hold yorumlanmaz.
 */
export function resolveCreativeFormat(opts: {
  objectType?: string | null;
  videoPlay?: number;
  impressions?: number;
}): CreativeFormat {
  const ot = (opts.objectType ?? "").trim().toUpperCase();
  if (
    ot === "VIDEO" ||
    ot.includes("VIDEO") ||
    ot === "VIDEO_INLINE" ||
    ot === "ANIMATED_IMAGE_VIDEO"
  ) {
    return "video";
  }
  if (
    ot === "SHARE" ||
    ot === "PHOTO" ||
    ot === "STATUS" ||
    ot === "COVER_PHOTO" ||
    ot === "MULTI_SHARE" ||
    ot === "CAROUSEL" ||
    ot === "COLLECTION" ||
    ot === "EVENT"
  ) {
    return "image";
  }
  const plays = opts.videoPlay ?? 0;
  const imps = opts.impressions ?? 0;
  if (plays >= 100 && imps > 0 && plays / imps >= 0.05) return "video";
  if (imps >= 1000 && plays < 50) return "image";
  return "unknown";
}

/** Reklamın kullanıcıyı götürdüğü yer. */
export type AdDestination =
  | "website"
  | "profile"
  | "messaging"
  | "form"
  | "onsite"
  | "app"
  | "unknown";

export const DESTINATION_LABEL: Record<AdDestination, string> = {
  website: "Web sitesi",
  profile: "Instagram profili",
  messaging: "Mesajlaşma (WhatsApp / DM)",
  form: "Anlık form",
  onsite: "Gönderi / video",
  app: "Uygulama",
  unknown: "Bilinmiyor",
};

const META_TRAFFIC_OBJECTIVES = new Set(["OUTCOME_TRAFFIC", "LINK_CLICKS"]);
const META_SALES_OBJECTIVES = new Set([
  "OUTCOME_SALES",
  "OUTCOME_LEADS",
  "CONVERSIONS",
  "PRODUCT_CATALOG_SALES",
  "LEAD_GENERATION",
  "MESSAGES",
  "STORE_VISITS",
]);

const OBJECTIVE_LABEL: Record<string, string> = {
  OUTCOME_SALES: "Satış",
  OUTCOME_LEADS: "Potansiyel müşteri",
  OUTCOME_TRAFFIC: "Trafik",
  OUTCOME_ENGAGEMENT: "Etkileşim",
  OUTCOME_AWARENESS: "Bilinirlik",
  OUTCOME_APP_PROMOTION: "Uygulama",
  CONVERSIONS: "Dönüşüm",
  PRODUCT_CATALOG_SALES: "Katalog satışı",
  LEAD_GENERATION: "Potansiyel müşteri",
  LINK_CLICKS: "Trafik",
  MESSAGES: "Mesaj",
  POST_ENGAGEMENT: "Etkileşim",
  VIDEO_VIEWS: "Video görüntüleme",
  REACH: "Erişim",
  BRAND_AWARENESS: "Bilinirlik",
};

const OPTIMIZATION_LABEL: Record<string, string> = {
  LINK_CLICKS: "Bağlantı tıklaması",
  LANDING_PAGE_VIEWS: "Açılış sayfası görüntüleme",
  ENGAGED_PAGE_VIEWS: "Etkileşimli sayfa görüntüleme",
  OFFSITE_CONVERSIONS: "Dönüşüm",
  VALUE: "Dönüşüm değeri",
  LEAD_GENERATION: "Anlık form",
  QUALITY_LEAD: "Nitelikli potansiyel müşteri",
  CONVERSATIONS: "Mesajlaşma",
  PROFILE_VISIT: "Profil ziyareti",
  VISIT_INSTAGRAM_PROFILE: "Instagram profil ziyareti",
  PROFILE_AND_PAGE_ENGAGEMENT: "Profil ve sayfa etkileşimi",
  PAGE_LIKES: "Sayfa beğenisi",
  POST_ENGAGEMENT: "Gönderi etkileşimi",
  THRUPLAY: "ThruPlay",
  REACH: "Erişim",
  IMPRESSIONS: "Gösterim",
  AD_RECALL_LIFT: "Reklam hatırlanırlığı",
  APP_INSTALLS: "Uygulama yükleme",
  QUALITY_CALL: "Arama",
  MESSAGING_PURCHASE_CONVERSION: "Mesajdan satın alma",
  MESSAGING_APPOINTMENT_CONVERSION: "Mesajdan randevu",
};

const DESTINATION_TYPE_LABEL: Record<string, string> = {
  WEBSITE: "Web sitesi",
  SHOP_AUTOMATIC: "Web sitesi ve mağaza",
  INSTAGRAM_PROFILE: "Instagram profili",
  FACEBOOK_PAGE: "Facebook sayfası",
  FACEBOOK: "Facebook sayfası",
  INSTAGRAM_PROFILE_AND_FACEBOOK_PAGE: "Instagram profili ve Facebook sayfası",
  WHATSAPP: "WhatsApp",
  MESSENGER: "Messenger",
  INSTAGRAM_DIRECT: "Instagram DM",
  ON_AD: "Anlık form",
  ON_POST: "Gönderi",
  ON_VIDEO: "Video",
  ON_PAGE: "Sayfa",
  APP: "Uygulama",
  APPLINKS_AUTOMATIC: "Uygulama",
  WEBSITE_AND_LEAD_FORM: "Web sitesi ve anlık form",
  WEBSITE_AND_PHONE_CALL: "Web sitesi ve arama",
  PHONE_CALL: "Telefon araması",
  LEAD_FROM_MESSENGER: "Messenger",
  LEAD_FORM_MESSENGER: "Messenger",
  LEAD_FROM_IG_DIRECT: "Instagram DM",
};

const pretty = (raw: string): string =>
  raw.replace(/^OUTCOME_/, "").replace(/_/g, " ").toLocaleLowerCase("tr");

export const objectiveLabel = (raw: string): string =>
  !raw || raw === "unknown" ? "–" : (OBJECTIVE_LABEL[raw.toUpperCase()] ?? pretty(raw));
export const optimizationLabel = (raw: string): string =>
  !raw ? "–" : (OPTIMIZATION_LABEL[raw.toUpperCase()] ?? pretty(raw));
/** Meta tanımsız yönlendirmeyi "UNDEFINED" döndürür; boş sayılır. */
export const destinationTypeLabel = (raw: string): string => {
  const d = raw.trim().toUpperCase();
  if (!d || d === "UNDEFINED") return "–";
  if (d.startsWith("MESSAGING_")) {
    const apps = [
      d.includes("WHATSAPP") ? "WhatsApp" : "",
      d.includes("INSTAGRAM_DIRECT") ? "Instagram DM" : "",
      d.includes("MESSENGER") ? "Messenger" : "",
    ].filter(Boolean);
    return apps.join(" / ") || "Mesajlaşma";
  }
  return DESTINATION_TYPE_LABEL[d] ?? pretty(d);
};

const TRAFFIC_NAME = /trafik|traffic|t[ıi]klama|\bclicks?\b|ziyaret/i;
/** Instagram / profil trafiği — web sitesi trafiğinden ayrı okunur. */
const PROFILE_NAME =
  /instagram|\big\b|profil|profile|takip[çc]i|followers?/i;
const OTHER_NAME =
  /bilinirlik|awareness|eri[şs]im|\breach\b|etkile[şs]im|engagement|video\s*(g[öo]r[üu]nt[üu]lenme|views?)|be[ğg]eni/i;
const SALES_NAME =
  /sat[ıi][şs]|sales|d[öo]n[üu][şs][üu]m|conversion|purchase|katalog|catalog|\bdpa\b|\basc\b|advantage|\blead\b|\bform\b/i;

/** Hedef platformdan okunamadığında kampanya adından tahmin. Bulunamazsa null. */
export function goalFromName(name: string): AdGoal | null {
  if (SALES_NAME.test(name)) return "sales";
  // "IG trafik" / "profil ziyaret" → Instagram; düz "trafik" → web sitesi.
  if (PROFILE_NAME.test(name)) return "profile";
  if (TRAFFIC_NAME.test(name)) return "traffic";
  if (OTHER_NAME.test(name)) return "other";
  return null;
}

/**
 * Meta kampanya hedefi (objective) → analiz hedefi. Hedef bilinmiyorsa ada bakılır;
 * o da yoksa kampanya dönüşüm hedefli sayılır (önceki davranış).
 */
export function metaGoal(
  objective: string | null | undefined,
  name = "",
): AdGoal {
  const o = (objective ?? "").trim().toUpperCase();
  const fromName = goalFromName(name);
  // Trafik objektifi tek başına web varsaymaz: isimde IG/profil varsa Instagram trafik.
  if (META_TRAFFIC_OBJECTIVES.has(o)) {
    if (fromName === "profile") return "profile";
    return "traffic";
  }
  if (META_SALES_OBJECTIVES.has(o)) return "sales";
  if (fromName) return fromName;
  if (o && o !== "UNKNOWN") return "other";
  return "sales";
}

const CONVERSION_OPTIMIZATIONS = new Set([
  "OFFSITE_CONVERSIONS",
  "VALUE",
  "LEAD_GENERATION",
  "QUALITY_LEAD",
  "QUALITY_CALL",
  "CONVERSATIONS",
  "IN_APP_VALUE",
  "APP_INSTALLS",
  "APP_INSTALLS_AND_OFFSITE_CONVERSIONS",
  "MESSAGING_PURCHASE_CONVERSION",
  "MESSAGING_APPOINTMENT_CONVERSION",
  "MESSAGING_DEEP_CONVERSATION_AND_FOLLOW",
  "MEANINGFUL_CALL_ATTEMPT",
  "SUBSCRIBERS",
  "ADVERTISER_SILOED_VALUE",
  "DERIVED_EVENTS",
]);
const PROFILE_OPTIMIZATIONS = new Set([
  "PROFILE_VISIT",
  "VISIT_INSTAGRAM_PROFILE",
  "PROFILE_AND_PAGE_ENGAGEMENT",
  "PAGE_LIKES",
]);
const TRAFFIC_OPTIMIZATIONS = new Set(["LINK_CLICKS", "LANDING_PAGE_VIEWS", "ENGAGED_PAGE_VIEWS"]);
const AWARENESS_OPTIMIZATIONS = new Set([
  "REACH",
  "IMPRESSIONS",
  "AD_RECALL_LIFT",
  "THRUPLAY",
  "POST_ENGAGEMENT",
  "EVENT_RESPONSES",
  "ENGAGED_USERS",
  "REMINDERS_SET",
]);
/** Site / uygulama dışı olayla (piksel) ölçülür: tanımı gereği siteye gider. */
const OFFSITE_OPTIMIZATIONS = new Set(["OFFSITE_CONVERSIONS", "VALUE"]);
/** destination_type boşken anlık form — LEAD_GENERATION / QUALITY_LEAD. */
const FORM_OPTIMIZATIONS = new Set(["LEAD_GENERATION", "QUALITY_LEAD"]);
/** destination_type boşken mesajlaşma — CONVERSATIONS / MESSAGING_*. */
const MESSAGING_OPTIMIZATIONS = new Set([
  "CONVERSATIONS",
  "MESSAGING_PURCHASE_CONVERSION",
  "MESSAGING_APPOINTMENT_CONVERSION",
  "MESSAGING_DEEP_CONVERSATION_AND_FOLLOW",
]);
const MESSAGING_NAME =
  /whatsapp|\bwp\b|\bwa\b|mesaj|messenger|\bdm\b|konu[şs]ma|chat/i;
const FORM_NAME =
  /anl[ıi]k\s*form|\blead\s*form|\binstant\s*form|\bform\b/i;

/** Meta destination_type → yönlendirme sınıfı. Boş / tanımsızsa null. */
export function destinationFromType(destinationType: string | null | undefined): AdDestination | null {
  const d = (destinationType ?? "").trim().toUpperCase();
  if (!d || d === "UNDEFINED") return null;
  if (d.startsWith("WEBSITE") || d === "SHOP_AUTOMATIC") return "website";
  if (d.startsWith("LEAD_FROM_") || d === "LEAD_FORM_MESSENGER") return "messaging";
  if (d.includes("PROFILE") || d === "FACEBOOK" || d === "FACEBOOK_PAGE") return "profile";
  if (d.startsWith("MESSAGING") || d === "MESSENGER" || d === "WHATSAPP" || d === "INSTAGRAM_DIRECT")
    return "messaging";
  if (d === "ON_AD") return "form";
  if (d.startsWith("ON_") || d.endsWith("_LIVE")) return "onsite";
  if (d === "APP" || d === "APPLINKS_AUTOMATIC") return "app";
  return null;
}

/**
 * destination_type yokken optimizasyon / objektif / addan form ↔ mesaj ayrımı.
 * OUTCOME_LEADS tek başına belirsiz (form veya WP olabilir) — dokunulmaz.
 */
export function destinationFromOptimization(opts: {
  optimizationGoal?: string | null;
  objective?: string | null;
  name?: string | null;
}): AdDestination | null {
  const opt = (opts.optimizationGoal ?? "").trim().toUpperCase();
  const objective = (opts.objective ?? "").trim().toUpperCase();
  const name = opts.name ?? "";
  if (FORM_OPTIMIZATIONS.has(opt)) return "form";
  if (MESSAGING_OPTIMIZATIONS.has(opt) || opt.startsWith("MESSAGING")) return "messaging";
  if (objective === "MESSAGES") return "messaging";
  if (MESSAGING_NAME.test(name)) return "messaging";
  if (FORM_NAME.test(name)) return "form";
  return null;
}

/** Kreatif bağlantısından yönlendirme tahmini (yapı alanı yoksa). */
export function destinationFromUrl(url: string | null | undefined): AdDestination | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (host === "instagram.com" || host === "instagr.am") return "profile";
  if (host === "facebook.com" || host === "fb.com" || host === "fb.me" || host === "m.facebook.com")
    return "profile";
  if (host === "wa.me" || host.endsWith("whatsapp.com") || host === "m.me" || host === "t.me")
    return "messaging";
  return "website";
}

/** Reklam setinin (ve ona bağlı reklamların) yorumlanacağı yapı. */
export type AdStructure = {
  goal: AdGoal;
  destination: AdDestination;
  /** Ham Meta değerleri (ekranda etiketlenir). */
  objective: string;
  optimizationGoal: string;
  destinationType: string;
  /** Yapı alanları henüz senkronlanmadı: hedef/yönlendirme kreatif bağlantısı ve veriden tahmin edildi. */
  inferred: boolean;
};

/**
 * Reklam setinin yapısından analiz hedefini çıkarır. Öncelik: optimizasyon hedefi →
 * yönlendirme → kampanya hedefi → ad. Yapı alanları boşsa kreatif bağlantısı ve
 * veriye (LPV, dönüşüm) bakılır.
 */
export function resolveStructure(i: {
  objective?: string | null;
  optimizationGoal?: string | null;
  destinationType?: string | null;
  /** Setteki reklamların kreatif bağlantıları. */
  linkUrls?: Array<string | null | undefined>;
  name?: string;
  lpv?: number;
  conversions?: number;
}): AdStructure {
  const objective = (i.objective ?? "").trim().toUpperCase();
  const opt = (i.optimizationGoal ?? "").trim().toUpperCase();
  const destType = (i.destinationType ?? "").trim().toUpperCase();
  const inferred = !opt && !destinationFromType(destType);

  let destination = destinationFromType(destType);
  // Piksel dönüşümüne optimize set siteye gider; ada bakılmaz ("WhatsApp Satış" adı yanıltmasın).
  if (!destination && OFFSITE_OPTIMIZATIONS.has(opt)) {
    const linked = (i.linkUrls ?? []).map(destinationFromUrl);
    if (!linked.includes("messaging")) destination = "website";
  }
  // destination_type boşsa form/mesaj ayrımı opt → objektif → addan (URL’den önce).
  if (!destination) {
    destination = destinationFromOptimization({
      optimizationGoal: opt,
      objective,
      name: i.name,
    });
  }
  if (!destination && PROFILE_OPTIMIZATIONS.has(opt)) destination = "profile";
  if (!destination && PROFILE_NAME.test(i.name ?? "")) destination = "profile";
  if (!destination) {
    const votes = new Map<AdDestination, number>();
    for (const u of i.linkUrls ?? []) {
      const d = destinationFromUrl(u);
      if (d) votes.set(d, (votes.get(d) ?? 0) + 1);
    }
    const top = [...votes.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
    // LPV varsa web; aksi halde isim/objektif Instagram trafik diyorsa profil.
    if (top) destination = top;
    else if ((i.lpv ?? 0) > 0) destination = "website";
    else if (PROFILE_NAME.test(i.name ?? "") || goalFromName(i.name ?? "") === "profile")
      destination = "profile";
    else destination = "unknown";
  }

  let goal: AdGoal;
  // Yönlendirme kurguyu belirler: WP/form = satış KPI; profil = IG trafik; web LPV = site trafik.
  if (destination === "messaging" || destination === "form") goal = "sales";
  else if (destination === "profile" || PROFILE_OPTIMIZATIONS.has(opt)) goal = "profile";
  else if (CONVERSION_OPTIMIZATIONS.has(opt)) goal = "sales";
  else if (TRAFFIC_OPTIMIZATIONS.has(opt)) goal = "traffic";
  else if (AWARENESS_OPTIMIZATIONS.has(opt)) goal = "other";
  else {
    goal = metaGoal(objective, i.name);
    if (goal === "other" && (i.conversions ?? 0) > 0) goal = "sales";
  }
  // Trafik objektifi + web yönlendirme netse Instagram grubuna kaçmasın.
  if (goal === "profile" && destination === "website") goal = "traffic";
  // LINK_CLICKS + WhatsApp gibi sapmaları düzelt.
  if (destination === "messaging" || destination === "form") goal = "sales";
  return { goal, destination, objective, optimizationGoal: opt, destinationType: destType, inferred };
}

/** Bu yapıda açılış sayfası görüntüleme (LPV) ölçülür mü? */
export function tracksLpv(goal: AdGoal, destination: AdDestination, lpv: number): boolean {
  if (goal === "profile") return false;
  if (destination === "website") return true;
  return destination === "unknown" && lpv > 0;
}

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
  /** Anlık form lead (Meta lead / lead_grouped). */
  formLeads: number;
  /** WhatsApp / DM başlayan konuşma. */
  messagingStarts: number;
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
    formLeads: 0,
    messagingStarts: 0,
  };
}

const TOTAL_KEYS = [
  "spend",
  "impressions",
  "reach",
  "clicks",
  "conversions",
  "convValue",
  "videoPlay",
  "thruplay",
  "engagement",
  "linkClicks",
  "lpv",
  "addToCart",
  "checkout",
  "purchases",
  "formLeads",
  "messagingStarts",
] as const satisfies readonly (keyof Totals)[];

/** İki toplamı yerinde birleştirir (kampanya = setlerin toplamı). */
export function addTotals(dst: Totals, src: Totals): void {
  for (const key of TOTAL_KEYS) dst[key] += src[key];
}

/** Birden fazla satırın toplamı. */
export function sumTotals(rows: readonly Totals[]): Totals {
  const t = emptyTotals();
  for (const row of rows) addTotals(t, row);
  return t;
}

/**
 * Yapıya göre “dönüşüm” sayacı: mesaj → konuşma, form → lead, site → sync KPI.
 * Lead tenant sync’i formu saymaz; form setlerinde actions’tan formLeads kullanılır.
 */
export function primaryConversions(
  t: Totals,
  destination: AdDestination,
): number {
  if (destination === "messaging") {
    return t.messagingStarts > 0 ? t.messagingStarts : t.conversions;
  }
  if (destination === "form") {
    return t.formLeads > 0 ? t.formLeads : t.conversions;
  }
  return t.conversions;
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
  t.purchases += deriveMetaPurchase(a, {}).count;
  const leads = deriveMetaLeadParts(a);
  t.formLeads += leads.form;
  t.messagingStarts += leads.messaging;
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
  /** Harcama / açılış sayfası görüntüleme (ziyaret maliyeti). */
  cpLpv: number | null;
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
  /** Video oynatma / gösterim — yalnızca video kreatifte anlamlı. */
  hookRate: number | null;
  /** ThruPlay / video oynatma. */
  holdRate: number | null;
  /** Gönderi etkileşimi / gösterim. */
  engagementRate: number | null;
};

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function metricsOf(
  t: Totals,
  opts: { destination?: AdDestination; format?: CreativeFormat } = {},
): Metrics {
  // Bağlantı tıklaması verisi yoksa (eski satırlar) null — ctrEff tüm tıklama CTR'ına düşer.
  const linkCtr = t.linkClicks > 0 ? div(t.linkClicks * 100, t.impressions) : null;
  const ctr = div(t.clicks * 100, t.impressions);
  const dest = opts.destination ?? "unknown";
  const conv = primaryConversions(t, dest);
  const format = opts.format ?? "unknown";
  const videoMetrics = format !== "image";
  return {
    ctr,
    linkCtr,
    ctrEff: linkCtr ?? ctr,
    linkCpc: div(t.spend, t.linkClicks),
    cpLpv: div(t.spend, t.lpv),
    lpvRate: div(t.lpv * 100, t.linkClicks),
    atcRate: div(t.addToCart * 100, t.lpv),
    icRate: div(t.checkout * 100, t.addToCart),
    buyRate: div(t.purchases * 100, t.checkout),
    cvr: div(conv * 100, t.linkClicks > 0 ? t.linkClicks : t.clicks),
    cpc: div(t.spend, t.clicks),
    cpm: div(t.spend * 1000, t.impressions),
    frequency: div(t.impressions, t.reach),
    cpa: div(t.spend, conv),
    roas: t.convValue > 0 ? div(t.convValue, t.spend) : null,
    hookRate: videoMetrics ? div(t.videoPlay * 100, t.impressions) : null,
    holdRate: videoMetrics ? div(t.thruplay * 100, t.videoPlay) : null,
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
  /** Trafik: LPV / bağlantı tıklaması bu oranın altındaysa tıklamalar sayfaya ulaşmıyor (%). */
  lpvRateWeak: 70,
  /** Trafik: LPV oranı yorumu için gereken en az bağlantı tıklaması. */
  trafficMinLinkClicks: 50,
} as const;

export type TrafficBasis = "lpv" | "link" | "click";

export const TRAFFIC_BASIS_LABEL: Record<TrafficBasis, string> = {
  lpv: "Ziyaret (LPV) maliyeti",
  link: "Bağlantı tıklama maliyeti",
  click: "Tıklama maliyeti",
};

/** Ziyaret maliyetinin ekranda adı — web LPV vs Instagram profil ayrı. */
export function visitCostLabel(goal: AdGoal, basis: TrafficBasis): string {
  if (goal === "profile" && basis === "link") return "Instagram ziyaret maliyeti";
  if (goal === "traffic" && basis === "lpv") return "Web ziyaret (LPV) maliyeti";
  if (goal === "traffic" && basis === "link") return "Web bağlantı tıklama maliyeti";
  return TRAFFIC_BASIS_LABEL[basis];
}

/** Kıyas grubunun cümle içindeki adı. */
export function goalGroupName(goal: AdGoal): string {
  if (goal === "traffic") return "web sitesi trafik";
  if (goal === "profile") return "Instagram trafik";
  if (goal === "other") return "grup";
  return "marka";
}

/**
 * Ziyaret başına maliyet. LPV ölçülen yapıda (web sitesi) ve iki tarafta da LPV varsa
 * LPV maliyeti; yoksa bağlantı tıklama maliyeti, o da yoksa tüm tıklama maliyeti.
 * İki taraf her zaman aynı tabanla kıyaslanır. `lpv: false` → profil / mesaj yönlendirmesi.
 */
export function trafficCost(
  cur: Totals,
  ref: Totals,
  opts: { lpv?: boolean } = {},
): { cur: number | null; ref: number | null; basis: TrafficBasis } {
  if (opts.lpv !== false && cur.lpv > 0 && ref.lpv > 0)
    return { cur: cur.spend / cur.lpv, ref: ref.spend / ref.lpv, basis: "lpv" };
  if (cur.linkClicks > 0 && ref.linkClicks > 0)
    return { cur: cur.spend / cur.linkClicks, ref: ref.spend / ref.linkClicks, basis: "link" };
  return { cur: div(cur.spend, cur.clicks), ref: div(ref.spend, ref.clicks), basis: "click" };
}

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
 * Bir satırı (kampanya / reklam seti / reklam / kırılım) kendi hedef grubunun
 * ortalamasına göre değerlendirir. Satış: ROAS (e-ticaret) / CPA (lead).
 * Trafik: ziyaret maliyeti + sayfaya ulaşma oranı. Diğer: CPM.
 * `prev` verilirse CTR, sıklık ve ana KPI trendleri uyarı üretir.
 */
export function assess(opts: {
  cur: Totals;
  prev?: Totals | null;
  benchmark: Totals;
  kind: TenantKind;
  minSpend: number;
  /** Varsayılan "sales" (dönüşüm hedefli). */
  goal?: AdGoal;
  /** Yönlendirme — LPV kuralları yalnızca sayfa ölçülen yapıda uygulanır. */
  destination?: AdDestination;
  /** Kreatif formatı — görselde hook yok. */
  format?: CreativeFormat;
}): Assessment {
  const { cur, prev, benchmark, kind, minSpend } = opts;
  const goal = opts.goal ?? "sales";
  const destination = opts.destination ?? "unknown";
  const format = opts.format ?? "unknown";
  const metricOpts = { destination, format };
  const lpv = tracksLpv(goal, destination, cur.lpv);
  const reasons: string[] = [];
  if (cur.spend < minSpend) return { verdict: "insufficient", reasons };

  const m = metricsOf(cur, metricOpts);
  const b = metricsOf(benchmark, metricOpts);
  let verdict: Verdict = "watch";
  const warnings: string[] = [];
  const conv = primaryConversions(cur, destination);
  const salesLabel = salesLeadLabel(kind, destination);
  const useRoas =
    goal === "sales" &&
    kind === "ecommerce" &&
    (destination === "website" || destination === "unknown");

  /** Maliyet metriği: oran = ortalama / satır (yüksek = daha ucuz). */
  const judgeCost = (ratio: number | null, label: string, group: string) => {
    if (ratio == null) return;
    if (ratio >= THRESHOLDS.goodRatio) {
      verdict = "good";
      reasons.push(`${label} ${group} ortalamasının %${fmt((1 - 1 / ratio) * 100, 0)} altında`);
    } else if (ratio < THRESHOLDS.badRatio) {
      verdict = "bad";
      reasons.push(`${label} ${group} ortalamasının %${fmt((1 / ratio - 1) * 100, 0)} üstünde`);
    }
  };

  if (goal === "traffic" || goal === "profile") {
    const tc = trafficCost(cur, benchmark, { lpv });
    if (cur.clicks <= 0 && cur.spend >= minSpend * 2) {
      verdict = "bad";
      reasons.push("Harcama var, tıklama yok");
    } else {
      judgeCost(
        tc.cur != null && tc.ref != null && tc.cur > 0 ? tc.ref / tc.cur : null,
        visitCostLabel(goal, tc.basis),
        goalGroupName(goal),
      );
    }
    if (
      lpv &&
      cur.lpv > 0 &&
      cur.linkClicks >= THRESHOLDS.trafficMinLinkClicks &&
      m.lpvRate != null &&
      m.lpvRate < THRESHOLDS.lpvRateWeak
    ) {
      warnings.push(`Tıklamaların yalnızca %${fmt(m.lpvRate, 0)}'i sayfaya ulaşıyor`);
    }
  } else if (goal === "other") {
    judgeCost(m.cpm != null && b.cpm != null && m.cpm > 0 ? b.cpm / m.cpm : null, "CPM", "grup");
  } else if (conv <= 0 && cur.spend >= minSpend * 2) {
    verdict = "bad";
    reasons.push(
      destination === "messaging"
        ? "Harcama var, başlayan mesaj yok"
        : destination === "form"
          ? "Harcama var, form lead yok"
          : "Harcama var, dönüşüm yok",
    );
  } else {
    const ratio = useRoas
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
          useRoas
            ? `ROAS aynı yapı ortalamasının %${fmt((ratio - 1) * 100, 0)} üstünde`
            : `${salesLabel} aynı yapı ortalamasının %${fmt((1 - 1 / ratio) * 100, 0)} altında`,
        );
      } else if (ratio < THRESHOLDS.badRatio) {
        verdict = "bad";
        reasons.push(
          useRoas
            ? `ROAS aynı yapı ortalamasının %${fmt((1 - ratio) * 100, 0)} altında`
            : `${salesLabel} aynı yapı ortalamasının %${fmt((1 / ratio - 1) * 100, 0)} üstünde`,
        );
      }
    }
  }

  if (m.frequency != null && m.frequency >= THRESHOLDS.highFrequency) {
    warnings.push(`Sıklık yüksek (${fmt(m.frequency)})`);
  }
  if (prev && prev.impressions >= THRESHOLDS.trendMinImpressions) {
    const p = metricsOf(prev, metricOpts);
    const ctrCh = pctChange(m.ctrEff, p.ctrEff);
    if (ctrCh != null && ctrCh <= -THRESHOLDS.trendDropPct) {
      warnings.push(`CTR %${fmt(Math.abs(ctrCh), 0)} düştü`);
    }
    const freqCh = pctChange(m.frequency, p.frequency);
    if (freqCh != null && freqCh >= THRESHOLDS.trendDropPct) {
      warnings.push(`Sıklık %${fmt(freqCh, 0)} arttı`);
    }
    if (goal === "traffic" || goal === "profile") {
      const tc = trafficCost(cur, prev, { lpv });
      const ch = pctChange(tc.cur, tc.ref);
      if (ch != null && ch >= THRESHOLDS.trendDropPct) {
        warnings.push(`${visitCostLabel(goal, tc.basis)} %${fmt(ch, 0)} arttı`);
      }
    } else if (goal === "other") {
      const ch = pctChange(m.cpm, p.cpm);
      if (ch != null && ch >= THRESHOLDS.trendDropPct) {
        warnings.push(`CPM %${fmt(ch, 0)} arttı`);
      }
    } else if (useRoas) {
      const ch = pctChange(m.roas, p.roas);
      if (ch != null && ch <= -THRESHOLDS.trendDropPct) {
        warnings.push(`ROAS %${fmt(Math.abs(ch), 0)} düştü`);
      }
    } else {
      const ch = pctChange(m.cpa, p.cpa);
      if (ch != null && ch >= THRESHOLDS.trendDropPct) {
        warnings.push(`${salesLabel} %${fmt(ch, 0)} arttı`);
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

export type CreativePart = "ctr" | "hook" | "engagement";

export const CREATIVE_PART_LABEL: Record<CreativePart, string> = {
  ctr: "CTR",
  hook: "Kanca",
  engagement: "Etkileşim",
};

export type CreativeRead = {
  level: CreativeInterest;
  /** Mevcut oranların ortalaması (1 = grup ortalaması). */
  score: number | null;
  /** Her bileşenin grup ortalamasına oranı; veri yoksa null. */
  parts: Record<CreativePart, number | null>;
  /** Ortalamanın en altında kalan bileşen. */
  weakest: CreativePart | null;
};

/**
 * Kreatif ilgisi — format ve yönlendirmeye göre bileşenler:
 *  - video: CTR + kanca + (etkileşim)
 *  - görsel: CTR + etkileşim (kanca yok)
 *  - mesaj/form: CTR + etkileşim öncelikli
 * Kıyas: aynı yapı grubunun ortalaması.
 */
export function creativeInterest(opts: {
  cur: Totals;
  benchmark: Totals;
  format?: CreativeFormat;
  destination?: AdDestination;
}): CreativeRead {
  const { cur, benchmark } = opts;
  const format = opts.format ?? resolveCreativeFormat({
    videoPlay: cur.videoPlay,
    impressions: cur.impressions,
  });
  const destination = opts.destination ?? "unknown";
  const parts: Record<CreativePart, number | null> = { ctr: null, hook: null, engagement: null };
  if (cur.impressions < THRESHOLDS.creativeMinImpressions) {
    return { level: "insufficient", score: null, parts, weakest: null };
  }
  const m = metricsOf(cur, { destination, format });
  const b = metricsOf(benchmark, { destination, format });
  const useHook = format === "video" || (format === "unknown" && cur.videoPlay >= 100);
  const pairs: Array<[CreativePart, number | null, number | null]> = [
    ["ctr", m.ctrEff, b.ctrEff],
  ];
  if (useHook) pairs.push(["hook", m.hookRate, b.hookRate]);
  // Görsel, mesaj ve formda etkileşim CTR kadar ayırt edicidir; videoda ikincil.
  pairs.push(["engagement", m.engagementRate, b.engagementRate]);
  const ratios: number[] = [];
  let weakest: CreativePart | null = null;
  for (const [k, cv, bv] of pairs) {
    if (cv == null || bv == null || bv <= 0) continue;
    const r = cv / bv;
    parts[k] = r;
    ratios.push(r);
    if (weakest == null || r < (parts[weakest] ?? Infinity)) weakest = k;
  }
  if (ratios.length === 0) return { level: "insufficient", score: null, parts, weakest: null };
  const score = ratios.reduce((a, c) => a + c, 0) / ratios.length;
  return {
    score,
    parts,
    weakest,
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
