import { prisma } from "@/lib/db";
import { daysInRangeYmd, formatYmdTr, istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import { deriveMetaLeadParts, deriveMetaPurchase } from "@/lib/integrations/meta/metrics";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import {
  CREATIVE_PERIOD_EPOCH,
  isMeaningfulChangeSince,
  normalizeAdSetStructureIdentity,
  normalizeCreativeIdentity,
  summarizeAdSetChange,
  summarizeCreativeChange,
} from "@/lib/panel/meta-creative-period";
import { storedCreativeImages } from "@/lib/panel/creative-archive";
import { creativeMediaKey } from "@/lib/panel/top-creatives";
import {
  AD_GOALS,
  addRow,
  addTotals,
  assess,
  countResults,
  creativeInterest,
  emptyTotals,
  metricsOf,
  previousRange,
  sumTotals,
  resolveCreativeFormat,
  resolveStructure,
  resultKindOf,
  type AdDestination,
  type AdGoal,
  type AdStructure,
  type Assessment,
  type CreativeFormat,
  type CreativeRead,
  type Metrics,
  type RawRow,
  type TenantKind,
  type Totals,
} from "./core";
import { buildCreativeHistory, creativeHistoryStart, type CreativeVersion } from "./creative-history";
import {
  adsetSpendDistribution,
  campaignDecision,
  evaluateBreakdown,
  evaluateEntity,
  isRemarketingName,
  topActions,
  type CampaignDecision,
  type Finding,
  type Severity,
} from "./rules";

export type ControlBrandOption = { slug: string; name: string };

/** Son değişiklik + (varsa) metrik cutover penceresi. */
export type ControlChangeWindow = {
  /** Ekranda gösterilen tarih (YMD). */
  at: string;
  /** İnsan okur: “kreatif a→b · görsel değişti” veya “Meta güncelleme”. */
  summary: string;
  kind: "creative" | "structure" | "meta";
  /** Metrik split için cutover; yalnızca sync tespitinde dolu. */
  since: string | null;
  /** Seçilen aralıkta değişiklik öncesi (aynı reklam/set). */
  previous: { totals: Totals; metrics: Metrics; days: number } | null;
};

/** Reklam seti kırılımından en çok harcama alan kitle özeti. */
export type ControlTopAudience = {
  summary: string;
  age: string | null;
  gender: string | null;
  placement: string | null;
  /** Kart içi kitle — harcama payı ile üst segmentler. */
  segments: {
    age: Array<{ label: string; share: number }>;
    gender: Array<{ label: string; share: number }>;
    placement: Array<{ label: string; share: number }>;
    device: Array<{ label: string; share: number }>;
  };
};

export type ControlRow = {
  id: string;
  name: string;
  parent: string;
  /** Kampanya kimliği (set/reklam hiyerarşisi). */
  campaignId?: string;
  /** Reklam seti kimliği (reklam hiyerarşisi). */
  adsetId?: string;
  /**
   * Meta effective_status (ACTIVE / PAUSED / CAMPAIGN_PAUSED …).
   * Boş = henüz senkronlanmadı.
   */
  effectiveStatus: string;
  /** Analiz hedefi — KPI'lar ve kıyas grubu buna göre seçilir. */
  goal: AdGoal;
  /** Reklamın götürdüğü yer (web sitesi / profil / mesaj …). */
  destination: AdDestination;
  /** Sonuç türü (satın alma / lead): setin kurgusundan; marka tipinden değil. */
  resultKind: TenantKind;
  /** Video / görsel — hook yalnızca videoda. */
  format: CreativeFormat;
  /** Ham yapı: kampanya hedefi, set optimizasyonu, yönlendirme. */
  structure: {
    objective: string;
    optimizationGoal: string;
    destinationType: string;
    /** Yapı alanları henüz senkronlanmadı — hedef/yönlendirme tahmin. */
    inferred: boolean;
    /** Kampanyada farklı hedef/yönlendirmede setler var (baskın olan gösterilir). */
    mixed: boolean;
  };
  /** Kreatif okuması — format + aynı yapı ortalamasına göre. */
  creative: CreativeRead;
  totals: Totals;
  metrics: Metrics;
  prevMetrics: Metrics | null;
  assessment: Assessment;
  /** Kural kitabı teşhisleri (EĞER → TEŞHİS → AKSİYON). */
  findings: Finding[];
  learning: boolean;
  /** Anlamlı değişiklik varsa metrikler `since` tarihinden itibaren. */
  changeWindow: ControlChangeWindow | null;
  /** En çok gösterildiği / harcandığı kitle (set kırılımı). */
  topAudience: ControlTopAudience | null;
};

/** Hedef grubu özeti (satış / trafik / diğer) — her grup kendi KPI'larıyla okunur. */
export type ControlGoalSummary = {
  goal: AdGoal;
  cur: Totals;
  prev: Totals;
  metrics: Metrics;
  prevMetrics: Metrics;
  campaigns: number;
  /** Marka harcamasındaki pay (%). */
  spendShare: number;
};

export type DayTotals = {
  spend: number;
  conversions: number;
  convValue: number;
  clicks: number;
  linkClicks: number;
  lpv: number;
  /** `conversions` içinde lead kurgulu setlerin payı; kalanı satın alma. */
  leads: number;
};

/** Günlük seri — hedef grubuna göre ayrılmış. */
export type ControlDay = { date: string; goals: Record<AdGoal, DayTotals> };

export type ControlCampaign = ControlRow & {
  decision: CampaignDecision;
  decisionReason: string;
};

export type ControlAction = {
  level: "campaign" | "adset" | "ad";
  /** Varlık id — karta kaydırma / Meta link. */
  entityId: string;
  goal: AdGoal;
  name: string;
  parent: string;
  severity: Severity;
  spend: number;
  title: string;
  action: string;
  /** Teşhis kodu — UI eşik/trend görseli için. */
  code: string;
};

export type ControlCreative = ControlRow & {
  thumbnailUrl: string | null;
  /** Yayınlanan gönderi. */
  permalinkUrl: string | null;
  /** Kreatif sürümleri, yeniden eskiye; değişiklik kaydı yoksa boş. */
  creativeHistory: CreativeVersion[];
};

export type ControlBreakdownRow = {
  key: string;
  label: string;
  totals: Totals;
  metrics: Metrics;
  spendShare: number;
  assessment: Assessment;
  findings: Finding[];
};

export const BREAKDOWN_KINDS = [
  "age",
  "gender",
  "region",
  "hour",
  "placement",
  "device",
] as const;
export type BreakdownKind = (typeof BREAKDOWN_KINDS)[number];

/** Reklam seti düzeyinde tutulan kırılımlar (bölge ve saat yalnızca hesap geneli). */
export const ADSET_BREAKDOWN_KINDS = ["age", "gender", "placement", "device"] as const;
export type AdsetBreakdownKind = (typeof ADSET_BREAKDOWN_KINDS)[number];

/** Bir reklam setinin kırılımları — setin kendi hedefiyle (satış / trafik / profil) okunur. */
export type ControlAdsetBreakdown = {
  adsetId: string;
  name: string;
  campaign: string;
  goal: AdGoal;
  destination: AdDestination;
  spend: number;
  breakdowns: Record<AdsetBreakdownKind, ControlBreakdownRow[]>;
};

export type ControlSnapshot = {
  brands: ControlBrandOption[];
  brand: {
    slug: string;
    name: string;
    currency: string;
    kind: TenantKind;
    minSpend: number;
    /** Hedef CPA (ayar) — yoksa marka ortalaması esas alınır. */
    targetCpa: number | null;
    /** Meta act_… kimliği (Ads Manager linki). */
    metaAccountId: string | null;
    /** Son Meta sync zamanı (ISO) — UI caption. */
    lastSyncedAt: string | null;
  } | null;
  /** excludeToday=1 iken bitiş dünle sınırlandı. Varsayılan: bugün dahil. */
  endClamped: boolean;
  startDate: string;
  endDate: string;
  prevStart: string;
  prevEnd: string;
  summary: { cur: Totals; prev: Totals; metrics: Metrics; prevMetrics: Metrics } | null;
  /** Harcaması olan hedef grupları (harcamaya göre sıralı). */
  goals: ControlGoalSummary[];
  /** Satış hedefi, setlerin sonuç türüne göre ayrılmış. */
  sales: Record<TenantKind, { cur: Totals; prev: Totals }>;
  /** Dönemin her günü (boş günler sıfır) ve aynı uzunlukta önceki dönem. */
  daily: ControlDay[];
  prevDaily: ControlDay[];
  campaigns: ControlCampaign[];
  adsets: ControlRow[];
  ads: ControlCreative[];
  breakdowns: Record<BreakdownKind, ControlBreakdownRow[]>;
  /** Kırılım verisi olan reklam setleri (harcamaya göre) — reklam seti filtresi. */
  adsetBreakdowns: ControlAdsetBreakdown[];
  /** En fazla 5 öncelikli aksiyon (önem, sonra harcama). */
  actions: ControlAction[];
};

const GENDER_LABEL: Record<string, string> = {
  male: "Erkek",
  female: "Kadın",
  unknown: "Bilinmiyor",
};
const PLACEMENT_LABEL: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  messenger: "Messenger",
  whatsapp: "WhatsApp",
  threads: "Threads",
  audience_network: "Audience Network",
  unknown: "Bilinmiyor",
};
const DEVICE_LABEL: Record<string, string> = {
  iphone: "iPhone",
  android_smartphone: "Android telefon",
  ipad: "iPad",
  android_tablet: "Android tablet",
  desktop: "Masaüstü",
  other: "Diğer",
  unknown: "Bilinmiyor",
};

