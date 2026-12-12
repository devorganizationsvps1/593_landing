import type {
  AlertSeverity,
  ConversionKind,
  SyncStatus,
  TenantType,
} from "@prisma/client";

export type HealthStatus = AlertSeverity;

export type MockTenant = {
  id: string;
  slug: string;
  name: string;
  website: string | null;
  metaAccountId: string;
  type: TenantType;
  timezone: string;
  currency: string;
  visible: boolean;
  coverUrl: string | null;
  /** Markada kapatılan platformlar (IntegrationKey) — canlı API çağrısı yapılmaz. */
  disabledIntegrations?: string[];
  mapping: {
    adsCustomerId: string | null;
    ga4PropertyId: string | null;
    gtmContainerId: string | null;
    gscSiteUrl: string | null;
    merchantId: string | null;
    /** Google Ads hesap saat dilimi (sync'te customer.time_zone) */
    adsTimezone?: string | null;
  };
};

export type MockCampaignMetric = {
  campaign: string;
  campaignId?: string;
  spend: number;
  impr: number;
  clicks: number;
  conv: number;
  convValue: number;
  /** Google: ikincil dönüşümler dahil (all_conversions) — teşhis */
  allConv?: number;
  reach?: number;
  frequency?: number;
  objective?: string;
  /** Meta lead: anlık form gönderimi (actions). */
  formLeads?: number;
  /** Meta lead: başlayan mesajlaşma / WhatsApp (actions). */
  messages?: number;
  /** Meta/Google fiili durum — ACTIVE değilse marka listelerinde gizlenir. */
  effectiveStatus?: string;
};

export type MockPeriodMetrics = {
  from: string;
  to: string;
  account: MockCampaignMetric;
  campaigns: MockCampaignMetric[];
};

export type MockConversion = {
  name: string;
  source: string;
  primary: boolean;
  count: number;
  kind: ConversionKind;
  dupeFlag: boolean;
};

export type MockAlert = {
  id: string;
  type: string;
  severity: AlertSeverity;
  message: string;
  assignee: string | null;
  resolved: boolean;
  updatedAt: string;
};

export type MockSyncJob = {
  provider: "google" | "meta";
  service: string;
  objective?: string;
  status: SyncStatus;
  lastSuccessAt: string | null;
  lastErrorAt?: string | null;
  error: string | null;
};

export type MockGa4Overview = {
  totalUsers: number;
  sessions: number;
  averageSessionDuration: number;
  bounceRate: number;
  screenPageViewsPerSession: number;
  sessionConversionRate: number;
  purchaseRevenue?: number | null;
  transactions?: number | null;
};

export type MockGa4Row = {
  dimension: string;
  sessions: number;
  users: number;
  conversions: number;
};

export type MockGtmTag = {
  name: string;
  type: string;
  paused: boolean;
  expected: boolean;
  measurementIdOk: boolean;
};

export type MockGtmSnapshot = {
  publicId: string;
  liveVersion: string;
  unpublishedChanges: boolean;
  tags: MockGtmTag[];
  triggers: number;
  variables: number;
  siteVerified:
    | "not_tested"
    | "pass"
    | "fail"
    | "partial"
    | "unknown"
    | "error";
  siteVerifySummary?: string | null;
  siteVerifyCheckedAt?: string | null;
  siteVerifyScenarios?: Array<{
    id: string;
    label: string;
    ok: boolean;
    notes: string[];
    signals?: Record<string, boolean>;
  }>;
};

export type MockThresholds = {
  budgetPaceWarnPct: number;
  convDropoutDays: number;
  minSpendForAlert: number;
  /** Ay içi CPL / CPA hedefi — aşılınca uyarı. */
  cplTarget?: number | null;
};

/** Saatlik kontrolden gelen reklam hesabı / ödeme durumu. */
export type MockAccountHealth = {
  status: "ok" | "warn" | "critical" | "unknown";
  label: string;
  detail: string | null;
  /** Yayındaki kampanya sayısı (bilinmiyorsa null). */
  activeCampaigns: number | null;
  checkedAt: string;
};

export type MockMetaAdPerformance = {
  adId: string;
  adName: string;
  campaignId?: string;
  campaignName: string;
  adsetId?: string;
  adsetName: string;
  effectiveStatus: string;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  permalinkUrl: string | null;
  linkUrl: string | null;
  spend: number;
  impr: number;
  clicks: number;
  reach: number;
  conv: number;
  convValue: number;
  /** Anlık form lead (yoksa 0). */
  formLeads?: number;
  /** Başlayan mesaj / WhatsApp (yoksa 0). */
  messages?: number;
};

export type MockMetaAdsetPerformance = {
  adsetId: string;
  adsetName: string;
  campaignId?: string;
  campaignName: string;
  spend: number;
  impr: number;
  clicks: number;
  reach: number;
  conv: number;
  convValue: number;
  formLeads?: number;
  messages?: number;
};

export type MockMetaBreakdownRow = {
  breakdown: "placement" | "device" | "age" | "region" | "country";
  key: string;
  spend: number;
  impr: number;
  clicks: number;
  reach: number;
  conv: number;
  convValue: number;
};

export type MockMetaDailyPoint = {
  date: string;
  spend: number;
  clicks: number;
  conv: number;
  convValue: number;
  /** Sparkline / trend için (Google + Meta günlük). */
  impr?: number;
  reach?: number;
};

/** GA4 günlük genel bakış satırı (sparkline / önceki dönem karşılaştırması). */
export type MockGa4DailyPoint = {
  date: string;
  users: number;
  sessions: number;
  keyEvents: number;
  conversionRate: number;
  bounceRate: number;
  avgDuration: number;
  pagesPerSession: number;
  revenue: number | null;
  transactions: number | null;
};

/** Combined Google + Meta spend per calendar day (budget page). */
export type MockDailySpendPoint = {
  date: string;
  google: number;
  meta: number;
  total: number;
  /** Günlük dönüşüm (panel kuralıyla sayılan) */
  googleConv?: number;
  metaConv?: number;
};

export type MockMetaFunnel = {
  viewContent: number;
  addToCart: number;
  checkout: number;
  purchase: number;
  purchaseValue: number;
};

export type MockMetaVideo = {
  plays: number;
  thruplay: number;
  p25: number;
  p50: number;
  p75: number;
  p100: number;
};

export type MockTenantBundle = {
  tenant: MockTenant;
  thresholds: MockThresholds;
  health: HealthStatus;
  periodSpend: number;
  periodConv: number;
  lastCheckAt: string | null;
  /** Google Ads period */
  current: MockPeriodMetrics;
  previous: MockPeriodMetrics;
  /** Meta paid insights */
  metaCurrent: MockPeriodMetrics;
  metaPrevious: MockPeriodMetrics;
  /** Meta ads + creatives with period performance */
  metaAds: MockMetaAdPerformance[];
  /** Ad set rollup from MetaAdsetInsight (preferred over ad rollup) */
  metaAdsets: MockMetaAdsetPerformance[];
  metaBreakdowns: MockMetaBreakdownRow[];
  metaDaily: MockMetaDailyPoint[];
  /** Günlük Google + Meta harcama (bütçe sayfası) */
  dailySpend: MockDailySpendPoint[];
  metaFunnel: MockMetaFunnel;
  metaVideo: MockMetaVideo;
  conversions: MockConversion[];
  alerts: MockAlert[];
  syncJobs: MockSyncJob[];
  ga4: MockGa4Overview;
  ga4Channels: MockGa4Row[];
  ga4Landings: MockGa4Row[];
  gtm: MockGtmSnapshot;
  /** Google Ads günlük toplam (sparkline). */
  googleDaily?: MockMetaDailyPoint[];
  /** Önceki dönem günlük kanal toplamları (trend karşılaştırması). */
  prevDaily?: { google: MockMetaDailyPoint[]; meta: MockMetaDailyPoint[] };
  /** GA4 günlük genel bakış (DB) + önceki dönem toplamı. */
  ga4Daily?: MockGa4DailyPoint[];
  ga4PrevDaily?: MockGa4DailyPoint[];
  ga4Previous?: MockGa4Overview | null;
  /** Reklam hesabı / ödeme durumu (DB'den; mock'ta yok). */
  accounts?: { google: MockAccountHealth | null; meta: MockAccountHealth | null };
  /** Kanal bazında harcaması olan son gün (YMD) — "harcama durdu" sebebi. */
  lastSpend?: { google: string | null; meta: string | null };
};