function labelFor(kind: BreakdownKind, key: string): string {
  const k = key.toLowerCase();
  if (k === "unknown") return "Bilinmiyor";
  if (kind === "gender") return GENDER_LABEL[k] ?? key;
  if (kind === "placement") return PLACEMENT_LABEL[k] ?? key;
  if (kind === "device") return DEVICE_LABEL[k] ?? key;
  if (kind === "hour") return `${key}:00`;
  return key;
}

const num = (v: unknown): number => (v == null ? 0 : Number(v));

function actionsOf(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = num(x);
  return out;
}

type InsightRowLike = {
  date: Date;
  spend: unknown;
  impressions: number;
  reach: number;
  clicks: number;
  conversions: unknown;
  convValue: unknown;
  actions?: unknown;
  actionValues?: unknown;
};

/** Yapı + sonuç türü. */
type UnitStructure = AdStructure & { resultKind: TenantKind };

/**
 * Satırın dönüşümü setin amacına göre: senkron, marka tipine göre tek sayaç yazar
 * (lead markada mesaj + form), satış setinde yanlış olur.
 */
function toRawFor(r: InsightRowLike, st: UnitStructure): RawRow {
  const raw = toRaw(r);
  const actions = raw.actions ?? {};
  if (st.goal !== "sales" || Object.keys(actions).length === 0) return raw;
  const buy = deriveMetaPurchase(actions, actionsOf(r.actionValues));
  const leads = deriveMetaLeadParts(actions);
  return {
    ...raw,
    conversions: countResults(st, {
      purchases: buy.count,
      formLeads: leads.form,
      messagingStarts: leads.messaging,
    }),
    convValue: st.resultKind === "ecommerce" && buy.value > 0 ? buy.value : raw.convValue,
  };
}

function toRaw(r: InsightRowLike): RawRow {
  return {
    spend: num(r.spend),
    impressions: r.impressions,
    reach: r.reach,
    clicks: r.clicks,
    conversions: num(r.conversions),
    convValue: num(r.convValue),
    actions: actionsOf(r.actions),
  };
}

const pickResults = ({ purchases, formLeads, messagingStarts }: Totals) => ({ purchases, formLeads, messagingStarts });

type Group = {
  id: string;
  name: string;
  parent: string;
  campaignId?: string;
  adsetId?: string;
  structure: UnitStructure;
  /** Kampanyada birden çok yapı (hedef/yönlendirme) harcıyor. */
  mixed: boolean;
  cur: Totals;
  prev: Totals;
  /** Harcamalı ilk gün (YYYY-MM-DD) — öğrenme aşaması tahmini için. */
  firstSpendYmd: string | null;
  /** Sync cutover (epoch değilse anlamlı). */
  changeSince: string | null;
  changeKind: "creative" | "structure" | "meta" | null;
  changeSummary: string | null;
  /** Meta Graph updated_time (YMD, İstanbul). */
  metaUpdatedYmd: string | null;
  /** Seçilen aralıkta cutover sonrası / öncesi. */
  afterChange: Totals;
  beforeChange: Totals;
};

function group(
  map: Map<string, Group>,
  id: string,
  name: string,
  parent: string,
  structure: UnitStructure,
  ids?: { campaignId?: string; adsetId?: string },
): Group {
  let g = map.get(id);
  if (!g) {
    g = {
      id,
      name: name || id,
      parent,
      campaignId: ids?.campaignId,
      adsetId: ids?.adsetId,
      structure,
      mixed: false,
      cur: emptyTotals(),
      prev: emptyTotals(),
      firstSpendYmd: null,
      changeSince: null,
      changeKind: null,
      changeSummary: null,
      metaUpdatedYmd: null,
      afterChange: emptyTotals(),
      beforeChange: emptyTotals(),
    };
    map.set(id, g);
  } else if (name && g.name === g.id) {
    g.name = name;
  }
  return g;
}

type PeriodSnap = {
  since: string;
  summary: string;
  kind: "creative" | "structure";
};

function ymdFromDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function metaYmd(d: Date | null | undefined): string | null {
  if (!d) return null;
  return istanbulYmd(d);
}

function topKeyBySpend(m: Map<string, Totals>): { key: string; spend: number; total: number } | null {
  let best: { key: string; spend: number } | null = null;
  let total = 0;
  for (const [key, t] of m) {
    total += t.spend;
    if (!best || t.spend > best.spend) best = { key, spend: t.spend };
  }
  if (!best || best.spend <= 0 || total <= 0) return null;
  return { key: best.key, spend: best.spend, total };
}

const emptyDay = (): DayTotals => ({
  spend: 0,
  conversions: 0,
  convValue: 0,
  clicks: 0,
  linkClicks: 0,
  lpv: 0,
  leads: 0,
});

const bySalesKind = () => ({
  ecommerce: { cur: emptyTotals(), prev: emptyTotals() },
  lead: { cur: emptyTotals(), prev: emptyTotals() },
});

const byGoal = <T,>(make: () => T): Record<AdGoal, T> =>
  Object.fromEntries(AD_GOALS.map((g) => [g, make()])) as Record<AdGoal, T>;

/** Başlangıç ve bitiş dahil her gün için sıfırlanmış seri. */
function emptySeries(startYmd: string, endYmd: string): ControlDay[] {
  const out: ControlDay[] = [];
  const end = ymdToUtcDate(endYmd).getTime();
  for (let t = ymdToUtcDate(startYmd).getTime(); t <= end; t += 86_400_000) {
    out.push({ date: new Date(t).toISOString().slice(0, 10), goals: byGoal(emptyDay) });
  }
  return out;
}

export async function listControlBrands(): Promise<
  Array<ControlBrandOption & { id: string }>