export const EMPTY_META_FUNNEL: MockMetaFunnel = {
  viewContent: 0,
  addToCart: 0,
  checkout: 0,
  purchase: 0,
  purchaseValue: 0,
};

export const EMPTY_META_VIDEO: MockMetaVideo = {
  plays: 0,
  thruplay: 0,
  p25: 0,
  p50: 0,
  p75: 0,
  p100: 0,
};

const TODAY = "2026-09-04";

function period(
  from: string,
  to: string,
  account: MockCampaignMetric,
  campaigns: MockCampaignMetric[],
): MockPeriodMetrics {
  return { from, to, account, campaigns };
}

function camp(
  name: string,
  spend: number,
  impr: number,
  clicks: number,
  conv: number,
  convValue: number,
  extra?: Partial<MockCampaignMetric>,
): MockCampaignMetric {
  return { campaign: name, spend, impr, clicks, conv, convValue, ...extra };
}

export function derivedMetrics(m: MockCampaignMetric) {
  const ctr = m.impr > 0 ? (m.clicks / m.impr) * 100 : 0;
  const cpc = m.clicks > 0 ? m.spend / m.clicks : 0;
  const cpa = m.conv > 0 ? m.spend / m.conv : 0;
  const roas = m.spend > 0 ? m.convValue / m.spend : 0;
  return { ctr, cpc, cpa, roas };
}