> {
  const tenants = await prisma.tenant.findMany({
    where: { visible: true },
    select: {
      id: true,
      slug: true,
      name: true,
      metaAccountId: true,
      disabledIntegrations: true,
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return tenants
    .filter((t) => t.metaAccountId && !isIntegrationDisabled(t, "meta"))
    .map((t) => ({ id: t.id, slug: t.slug, name: t.name }));
}

/** Meta kontrol analizi (salt okunur). Marka seçilmediyse ilk marka. */
export async function loadControlSnapshot(opts: {
  brandSlug?: string | null;
  startDate: string;
  endDate: string;
  /** Müşteri paneliyle aynı: bugün dahil. excludeToday=1 eski “bugün hariç” penceresini açar. */
  excludeToday?: boolean;
  /** false ise önceki dönem metrikleri ve deltalar boş döner. */
  compare?: boolean;
}): Promise<ControlSnapshot> {
  const showCompare = opts.compare !== false;
  const yesterday = previousRange(istanbulYmd(), istanbulYmd()).end;
  const endClamped = Boolean(opts.excludeToday) && opts.endDate > yesterday;
  const endDate = endClamped ? yesterday : opts.endDate;
  const startDate = opts.startDate > endDate ? endDate : opts.startDate;

  const prevRange = previousRange(startDate, endDate);
  const emptyBreakdowns = Object.fromEntries(
    BREAKDOWN_KINDS.map((k) => [k, [] as ControlBreakdownRow[]]),
  ) as Record<BreakdownKind, ControlBreakdownRow[]>;

  const brandList = await listControlBrands();
  const base = {
    brands: brandList.map(({ slug, name }) => ({ slug, name })),
    endClamped,
    startDate,
    endDate,
    prevStart: prevRange.start,
    prevEnd: prevRange.end,
    goals: [] as ControlGoalSummary[],
    sales: bySalesKind(),
    daily: [] as ControlDay[],
    prevDaily: [] as ControlDay[],
    campaigns: [],
    adsets: [],
    ads: [],
    breakdowns: emptyBreakdowns,
    adsetBreakdowns: [] as ControlAdsetBreakdown[],
    actions: [],
  };
  const picked =
    brandList.find((b) => b.slug === opts.brandSlug) ?? brandList[0] ?? null;
  if (!picked) return { ...base, brand: null, summary: null };

  const tenant = await prisma.tenant.findUnique({
    where: { id: picked.id },
    select: {
      id: true,
      slug: true,
      name: true,
      type: true,
      currency: true,
      metaCurrency: true,
      metaAccountId: true,
      thresholds: { select: { minSpendForAlert: true, cplTarget: true } },
    },
  });
  if (!tenant) return { ...base, brand: null, summary: null };

  const kind: TenantKind = tenant.type === "lead" ? "lead" : "ecommerce";
  const minSpend = Math.max(num(tenant.thresholds?.minSpendForAlert) || 100, 1);
  const targetCpa = num(tenant.thresholds?.cplTarget) > 0 ? num(tenant.thresholds?.cplTarget) : null;
  const lastSyncJob = await prisma.syncJob.findFirst({
    where: {
      tenantId: tenant.id,
      provider: "meta",
      lastSuccessAt: { not: null },
    },
    orderBy: { lastSuccessAt: "desc" },
    select: { lastSuccessAt: true },
  });
  const lastSyncedAt = lastSyncJob?.lastSuccessAt?.toISOString() ?? null;
  const curFrom = ymdToUtcDate(startDate);
  const curTo = ymdToUtcDate(endDate);
  const prevFrom = ymdToUtcDate(prevRange.start);
  const inCur = (d: Date) => d >= curFrom && d <= curTo;
  const where = { tenantId: tenant.id, date: { gte: prevFrom, lte: curTo } };
  const learningCutoff = new Date(curTo.getTime() - 6 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const [adRows, adsetRows, objectiveRows, bdRows, adsetBdRows] = await Promise.all([
    prisma.metaAdInsight.findMany({ where }),
    prisma.metaAdsetInsight.findMany({ where }),
    // Kampanya hedefi (objective) kampanya-günlük tablosunda tutulur; en güncel kayıt esas.
    prisma.metaInsight.findMany({
      where,
      select: { campaignId: true, objective: true },
      distinct: ["campaignId", "objective"],
      orderBy: { date: "desc" },
    }),
    prisma.metaBreakdownInsight.findMany({
      where: {
        tenantId: tenant.id,
        date: { gte: curFrom, lte: curTo },
        breakdown: { in: [...BREAKDOWN_KINDS] },
      },
    }),
    prisma.metaAdsetBreakdownInsight.findMany({
      where: {
        tenantId: tenant.id,
        date: { gte: curFrom, lte: curTo },
        breakdown: { in: [...ADSET_BREAKDOWN_KINDS] },
      },
    }),
  ]);

  const objectiveByCampaign = new Map<string, string>();
  for (const r of objectiveRows) {
    if (r.campaignId && !objectiveByCampaign.has(r.campaignId)) {
      objectiveByCampaign.set(r.campaignId, r.objective);
    }
  }

  // Yapı: reklam seti (optimizasyon hedefi + yönlendirme) ve kreatif bağlantıları.
  const adIds = [...new Set(adRows.map((r) => r.adId))];
  const adsetIds = [
    ...new Set([...adsetRows, ...adRows].map((r) => r.adsetId).filter(Boolean)),
  ];
  const campaignIds = [
    ...new Set(
      [
        ...adRows.map((r) => r.campaignId),
        ...adsetRows.map((r) => r.campaignId),
        ...objectiveByCampaign.keys(),
      ].filter(Boolean),
    ),
  ];
  // META_AD_QUERY: ALL — duraklatılmış reklamlar da analizde görünür (görsel ve yönlendirme için).
  const [adMeta, adsetMeta, campaignMeta, adPeriods, adsetPeriods] =
    await Promise.all([
    prisma.metaAd.findMany({
      where: { tenantId: tenant.id, adId: { in: adIds } },
      select: {
        adId: true,
        thumbnailUrl: true,
        imageUrl: true,
        permalinkUrl: true,
        adsetId: true,
        linkUrl: true,
        status: true,
        effectiveStatus: true,
        updatedTime: true,
        syncedAt: true,
        objectType: true,
        creativeId: true,
        imageHash: true,
        effectiveObjectStoryId: true,
      },
    }),
    prisma.metaAdSet.findMany({
      where: { tenantId: tenant.id, adsetId: { in: adsetIds } },
      select: {
        adsetId: true,
        optimizationGoal: true,
        destinationType: true,
        status: true,
        effectiveStatus: true,
        updatedTime: true,
        syncedAt: true,
        dailyBudgetMinor: true,
        lifetimeBudgetMinor: true,
      },
    }),
    campaignIds.length
      ? prisma.metaCampaign.findMany({
          where: { tenantId: tenant.id, campaignId: { in: campaignIds } },
          select: {
            campaignId: true,
            status: true,
            effectiveStatus: true,
          },
        })
      : Promise.resolve([]),
    adIds.length
      ? prisma.metaAdCreativePeriod.findMany({
          where: { tenantId: tenant.id, adId: { in: adIds } },
          orderBy: { validFrom: "desc" },
          select: {
            adId: true,
            validFrom: true,
            validTo: true,
            changeSummary: true,
            creativeId: true,
            imageHash: true,
            effectiveObjectStoryId: true,
          },
        })
      : Promise.resolve([]),
    adsetIds.length
      ? prisma.metaAdSetPeriod.findMany({
          where: { tenantId: tenant.id, adsetId: { in: adsetIds } },
          orderBy: { validFrom: "desc" },
          select: {
            adsetId: true,
            validFrom: true,
            validTo: true,
            changeSummary: true,
            optimizationGoal: true,
            destinationType: true,
            dailyBudgetMinor: true,
            lifetimeBudgetMinor: true,
          },
        })
      : Promise.resolve([]),
  ]);
  const metaById = new Map(adMeta.map((a) => [a.adId, a]));
  // Bu markanın MetaAd kataloğunda olmayan insight satırı başka hesaptan kalmış olabilir.
  const scopedAdRows = adRows.filter((r) => metaById.has(r.adId));
  const adsetMetaById = new Map(adsetMeta.map((a) => [a.adsetId, a]));
  const campaignMetaById = new Map(campaignMeta.map((c) => [c.campaignId, c]));

  function resolveEffectiveStatus(effectiveStatus?: string | null): string {
    return (effectiveStatus || "").trim();
  }

  /** En son anlamlı dönem (önceki dönem varsa = gerçek değişiklik). */
  const latestAdChange = new Map<string, PeriodSnap>();
  {
    const byAd = new Map<string, typeof adPeriods>();
    for (const p of adPeriods) {
      const list = byAd.get(p.adId) ?? [];
      list.push(p);
      byAd.set(p.adId, list);
    }
    for (const [adId, list] of byAd) {
      const [cur, prev] = list;
      if (!cur) continue;
      const since = ymdFromDate(cur.validFrom);
      if (!isMeaningfulChangeSince(since) || !prev) continue;
      const summary =
        cur.changeSummary ||
        summarizeCreativeChange(
          normalizeCreativeIdentity(prev),
          normalizeCreativeIdentity(cur),
        );
      latestAdChange.set(adId, { since, summary, kind: "creative" });
    }
  }
  const latestAdsetChange = new Map<string, PeriodSnap>();
  {
    const bySet = new Map<string, typeof adsetPeriods>();
    for (const p of adsetPeriods) {
      const list = bySet.get(p.adsetId) ?? [];
      list.push(p);
      bySet.set(p.adsetId, list);
    }
    for (const [adsetId, list] of bySet) {
      const [cur, prev] = list;
      if (!cur) continue;
      const since = ymdFromDate(cur.validFrom);
      if (!isMeaningfulChangeSince(since) || !prev) continue;
      const summary =
        cur.changeSummary ||
        summarizeAdSetChange(
          normalizeAdSetStructureIdentity(prev),
          normalizeAdSetStructureIdentity(cur),
        );
      latestAdsetChange.set(adsetId, { since, summary, kind: "structure" });
    }
  }
  // Cutover için açık dönem validFrom (seed dahil) — metrik split.
  const adChangeSince = new Map(
    [...latestAdChange.entries()].map(([id, p]) => [id, p.since] as const),
  );
  const adsetChangeSince = new Map(
    [...latestAdsetChange.entries()].map(([id, p]) => [id, p.since] as const),
  );

  // Set bazında ön toplama: yapı alanı boşsa hedef/yönlendirme veriden çıkarılır.
  const unitKey = (adsetId: string, campaignId: string, campaignName: string) =>
    adsetId || `campaign:${campaignId || campaignName}`;
  const pre = new Map<
    string,
    { campaignId: string; name: string; totals: Totals; links: string[] }
  >();
  for (const r of scopedAdRows) {
    const key = unitKey(r.adsetId, r.campaignId, r.campaignName);
    let x = pre.get(key);
    if (!x) {
      x = { campaignId: r.campaignId, name: r.campaignName, totals: emptyTotals(), links: [] };
      pre.set(key, x);
    }
    addRow(x.totals, toRaw(r));
    const link = metaById.get(r.adId)?.linkUrl;
    if (link) x.links.push(link);
  }
  const structures = new Map<string, UnitStructure>();
  const structureOf = (adsetId: string, campaignId: string, campaignName: string): UnitStructure => {
    const key = unitKey(adsetId, campaignId, campaignName);
    let st = structures.get(key);
    if (!st) {
      const x = pre.get(key);
      const sm = adsetMetaById.get(adsetId);
      const seen = x?.totals ?? emptyTotals();
      const base = resolveStructure({
        objective: objectiveByCampaign.get(campaignId),
        optimizationGoal: sm?.optimizationGoal,
        destinationType: sm?.destinationType,
        linkUrls: x?.links,
        name: campaignName,
        lpv: seen.lpv,
        conversions: seen.conversions,
      });
      st = { ...base, resultKind: resultKindOf({ ...base, ...pickResults(seen), name: campaignName, tenantKind: kind }) };
      structures.set(key, st);
    }
    return st;
  };

  const summaryCur = emptyTotals();
  const summaryPrev = emptyTotals();
  // Kıyas tabanı hedef grubudur: trafik / profil kampanyası satış ortalamasıyla yargılanmaz.
  const goalCur = byGoal(emptyTotals);
  const goalPrev = byGoal(emptyTotals);
  const sales = bySalesKind();
  /** Satış içinde site / mesaj / form ve satın alma / lead ayrı kıyaslanır. */
  const structureCur = new Map<string, Totals>();
  const structureKey = (st: Pick<UnitStructure, "goal" | "destination" | "resultKind">) =>
    `${st.goal}|${st.destination}|${st.resultKind}`;
  const daily = emptySeries(startDate, endDate);
  const prevDaily = emptySeries(prevRange.start, prevRange.end);
  const dayIndex = new Map<string, DayTotals[]>();
  for (const d of [...daily, ...prevDaily]) {
    dayIndex.set(d.date, AD_GOALS.map((g) => d.goals[g]));
  }
  const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
  const touch = (
    g: Group,
    r: InsightRowLike,
    raw: RawRow,
    change?: {
      since: string | null;
      kind: "creative" | "structure" | "meta";
      summary?: string | null;
      metaUpdatedYmd?: string | null;
    },
  ) => {
    const y = ymdOf(r.date);
    addRow(inCur(r.date) ? g.cur : g.prev, raw);
    if (change) {
      if (change.since) {
        g.changeSince = change.since;
        g.changeKind = change.kind;
        if (change.summary) g.changeSummary = change.summary;
        if (inCur(r.date) && isMeaningfulChangeSince(change.since)) {
          if (y >= change.since) addRow(g.afterChange, raw);
          else addRow(g.beforeChange, raw);
        }
      }
      if (change.metaUpdatedYmd) {
        if (!g.metaUpdatedYmd || change.metaUpdatedYmd > g.metaUpdatedYmd) {
          g.metaUpdatedYmd = change.metaUpdatedYmd;
        }
      }
    }
    if (raw.spend > 0) {
      if (g.firstSpendYmd == null || y < g.firstSpendYmd) g.firstSpendYmd = y;
    }
  };

  const entityUpdatedYmd = (
    updated: Date | null | undefined,
    synced: Date | null | undefined,
  ): string | null => metaYmd(updated) ?? metaYmd(synced);

  const adsetMap = new Map<string, Group>();
  for (const r of adsetRows) {
    const st = structureOf(r.adsetId, r.campaignId, r.campaignName);
    const setSnap = latestAdsetChange.get(r.adsetId);
    const sm = adsetMetaById.get(r.adsetId);
    touch(
      group(adsetMap, r.adsetId, r.adsetName, r.campaignName, st, {
        campaignId: r.campaignId || undefined,
        adsetId: r.adsetId || undefined,
      }),
      r,
      toRawFor(r, st),
      {
        since: setSnap?.since ?? adsetChangeSince.get(r.adsetId) ?? null,
        kind: setSnap?.kind ?? "structure",
        summary: setSnap?.summary ?? null,
        metaUpdatedYmd: entityUpdatedYmd(sm?.updatedTime, sm?.syncedAt),
      },
    );
  }
  const campaignMap = new Map<string, Group>();
  const adMap = new Map<string, Group>();
  /** Kampanya → yapı anahtarı → harcama (baskın yapıyı seçmek için). */
  const campaignMix = new Map<string, Map<string, { st: UnitStructure; spend: number }>>();
  for (const r of scopedAdRows) {
    const st = structureOf(r.adsetId, r.campaignId, r.campaignName);
    const raw = toRawFor(r, st);
    const cur = inCur(r.date);
    addRow(cur ? summaryCur : summaryPrev, raw);
    addRow(cur ? goalCur[st.goal] : goalPrev[st.goal], raw);
    if (st.goal === "sales") {
      const one = emptyTotals();
      addRow(one, raw);
      // Form setinde açılan sohbet ya da mesaj setindeki form, lead sayısına eklenmez.
      if (st.destination === "messaging") one.formLeads = 0;
      else if (st.destination === "form" || (st.destination === "website" && !st.inferred)) one.messagingStarts = 0;
      addTotals(sales[st.resultKind][cur ? "cur" : "prev"], one);
    }
    if (cur) {
      const sk = structureKey(st);
      const peer = structureCur.get(sk) ?? emptyTotals();
      addRow(peer, raw);
      structureCur.set(sk, peer);
    }
    const day = dayIndex.get(ymdOf(r.date))?.[AD_GOALS.indexOf(st.goal)];
    if (day) {
      const a = raw.actions ?? {};
      day.spend += raw.spend;
      day.conversions += raw.conversions;
      if (st.goal === "sales" && st.resultKind === "lead") day.leads += raw.conversions;
      day.convValue += raw.convValue;
      day.clicks += raw.clicks;
      day.linkClicks += a.link_click ?? 0;
      day.lpv += a.landing_page_view ?? 0;
    }
    // Reklam: kreatif cutover öncelikli; yoksa bağlı set yapısı.
    const adSnap = latestAdChange.get(r.adId);
    const setSnap = latestAdsetChange.get(r.adsetId);
    const useAd = Boolean(adSnap);
    const snap = useAd ? adSnap : setSnap;
    const am = metaById.get(r.adId);
    const sm = adsetMetaById.get(r.adsetId);
    const adUpdated = entityUpdatedYmd(am?.updatedTime, am?.syncedAt);
    const setUpdated = entityUpdatedYmd(sm?.updatedTime, sm?.syncedAt);
    touch(
      group(adMap, r.adId, r.adName, r.adsetName || r.campaignName, st, {
        campaignId: r.campaignId || undefined,
        adsetId: r.adsetId || undefined,
      }),
      r,
      raw,
      {
        since: snap?.since ?? null,
        kind: snap?.kind ?? "creative",
        summary: snap?.summary ?? null,
        metaUpdatedYmd: adUpdated ?? setUpdated,
      },
    );
    const campaignId = r.campaignId || r.campaignName;
    // Kampanya başlığı seçilen dönemin tamamıdır. Çocuk reklamın cutover'ı
    // kampanya penceresini tek reklama indirmez; değişiklik reklam satırında kalır.
    touch(
      group(campaignMap, campaignId, r.campaignName, "", st, {
        campaignId: r.campaignId || undefined,
      }),
      r,
      raw,
    );
    if (cur) {
      const mix = campaignMix.get(campaignId) ?? new Map();
      const k = structureKey(st);
      const e = mix.get(k) ?? { st, spend: 0 };
      e.spend += raw.spend;
      mix.set(k, e);
      campaignMix.set(campaignId, mix);
    }
  }
  // Kampanya = harcamaya göre baskın set yapısı; karma ise işaretlenir (set bazında okunur).
  for (const [id, g] of campaignMap) {
    const mix = [...(campaignMix.get(id)?.values() ?? [])].filter((e) => e.spend > 0);
    if (mix.length === 0) continue;
    mix.sort((x, y) => y.spend - x.spend);
    g.structure = mix[0].st;
    g.mixed = mix.length > 1;
  }

  // Set insight'ı reklam insight'ından büyükse kampanya satırı setlerin toplamıdır.
  // Tersi (reklam toplamı daha büyük) gizlenmez; küçük olanın üzerine yazılmaz.
  const adsetsByCampaign = new Map<string, Group[]>();
  for (const set of adsetMap.values()) {
    const key = set.campaignId || set.parent;
    const list = adsetsByCampaign.get(key) ?? [];
    list.push(set);
    adsetsByCampaign.set(key, list);
  }
  for (const [id, camp] of campaignMap) {
    const children = adsetsByCampaign.get(id) ?? [];
    if (children.length === 0) continue;
    const setCur = sumTotals(children.map((c) => c.cur));
    const setPrev = sumTotals(children.map((c) => c.prev));
    if (setCur.spend + 0.5 >= camp.cur.spend) camp.cur = setCur;
    if (setPrev.spend + 0.5 >= camp.prev.spend) camp.prev = setPrev;
  }
  // Karma kampanyada satın alma ile mesaj toplanmaz: baskın yapının sonucu sayılır.
  for (const g of campaignMap.values()) {
    if (!g.mixed || g.structure.goal !== "sales") continue;
    g.cur = { ...g.cur, conversions: countResults(g.structure, g.cur) };
    g.prev = { ...g.prev, conversions: countResults(g.structure, g.prev) };
  }

  /** Aynı kurgu (hedef + yönlendirme + sonuç) kıyas tabanı — WP, IG ve web karışmaz. */
  const benchmarkOf = (st: UnitStructure): Totals => {
    const peer = structureCur.get(structureKey(st));
    return peer && peer.spend > 0 && peer.impressions >= 200 ? peer : goalCur[st.goal];
  };
  /** Marka hedef CPA'sı markanın kendi sonuç türü içindir. */
  const targetFor = (resultKind: TenantKind) => (resultKind === kind ? targetCpa : null);

  const isLearning = (g: Group) =>
    g.prev.spend <= 0 && g.firstSpendYmd != null && g.firstSpendYmd >= learningCutoff;

  const rowOf = (g: Group, level: "campaign" | "adset" | "ad", remarketing: boolean): ControlRow => {
    const learning = isLearning(g);
    const { goal, destination, resultKind } = g.structure;
    const benchmark = benchmarkOf(g.structure);
    const changed =
      isMeaningfulChangeSince(g.changeSince) &&
      g.afterChange.spend > 0 &&
      g.changeSince != null &&
      g.changeSince <= endDate;
    // Başlık her zaman seçilen aralığın tamamı. Değişiklik penceresi ayrıca yazılır.
    const primary = g.cur;
    const changePrev =
      changed && g.beforeChange.impressions > 0 ? g.beforeChange : null;
    const calendarPrev = showCompare && g.prev.impressions > 0 ? g.prev : null;
    const trendPrev = calendarPrev;
    const format = resolveCreativeFormat({
      objectType: level === "ad" ? metaById.get(g.id)?.objectType : null,
      videoPlay: primary.videoPlay,
      impressions: primary.impressions,
    });
    const metricOpts = { destination, format };
    let changeWindow: ControlChangeWindow | null = null;
    if (isMeaningfulChangeSince(g.changeSince) && g.changeSince && g.changeKind && g.changeKind !== "meta") {
      let prevDays = 0;
      if (changePrev && g.changeSince > startDate) {
        const beforeEnd = (() => {
          const d = ymdToUtcDate(g.changeSince);
          d.setUTCDate(d.getUTCDate() - 1);
          return d.toISOString().slice(0, 10);
        })();
        if (beforeEnd >= startDate) prevDays = daysInRangeYmd(startDate, beforeEnd);
      }
      changeWindow = {
        at: g.changeSince,
        since: g.changeSince,
        kind: g.changeKind,
        summary:
          g.changeSummary ||
          (g.changeKind === "creative" ? "Kreatif değişti" : "Reklam seti yapısı değişti"),
        previous: changePrev
          ? {
              totals: changePrev,
              metrics: metricsOf(changePrev, metricOpts),
              days: prevDays,
            }
          : calendarPrev
            ? {
                totals: calendarPrev,
                metrics: metricsOf(calendarPrev, metricOpts),
                days: daysInRangeYmd(prevRange.start, prevRange.end),
              }
            : null,
      };
    } else if (g.metaUpdatedYmd) {
      changeWindow = {
        at: g.metaUpdatedYmd,
        since: null,
        kind: "meta",
        summary: `Son güncelleme ${formatYmdTr(g.metaUpdatedYmd)}`,
        previous: calendarPrev
          ? {
              totals: calendarPrev,
              metrics: metricsOf(calendarPrev, metricOpts),
              days: daysInRangeYmd(prevRange.start, prevRange.end),
            }
          : null,
      };
    }
    const statusMeta =
      level === "ad"
        ? metaById.get(g.id)
        : level === "adset"
          ? adsetMetaById.get(g.id)
          : campaignMetaById.get(g.id);
    return {
      id: g.id,
      name: g.name,
      parent: g.parent,
      campaignId: g.campaignId,
      adsetId: g.adsetId,
      effectiveStatus: resolveEffectiveStatus(statusMeta?.effectiveStatus),
      goal,
      destination,
      resultKind,
      format,
      structure: {
        objective: g.structure.objective,
        optimizationGoal: g.structure.optimizationGoal,
        destinationType: g.structure.destinationType,
        inferred: g.structure.inferred,
        mixed: g.mixed,
      },
      creative: creativeInterest({
        cur: primary,
        benchmark,
        format,
        destination,
      }),
      totals: primary,
      metrics: metricsOf(primary, metricOpts),
      prevMetrics: trendPrev ? metricsOf(trendPrev, metricOpts) : null,
      assessment: assess({
        cur: primary,
        prev: trendPrev,
        benchmark,
        kind: resultKind,
        minSpend,
        goal,
        destination,
        format,
      }),
      findings:
        primary.spend >= minSpend
          ? evaluateEntity({
              cur: primary,
              prev: trendPrev,
              benchmark,
              kind: resultKind,
              goal,
              destination,
              format,
              objective: g.structure.objective,
              targetCpa: targetFor(resultKind),
              remarketing,
              learning,
              level,
            })
          : [],
      learning,
      changeWindow,
      topAudience: null,
    };
  };
  const bySpend = (a: { totals: Totals }, b: { totals: Totals }) =>
    b.totals.spend - a.totals.spend;

  const campaigns: ControlCampaign[] = [...campaignMap.values()]
    .filter((g) => g.cur.spend > 0)
    .map((g) => {
      const row = rowOf(g, "campaign", isRemarketingName(g.name));
      const d = campaignDecision({
        cur: g.cur,
        prev: showCompare && g.prev.impressions > 0 ? g.prev : null,
        benchmark: benchmarkOf(g.structure),
        kind: row.resultKind,
        targetCpa: targetFor(row.resultKind),
        learning: row.learning,
        goal: row.goal,
        destination: row.destination,
      });
      return { ...row, decision: d.decision, decisionReason: d.reason };
    })
    .sort(bySpend);

  const adsets = [...adsetMap.values()]
    .filter((g) => g.cur.spend > 0 || g.afterChange.spend > 0)
    .map((g) => rowOf(g, "adset", isRemarketingName(g.name, g.parent)))
    .sort(bySpend);

  // Kreatif sürümleri: son değişiklik seçili dönemden önce olabilir, bu yüzden ayrı okunur.
  const versionStarts = new Map<string, string[]>();
  for (const p of adPeriods) {
    const list = versionStarts.get(p.adId) ?? [];
    list.push(ymdFromDate(p.validFrom));
    versionStarts.set(p.adId, list);
  }
  const changedAdIds = [...versionStarts].filter(([, starts]) => starts.length > 1).map(([id]) => id);
  const historyRows = changedAdIds.length
    ? await prisma.metaAdInsight.findMany({
        where: {
          tenantId: tenant.id,
          adId: { in: changedAdIds },
          date: { gte: ymdToUtcDate(creativeHistoryStart(endDate)), lte: curTo },
        },
      })
    : [];
  const historyByAd = new Map<string, Array<{ date: string; raw: RawRow }>>();
  for (const r of historyRows) {
    const list = historyByAd.get(r.adId) ?? [];
    list.push({ date: ymdOf(r.date), raw: toRawFor(r, structureOf(r.adsetId, r.campaignId, r.campaignName)) });
    historyByAd.set(r.adId, list);
  }

  const mediaKeyByAd = new Map(
    adMeta.map((m) => [m.adId, creativeMediaKey(normalizeCreativeIdentity(m))]),
  );
  // Meta bağlantısı reklam kapanınca ölür; saklı kopya varsa o gösterilir.
  const storedImages = await storedCreativeImages(tenant.id, [...mediaKeyByAd.values()]);

  const ads: ControlCreative[] = [...adMap.values()]
    .filter((g) => g.cur.spend > 0 || g.afterChange.spend > 0)
    .map((g) => {
      const meta = metaById.get(g.id);
      const row = rowOf(g, "ad", isRemarketingName(g.name, g.parent));
      return {
        ...row,
        creativeHistory: buildCreativeHistory({
          starts: versionStarts.get(g.id) ?? [],
          rows: historyByAd.get(g.id) ?? [],
          endDate,
          destination: row.destination,
          format: row.format,
        }),
        thumbnailUrl:
          storedImages.get(mediaKeyByAd.get(g.id) ?? "") ||
          (meta ? meta.thumbnailUrl || meta.imageUrl : null),
        permalinkUrl: meta?.permalinkUrl ?? null,
      };
    })
    .sort(bySpend);

  // Set içi harcama dağılımı (kural kitabı s.9): reklamlar reklam seti adına göre gruplanır.
  const adsByAdsetName = new Map<string, Array<{ id: string; name: string; totals: Totals }>>();
  for (const a of ads) {
    const list = adsByAdsetName.get(a.parent) ?? [];
    list.push({ id: a.id, name: a.name, totals: a.totals });
    adsByAdsetName.set(a.parent, list);
  }
  for (const row of adsets) {
    const list = adsByAdsetName.get(row.name);
    if (!list) continue;
    row.findings.push(
      ...adsetSpendDistribution({
        ads: list,
        targetCpa: targetFor(row.resultKind),
        benchmark: benchmarkOf(adsetMap.get(row.id)!.structure),
        goal: row.goal,
      }),
    );
  }

  const daysOfData = Math.round((curTo.getTime() - curFrom.getTime()) / 86_400_000) + 1;
  /** Bir kırılımın satırları: segment toplamı kıyas tabanıdır; `goal` setin hedefi. */
  const breakdownRows = (
    kindKey: BreakdownKind,
    m: Map<string, Totals>,
    goal?: AdGoal,
    destination?: AdDestination,
  ): ControlBreakdownRow[] => {
    const total = [...m.values()].reduce((sum, t) => sum + t.spend, 0);
    const bench = emptyTotals();
    for (const t of m.values()) {
      for (const f of Object.keys(bench) as Array<keyof Totals>) bench[f] += t[f];
    }
    const segFindings = evaluateBreakdown({
      breakdown: kindKey,
      tenantKind: kind,
      daysOfData,
      goal,
      rows: [...m.entries()].map(([key, t]) => ({ key, label: labelFor(kindKey, key), totals: t })),
    });
    let rows = [...m.entries()].map(([key, t]) => ({
      key,
      label: labelFor(kindKey, key),
      totals: t,
      metrics: metricsOf(t),
      spendShare: total > 0 ? (t.spend / total) * 100 : 0,
      assessment: assess({ cur: t, benchmark: bench, kind, minSpend: minSpend / 4, goal, destination }),
      findings: segFindings.get(key) ?? [],
    }));
    if (kindKey === "hour" || kindKey === "age") {
      rows.sort((x, y) => x.key.localeCompare(y.key, "en", { numeric: true }));
    } else {
      rows.sort(bySpend);
    }
    if (kindKey === "region") rows = rows.slice(0, 20);
    return rows;
  };

  const breakdowns = emptyBreakdowns;
  for (const kindKey of BREAKDOWN_KINDS) {
    const m = new Map<string, Totals>();
    for (const r of bdRows) {
      if (r.breakdown !== kindKey) continue;
      const t = m.get(r.key) ?? emptyTotals();
      addRow(t, toRaw(r));
      m.set(r.key, t);
    }
    breakdowns[kindKey] = breakdownRows(kindKey, m);
  }

  // Reklam seti düzeyi: set → kırılım → anahtar.
  const perAdset = new Map<string, Map<AdsetBreakdownKind, Map<string, Totals>>>();
  for (const r of adsetBdRows) {
    const kindKey = r.breakdown as AdsetBreakdownKind;
    if (!ADSET_BREAKDOWN_KINDS.includes(kindKey)) continue;
    const kinds = perAdset.get(r.adsetId) ?? new Map<AdsetBreakdownKind, Map<string, Totals>>();
    const m = kinds.get(kindKey) ?? new Map<string, Totals>();
    const t = m.get(r.key) ?? emptyTotals();
    addRow(t, {
      ...toRaw(r),
      actions: { link_click: r.linkClicks, landing_page_view: r.lpv },
    });
    m.set(r.key, t);
    kinds.set(kindKey, m);
    perAdset.set(r.adsetId, kinds);
  }
  const topSegments = (
    kindKey: AdsetBreakdownKind,
    m: Map<string, Totals>,
    limit = 4,
  ): Array<{ label: string; share: number }> => {
    const total = [...m.values()].reduce((s, t) => s + t.spend, 0);
    if (total <= 0) return [];
    return [...m.entries()]
      .map(([key, t]) => ({
        label: labelFor(kindKey, key),
        share: (t.spend / total) * 100,
        spend: t.spend,
      }))
      .sort((a, b) => b.spend - a.spend)
      .slice(0, limit)
      .map(({ label, share }) => ({ label, share }));
  };

  const audienceOf = (adsetId: string): ControlTopAudience | null => {
    const kinds = perAdset.get(adsetId);
    if (!kinds) return null;
    const ageMap = kinds.get("age") ?? new Map();
    const genderMap = kinds.get("gender") ?? new Map();
    const placeMap = kinds.get("placement") ?? new Map();
    const deviceMap = kinds.get("device") ?? new Map();
    const ageHit = topKeyBySpend(ageMap);
    const genderHit = topKeyBySpend(genderMap);
    const placeHit = topKeyBySpend(placeMap);
    const age = ageHit ? labelFor("age", ageHit.key) : null;
    const gender = genderHit ? labelFor("gender", genderHit.key) : null;
    const placement = placeHit ? labelFor("placement", placeHit.key) : null;
    const segments = {
      age: topSegments("age", ageMap),
      gender: topSegments("gender", genderMap),
      placement: topSegments("placement", placeMap),
      device: topSegments("device", deviceMap),
    };
    const parts = [age, gender, placement].filter(Boolean) as string[];
    const hasSeg =
      segments.age.length +
        segments.gender.length +
        segments.placement.length +
        segments.device.length >
      0;
    if (parts.length === 0 && !hasSeg) return null;
    return {
      summary: parts.join(" · ") || "Set kitlesi",
      age,
      gender,
      placement,
      segments,
    };
  };

  const adsetBreakdowns: ControlAdsetBreakdown[] = adsets
    .filter((a) => perAdset.has(a.id))
    .map((a) => {
      const kinds = perAdset.get(a.id);
      return {
        adsetId: a.id,
        name: a.name,
        campaign: a.parent,
        goal: a.goal,
        destination: a.destination,
        spend: a.totals.spend,
        breakdowns: Object.fromEntries(
          ADSET_BREAKDOWN_KINDS.map((k) => [
            k,
            breakdownRows(k, kinds?.get(k) ?? new Map<string, Totals>(), a.goal, a.destination),
          ]),
        ) as Record<AdsetBreakdownKind, ControlBreakdownRow[]>,
      };
    });

  for (const row of adsets) {
    row.topAudience = audienceOf(row.id);
  }
  for (const row of ads) {
    const adsetId = metaById.get(row.id)?.adsetId;
    row.topAudience = adsetId ? audienceOf(adsetId) : null;
  }

  const actionCandidates: ControlAction[] = [
    ...campaigns.map((r) => ({ level: "campaign" as const, r })),
    ...adsets.map((r) => ({ level: "adset" as const, r })),
    ...ads.map((r) => ({ level: "ad" as const, r })),
  ].flatMap(({ level, r }) =>
    r.findings
      .filter((f) => f.severity === "critical" || f.severity === "warning")
      .map((f) => ({
        level,
        entityId: r.id,
        goal: r.goal,
        name: r.name,
        parent: r.parent,
        severity: f.severity,
        spend: r.totals.spend,
        title: f.title,
        action: f.action,
        code: f.code,
      })),
  );
  // Aynı varlık için tek aksiyon (en önemli teşhis). Aynı teşhis kampanya, set ve reklamda
  // tekrar ediyorsa en yüksek harcamalı satır kalır: ilk 5 farklı konuya ayrılır.
  const seen = new Set<string>();
  const seenTitle = new Set<string>();
  const actions = topActions(
    [...actionCandidates].sort(
      (a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1),
    ),
    200,
  )
    .filter((a) => {
      const k = `${a.level}:${a.name}`;
      if (seen.has(k) || seenTitle.has(a.title)) return false;
      seen.add(k);
      seenTitle.add(a.title);
      return true;
    })
    .slice(0, 5);

  return {
    ...base,
    brand: {
      slug: tenant.slug,
      name: tenant.name,
      currency: (tenant.metaCurrency || tenant.currency || "TRY").toUpperCase(),
      kind,
      minSpend,
      targetCpa,
      metaAccountId: tenant.metaAccountId ?? null,
      lastSyncedAt,
    },
    summary: {
      cur: summaryCur,
      prev: summaryPrev,
      metrics: metricsOf(summaryCur),
      prevMetrics: metricsOf(summaryPrev),
    },
    goals: AD_GOALS.filter((g) => goalCur[g].spend > 0)
      .map((g) => ({
        goal: g,
        cur: goalCur[g],
        prev: goalPrev[g],
        metrics: metricsOf(goalCur[g]),
        prevMetrics: metricsOf(goalPrev[g]),
        campaigns: campaigns.filter((c) => c.goal === g).length,
        spendShare: summaryCur.spend > 0 ? (goalCur[g].spend / summaryCur.spend) * 100 : 0,
      }))
      .sort((a, b) => b.cur.spend - a.cur.spend),
    sales,
    daily,
    prevDaily: showCompare ? prevDaily : [],
    campaigns,
    adsets,
    ads,
    breakdowns,
    adsetBreakdowns,
    actions,
  };
}