export function deltaPct(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

export function estimateMonthEndSpend(
  spendToDate: number,
  dayOfMonth: number,
  daysInMonth: number,
): number {
  if (dayOfMonth <= 0) return 0;
  return (spendToDate / dayOfMonth) * daysInMonth;
}

export function mockToday(): Date {
  return new Date(`${TODAY}T12:00:00+03:00`);
}

const syncOk = (
  provider: "google" | "meta",
  service: string,
  at: string,
  objective = "default",
): MockSyncJob => ({
  provider,
  service,
  objective,
  status: "success",
  lastSuccessAt: at,
  error: null,
});

export const MOCK_TENANTS: MockTenantBundle[] = [
  // ── ecommerce ──
  {
    tenant: {
      id: "mock_mareen",
      slug: "mareen",
      name: "MAREEN",
      website: "https://mareen.com.tr/",
      metaAccountId: "act_mareen_001",
      type: "ecommerce",
      timezone: "Europe/Istanbul",
      currency: "TRY",
      visible: true,
      coverUrl: null,
      mapping: {
        adsCustomerId: "444-555-6666",
        ga4PropertyId: "properties/987654321",
        gtmContainerId: "123/456",
        gscSiteUrl: "https://mareen.com.tr/",
        merchantId: "merchant_mareen",
      },
    },
    thresholds: {
      budgetPaceWarnPct: 85,
      convDropoutDays: 3,
      minSpendForAlert: 100,
    },
    health: "warn",
    periodSpend: 142650,
    periodConv: 580,
    lastCheckAt: "2026-09-04T07:40:00+03:00",
    current: period(
      "2026-08-01",
      "2026-08-31",
      camp("Hesap toplamı", 78450, 980000, 22400, 312, 890000),
      [
        camp("Shopping — Marka", 28600, 320000, 8100, 148, 420000),
        camp("Search — Genel", 24800, 410000, 9200, 96, 280000),
        camp("PMax — Katalog", 25050, 250000, 5100, 68, 190000),
      ],
    ),
    previous: period(
      "2026-07-01",
      "2026-07-31",
      camp("Hesap toplamı", 71200, 910000, 20100, 290, 820000),
      [
        camp("Shopping — Marka", 26000, 300000, 7600, 136, 390000),
        camp("Search — Genel", 23000, 380000, 8500, 90, 260000),
        camp("PMax — Katalog", 22200, 230000, 4000, 64, 170000),
      ],
    ),
    metaCurrent: period(
      "2026-08-01",
      "2026-08-31",
      camp("Meta toplam", 64200, 2100000, 38500, 268, 720000, {
        reach: 980000,
        frequency: 2.14,
        objective: "OUTCOME_SALES",
      }),
      [
        camp("Advantage+ Alışveriş", 38000, 1200000, 21000, 168, 450000, {
          reach: 560000,
          frequency: 2.1,
          objective: "OUTCOME_SALES",
        }),
        camp("Prospecting — Lookalike", 26200, 900000, 17500, 100, 270000, {
          reach: 420000,
          frequency: 2.2,
          objective: "OUTCOME_SALES",
        }),
      ],
    ),
    metaPrevious: period(
      "2026-07-01",
      "2026-07-31",
      camp("Meta toplam", 58100, 1900000, 35200, 240, 650000, {
        reach: 900000,
        frequency: 2.1,
      }),
      [],
    ),
    metaAds: [
      {
        adId: "mock_meta_ad_1",
        adName: "Carousel — Yaz Koleksiyonu",
        campaignName: "Advantage+ Alışveriş",
        adsetName: "ASC",
        effectiveStatus: "ACTIVE",
        thumbnailUrl: null,
        imageUrl: null,
        permalinkUrl: "https://www.facebook.com/ads/library",
        linkUrl: "https://mareen.com.tr/collections/sal",
        spend: 21000,
        impr: 680000,
        clicks: 11800,
        reach: 310000,
        conv: 92,
        convValue: 248000,
      },
      {
        adId: "mock_meta_ad_2",
        adName: "Video — Lookalike 1%",
        campaignName: "Prospecting — Lookalike",
        adsetName: "LAL 1%",
        effectiveStatus: "ACTIVE",
        thumbnailUrl: null,
        imageUrl: null,
        permalinkUrl: null,
        linkUrl: "https://mareen.com.tr/",
        spend: 14200,
        impr: 480000,
        clicks: 9200,
        reach: 220000,
        conv: 54,
        convValue: 145000,
      },
      {
        adId: "mock_meta_ad_3",
        adName: "Statik — Geçmiş test",
        campaignName: "Prospecting — Lookalike",
        adsetName: "LAL 1%",
        effectiveStatus: "PAUSED",
        thumbnailUrl: null,
        imageUrl: null,
        permalinkUrl: null,
        linkUrl: "https://mareen.com.tr/",
        spend: 4800,
        impr: 160000,
        clicks: 2100,
        reach: 90000,
        conv: 12,
        convValue: 28000,
      },
    ],
    metaAdsets: [
      {
        adsetId: "mock_as_1",
        adsetName: "ASC",
        campaignName: "Advantage+ Alışveriş",
        spend: 38000,
        impr: 1200000,
        clicks: 21000,
        reach: 560000,
        conv: 168,
        convValue: 450000,
      },
      {
        adsetId: "mock_as_2",
        adsetName: "LAL 1%",
        campaignName: "Prospecting — Lookalike",
        spend: 26200,
        impr: 900000,
        clicks: 17500,
        reach: 420000,
        conv: 100,
        convValue: 270000,
      },
    ],
    metaBreakdowns: [
      {
        breakdown: "placement",
        key: "instagram",
        spend: 42000,
        impr: 1400000,
        clicks: 25000,
        reach: 620000,
        conv: 180,
        convValue: 480000,
      },
      {
        breakdown: "placement",
        key: "facebook",
        spend: 22200,
        impr: 700000,
        clicks: 13500,
        reach: 360000,
        conv: 88,
        convValue: 240000,
      },
      {
        breakdown: "device",
        key: "mobile_app",
        spend: 51000,
        impr: 1800000,
        clicks: 32000,
        reach: 800000,
        conv: 220,
        convValue: 580000,
      },
      {
        breakdown: "device",
        key: "desktop",
        spend: 13200,
        impr: 300000,
        clicks: 6500,
        reach: 180000,
        conv: 48,
        convValue: 140000,
      },
      {
        breakdown: "age",
        key: "25-34",
        spend: 28000,
        impr: 900000,
        clicks: 16000,
        reach: 400000,
        conv: 120,
        convValue: 320000,
      },
      {
        breakdown: "age",
        key: "35-44",
        spend: 22000,
        impr: 700000,
        clicks: 12000,
        reach: 320000,
        conv: 90,
        convValue: 240000,
      },
    ],
    metaDaily: [
      { date: "2026-08-01", spend: 2100, clicks: 1200, conv: 8, convValue: 22000 },
      { date: "2026-08-08", spend: 2400, clicks: 1350, conv: 9, convValue: 25000 },
      { date: "2026-08-15", spend: 2200, clicks: 1280, conv: 9, convValue: 24000 },
      { date: "2026-08-22", spend: 2500, clicks: 1400, conv: 10, convValue: 27000 },
      { date: "2026-08-29", spend: 2300, clicks: 1320, conv: 9, convValue: 24500 },
    ],
    dailySpend: [
      { date: "2026-08-01", google: 1800, meta: 2100, total: 3900 },
      { date: "2026-08-08", google: 2100, meta: 2400, total: 4500 },
      { date: "2026-08-15", google: 1950, meta: 2200, total: 4150 },
      { date: "2026-08-22", google: 2200, meta: 2500, total: 4700 },
      { date: "2026-08-29", google: 2000, meta: 2300, total: 4300 },
    ],
    metaFunnel: {
      viewContent: 42000,
      addToCart: 3800,
      checkout: 920,
      purchase: 268,
      purchaseValue: 720000,
    },
    metaVideo: {
      plays: 180000,
      thruplay: 42000,
      p25: 90000,
      p50: 62000,
      p75: 48000,
      p100: 31000,
    },
    conversions: [
      {
        name: "Satın alım ücreti",
        source: "Google Ads etiketi",
        primary: true,
        count: 210,
        kind: "sale",
        dupeFlag: false,
      },
      {
        name: "purchase",
        source: "GA4 import",
        primary: false,
        count: 198,
        kind: "sale",
        dupeFlag: true,
      },
      {
        name: "Satın alım ücreti",
        source: "Meta Ads",
        primary: true,
        count: 268,
        kind: "sale",
        dupeFlag: false,
      },
    ],
    alerts: [
      {
        id: "a_mareen_2",
        type: "dupe_conversion",
        severity: "warn",
        message: "Purchase hem Ads etiketi hem GA4 import ile sayılıyor.",
        assignee: null,
        resolved: false,
        updatedAt: "2026-09-02T16:20:00+03:00",
      },
    ],
    syncJobs: [
      syncOk("google", "ads", "2026-09-04T07:40:00+03:00", "campaign_daily"),
      syncOk("meta", "insights", "2026-09-04T07:38:00+03:00", "campaign_daily"),
      syncOk("meta", "ads", "2026-09-04T07:39:00+03:00", "ad_daily"),
      syncOk("google", "ga4", "2026-09-04T07:35:00+03:00", "overview"),
      syncOk("google", "gtm", "2026-09-03T18:00:00+03:00", "config"),
      syncOk("google", "merchant", "2026-09-04T06:00:00+03:00", "product_status"),
    ],
    ga4: {
      totalUsers: 84200,
      sessions: 112400,
      averageSessionDuration: 148,
      bounceRate: 0.42,
      screenPageViewsPerSession: 3.4,
      sessionConversionRate: 0.028,
      purchaseRevenue: 890000,
      transactions: 312,
    },
    ga4Channels: [
      { dimension: "Paid Search", sessions: 22400, users: 18200, conversions: 96 },
      { dimension: "Paid Social", sessions: 31000, users: 24800, conversions: 140 },
      { dimension: "Organic Search", sessions: 28000, users: 22100, conversions: 48 },
      { dimension: "Direct", sessions: 18000, users: 15100, conversions: 28 },
    ],
    ga4Landings: [
      { dimension: "/collections/sal", sessions: 9200, users: 7800, conversions: 42 },
      { dimension: "/", sessions: 11000, users: 9400, conversions: 18 },
      { dimension: "/products/ipek-sal", sessions: 6100, users: 5200, conversions: 55 },
    ],
    gtm: {
      publicId: "GTM-MAREEN",
      liveVersion: "v48 — 2026-08-28",
      unpublishedChanges: true,
      triggers: 18,
      variables: 24,
      siteVerified: "not_tested",
      tags: [
        { name: "GA4 Config", type: "gaawc", paused: false, expected: true, measurementIdOk: true },
        { name: "Google Ads Conversion", type: "awct", paused: false, expected: true, measurementIdOk: true },
        { name: "Meta Pixel", type: "html", paused: false, expected: true, measurementIdOk: true },
        { name: "Old UA", type: "ua", paused: true, expected: false, measurementIdOk: false },
      ],
    },
  },

  // ── lead ──
  {
    tenant: {
      id: "mock_demo",
      slug: "demo",
      name: "Demo Lead Marka",
      website: "https://example.com",
      metaAccountId: "act_phase0_demo",
      type: "lead",
      timezone: "Europe/Istanbul",
      currency: "TRY",
      visible: true,
      coverUrl: null,
      mapping: {
        adsCustomerId: "111-222-3333",
        ga4PropertyId: "properties/123456789",
        gtmContainerId: "111/222",
        gscSiteUrl: "https://example.com/",
        merchantId: null,
      },
    },
    thresholds: {
      budgetPaceWarnPct: 90,
      convDropoutDays: 3,
      minSpendForAlert: 50,
    },
    health: "ok",
    periodSpend: 40520,
    periodConv: 238,
    lastCheckAt: "2026-09-04T08:15:00+03:00",
    current: period(
      "2026-08-01",
      "2026-08-31",
      camp("Hesap toplamı", 18420, 412000, 9800, 142, 0),
      [
        camp("Brand Arama", 4200, 88000, 3100, 48, 0),
        camp("Search — Lead", 9100, 210000, 4200, 71, 0),
        camp("Remarketing", 5120, 114000, 2500, 23, 0),
      ],
    ),
    previous: period(
      "2026-07-01",
      "2026-07-31",
      camp("Hesap toplamı", 16200, 390000, 9100, 128, 0),
      [
        camp("Brand Arama", 3900, 82000, 2900, 44, 0),
        camp("Search — Lead", 8400, 198000, 3900, 62, 0),
        camp("Remarketing", 3900, 110000, 2300, 22, 0),
      ],
    ),
    metaCurrent: period(
      "2026-08-01",
      "2026-08-31",
      camp("Meta toplam", 22100, 890000, 14200, 96, 0, {
        reach: 410000,
        frequency: 2.17,
        objective: "OUTCOME_LEADS",
      }),
      [
        camp("Lead form — Randevu", 12800, 520000, 7800, 58, 0, {
          reach: 240000,
          objective: "OUTCOME_LEADS",
        }),
        camp("WhatsApp — Mesaj", 9300, 370000, 6400, 38, 0, {
          reach: 170000,
          objective: "OUTCOME_ENGAGEMENT",
        }),
      ],
    ),
    metaPrevious: period(
      "2026-07-01",
      "2026-07-31",
      camp("Meta toplam", 19800, 820000, 13100, 88, 0, {
        reach: 380000,
        frequency: 2.1,
      }),
      [],
    ),
    metaAds: [
      {
        adId: "mock_meta_ad_lead_1",
        adName: "Form — Teklif Al",
        campaignName: "Lead gen — Form",
        adsetName: "Interest",
        effectiveStatus: "ACTIVE",
        thumbnailUrl: null,
        imageUrl: null,
        permalinkUrl: null,
        linkUrl: "https://example.com/teklif",
        spend: 8200,
        impr: 290000,
        clicks: 4100,
        reach: 140000,
        conv: 42,
        convValue: 0,
      },
      {
        adId: "mock_meta_ad_lead_2",
        adName: "WhatsApp — Eski kreatif",
        campaignName: "WhatsApp — Mesaj",
        adsetName: "Broad",
        effectiveStatus: "PAUSED",
        thumbnailUrl: null,
        imageUrl: null,
        permalinkUrl: "https://www.facebook.com/ads/library",
        linkUrl: null,
        spend: 3100,
        impr: 110000,
        clicks: 1800,
        reach: 55000,
        conv: 14,
        convValue: 0,
      },
    ],
    metaAdsets: [
      {
        adsetId: "mock_lead_as_1",
        adsetName: "Interest",
        campaignName: "Lead form — Randevu",
        spend: 12800,
        impr: 520000,
        clicks: 7800,
        reach: 240000,
        conv: 58,
        convValue: 0,
      },
      {
        adsetId: "mock_lead_as_2",
        adsetName: "Broad",
        campaignName: "WhatsApp — Mesaj",
        spend: 9300,
        impr: 370000,
        clicks: 6400,
        reach: 170000,
        conv: 38,
        convValue: 0,
      },
    ],
    metaBreakdowns: [
      {
        breakdown: "placement",
        key: "facebook",
        spend: 14000,
        impr: 520000,
        clicks: 9000,
        reach: 250000,
        conv: 62,
        convValue: 0,
      },
      {
        breakdown: "placement",
        key: "instagram",
        spend: 8100,
        impr: 370000,
        clicks: 5200,
        reach: 160000,
        conv: 34,
        convValue: 0,
      },
      {
        breakdown: "device",
        key: "mobile_app",
        spend: 18000,
        impr: 720000,
        clicks: 11500,
        reach: 340000,
        conv: 78,
        convValue: 0,
      },
      {
        breakdown: "age",
        key: "25-34",
        spend: 11000,
        impr: 400000,
        clicks: 7000,
        reach: 190000,
        conv: 48,
        convValue: 0,
      },
    ],
    metaDaily: [
      { date: "2026-08-01", spend: 700, clicks: 450, conv: 3, convValue: 0 },
      { date: "2026-08-08", spend: 780, clicks: 490, conv: 3, convValue: 0 },
      { date: "2026-08-15", spend: 720, clicks: 460, conv: 3, convValue: 0 },
      { date: "2026-08-22", spend: 800, clicks: 510, conv: 4, convValue: 0 },
      { date: "2026-08-29", spend: 750, clicks: 480, conv: 3, convValue: 0 },
    ],
    dailySpend: [
      { date: "2026-08-01", google: 450, meta: 700, total: 1150 },
      { date: "2026-08-08", google: 520, meta: 780, total: 1300 },
      { date: "2026-08-15", google: 480, meta: 720, total: 1200 },
      { date: "2026-08-22", google: 550, meta: 800, total: 1350 },
      { date: "2026-08-29", google: 500, meta: 750, total: 1250 },
    ],
    metaFunnel: { ...EMPTY_META_FUNNEL },
    metaVideo: { ...EMPTY_META_VIDEO },
    conversions: [
      {
        name: "Form gönderimi",
        source: "Google Ads etiketi",
        primary: true,
        count: 86,
        kind: "form",
        dupeFlag: false,
      },
      {
        name: "generate_lead",
        source: "GA4 import",
        primary: false,
        count: 81,
        kind: "form",
        dupeFlag: true,
      },
      {
        name: "Meta lead",
        source: "Meta Ads",
        primary: true,
        count: 58,
        kind: "form",
        dupeFlag: false,
      },
      {
        name: "WhatsApp konuşma",
        source: "Meta Ads",
        primary: false,
        count: 38,
        kind: "whatsapp",
        dupeFlag: false,
      },
      {
        name: "WhatsApp tıklama",
        source: "Google Ads etiketi",
        primary: false,
        count: 18,
        kind: "whatsapp",
        dupeFlag: false,
      },
    ],
    alerts: [
      {
        id: "a_demo_1",
        type: "mapping_ok",
        severity: "ok",
        message: "Ads / GA4 / GTM / Meta eşleştirmeleri tamam.",
        assignee: null,
        resolved: true,
        updatedAt: "2026-09-03T12:00:00+03:00",
      },
    ],
    syncJobs: [
      syncOk("google", "ads", "2026-09-04T08:15:00+03:00", "campaign_daily"),
      syncOk("meta", "insights", "2026-09-04T08:10:00+03:00", "campaign_daily"),
      syncOk("meta", "ads", "2026-09-04T08:11:00+03:00", "ad_daily"),
      syncOk("google", "ga4", "2026-09-04T08:12:00+03:00", "overview"),
      syncOk("google", "gtm", "2026-09-03T18:00:00+03:00", "config"),
    ],
    ga4: {
      totalUsers: 28400,
      sessions: 36200,
      averageSessionDuration: 96,
      bounceRate: 0.51,
      screenPageViewsPerSession: 2.1,
      sessionConversionRate: 0.045,
      purchaseRevenue: null,
      transactions: null,
    },
    ga4Channels: [
      { dimension: "Paid Search", sessions: 9800, users: 8200, conversions: 71 },
      { dimension: "Paid Social", sessions: 11200, users: 9100, conversions: 58 },
      { dimension: "Organic Search", sessions: 8400, users: 7100, conversions: 22 },
      { dimension: "Direct", sessions: 4800, users: 4000, conversions: 12 },
    ],
    ga4Landings: [
      { dimension: "/randevu", sessions: 6200, users: 5400, conversions: 48 },
      { dimension: "/", sessions: 8100, users: 6900, conversions: 14 },
      { dimension: "/iletisim", sessions: 3100, users: 2800, conversions: 26 },
    ],
    gtm: {
      publicId: "GTM-DEMO01",
      liveVersion: "v12 — 2026-08-20",
      unpublishedChanges: false,
      triggers: 11,
      variables: 14,
      siteVerified: "not_tested",
      tags: [
        { name: "GA4 Config", type: "gaawc", paused: false, expected: true, measurementIdOk: true },
        { name: "Google Ads Lead Conv", type: "awct", paused: false, expected: true, measurementIdOk: true },
        { name: "Meta Pixel", type: "html", paused: false, expected: true, measurementIdOk: true },
      ],
    },
  },
];

export function getMockBundleBySlug(slug: string): MockTenantBundle | undefined {
  return MOCK_TENANTS.find((t) => t.tenant.slug === slug);
}

export function listVisibleMockBundles(): MockTenantBundle[] {
  return MOCK_TENANTS.filter((t) => t.tenant.visible);
}

export function listMockBundlesByVisible(visible: boolean): MockTenantBundle[] {
  return MOCK_TENANTS.filter((t) => t.tenant.visible === visible);
}

export function countMockBundlesByVisible(): {
  active: number;
  inactive: number;
} {
  let active = 0;
  let inactive = 0;
  for (const t of MOCK_TENANTS) {
    if (t.tenant.visible) active += 1;
    else inactive += 1;
  }
  return { active, inactive };
}
