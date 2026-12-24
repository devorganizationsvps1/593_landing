import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import {
  fetchAdsAdGroups,
  fetchAdsAds,
  fetchAdsAuctionInsights,
  fetchAdsCampaignLostShare,
  fetchAdsGeoPerformance,
  fetchAdsKeywords,
  fetchAdsSearchTerms,
} from "@/lib/integrations/google/ads";
import {
  fetchAdAssets,
  fetchAdContents,
  fetchAssetGroupAssets,
  fetchAssetGroups,
  fetchPmaxNetworks,
  fetchProducts,
  fetchVideos,
} from "@/lib/integrations/google/ads-creatives";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import { isGooglePageVisit } from "@/lib/panel/classify-conversion";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { resolveGoogleLeadDemand } from "@/lib/panel/metrics/lead";
import { AD_GOALS, previousRange, type AdGoal, type TenantKind } from "./core";
import {
  addG,
  emptyG,
  evaluateAds,
  evaluateAuction,
  evaluateGeo,
  evaluateGoogleCampaign,
  evaluateKeywords,
  evaluateSearchTerms,
  G_DECISION_LABEL,
  gMetrics,
  googleCampaignDecision,
  googleGoal,
  irrelevantSpendShare,
  brandNameHints,
  isBrandCampaign,
  isBrandQuery,
  type GDecision,
  type GMetrics,
  type GTotals,
} from "./google-rules";
import {
  buildGoogleCreatives,
  EMPTY_CREATIVES,
  formatOf,
  type GFormat,
  type GoogleCreatives,
  type GoogleCreativesRaw,
} from "./google-creatives";
import { topActions, type Finding, type Severity } from "./rules";

export { G_DECISION_LABEL };

export type GRow = {
  id: string;
  name: string;
  parent: string;
  /** Kampanyanın analiz hedefi (teklif stratejisinden). */
  goal: AdGoal;
  totals: GTotals;
  metrics: GMetrics;
  prevMetrics: GMetrics | null;
  findings: Finding[];
};

export type GCampaignRow = GRow & {
  brand: boolean;
  /** Ham yapı: kampanya türü ve teklif stratejisi (canlı veriden; yoksa null). */
  channelType: string | null;
  biddingStrategyType: string | null;
  decision: GDecision;
  decisionReason: string;
  budgetLost: number | null;
  rankLost: number | null;
};

/** Hedef grubu özeti — her grup kendi KPI'larıyla okunur. */
export type GGoalSummary = {
  goal: AdGoal;
  cur: GTotals;
  prev: GTotals;
  metrics: GMetrics;
  prevMetrics: GMetrics;
  campaigns: number;
  /** Marka maliyetindeki pay (%). */
  spendShare: number;
  /** Grubun marka dışı kampanyalarının ortalaması — marka dışı satırların kıyas tabanı. */
  nonBrandMetrics: GMetrics;
};

/** Günlük seri — hedef grubuna göre ayrılmış. */
export type GDay = { date: string; goals: Record<AdGoal, GTotals> };

export type GAction = {
  level: "campaign" | "term" | "keyword" | "ad" | "geo" | "auction";
  goal: AdGoal;
  name: string;
  parent: string;
  severity: Severity;
  spend: number;
  title: string;
  action: string;
};

/** Reklam satırı (RSA / diğer). */
export type GAdRow = GRow & {
  channelType: string | null;
  adType: string | null;
  adGroupId?: string;
  campaignId?: string;
};

/** Reklam grubu satırı. */
export type GAdGroupRow = GRow & {
  campaignId: string;
  adGroupId: string;
};

/** Anahtar kelime — kalite puanı ile. */
export type GKeywordRow = GRow & {
  matchType: string;
  qualityScore: number | null;
  keyword: string;
};

/** Bölge satırı. */
export type GGeoRow = GRow & {
  channelType: string | null;
  locationName: string;
};

/** Açık artırma rakip satırı. */
export type GAuctionRow = {
  id: string;
  campaign: string;
  campaignId: string;
  domain: string;
  searchImpressionShare: number | null;
  overlapRate: number | null;
  positionAboveRate: number | null;
  topImpressionPercentage: number | null;
  absoluteTopImpressionPercentage: number | null;
  outrankingShare: number | null;
  findings: Finding[];
};

export type GoogleControlSnapshot = {
  brands: Array<{ slug: string; name: string }>;
  brand: {
    slug: string;
    name: string;
    currency: string;
    kind: TenantKind;
    targetCpa: number | null;
    customerId: string | null;
    /** Aynı Google Ads müşteri kimliğine bağlı diğer markalar. */
    sharedWith: string[];
  } | null;
  /** Lead hesapta sayfa ziyareti ayrılmış dönüşüm. Ecommerce'ta null. */
  conversionQuality: {
    qualified: number;
    pageVisits: number;
    actions: Array<{ name: string; count: number; pageVisit: boolean }>;
  } | null;
  startDate: string;
  endDate: string;
  prevStart: string;
  prevEnd: string;
  /** Dönüşüm gecikmesi uyarısı (gün). Dönem kesilmez. */
  lagDays: number;
  /** Seçilen aralık gecikme penceresine giriyor; rakamlar kesilmedi. */
  endClamped: boolean;
  daysOfData: number;
  summary: {
    cur: GTotals;
    prev: GTotals;
    metrics: GMetrics;
    prevMetrics: GMetrics;
    brand: { totals: GTotals; metrics: GMetrics };
    nonBrand: { totals: GTotals; metrics: GMetrics };
  } | null;
  /** Maliyeti olan hedef grupları (maliyete göre sıralı). */
  goals: GGoalSummary[];
  /** Dönemin her günü (boş günler sıfır) ve aynı uzunlukta önceki dönem. */
  daily: GDay[];
  prevDaily: GDay[];
  campaigns: GCampaignRow[];
  adGroups: GAdGroupRow[];
  terms: GRow[];
  keywords: GKeywordRow[];
  ads: GAdRow[];
  /** Reklam içerikleri, formatına göre (arama metni, öğe grubu, video, ürün). */
  creatives: GoogleCreatives;
  geos: GGeoRow[];
  auctions: GAuctionRow[];
  generalFindings: Finding[];
  irrelevantSharePct: number | null;
  actions: GAction[];
  /** Canlı Google Ads sorgularında oluşan hatalar (veri eksik olabilir). */
  liveErrors: string[];
  /** İzin/erişim kısıtı gibi yumuşak uyarılar (kırmızı banner değil). */
  liveNotes: string[];
  /** Yüklenen satır sayıları — kapsam notu. */
  coverage: {
    campaigns: number;
    adGroups: number;
    keywords: number;
    terms: number;
    ads: number;
    geos: number;
    auctions: number;
  };
};

/** API izin / erişim hataları sayfayı kırmızı banner’a boğmaz. */
function isSoftLiveFailure(message: string): boolean {
  return /METRIC_ACCESS_DENIED|PERMISSION_DENIED|does not have permission|authorizationError|developer doesn't have access/i.test(
    message,
  );
}

function classifyLiveFailure(label: string, message: string, liveErrors: string[], liveNotes: string[]) {
  const short = message.length > 180 ? `${message.slice(0, 180)}…` : message;
  if (isSoftLiveFailure(message)) {
    liveNotes.push(`${label}: bu API erişiminde kapalı`);
    return;
  }
  liveErrors.push(`${label}: ${short}`);
}

const num = (v: unknown): number => (v == null ? 0 : Number(v));

const byGoal = <T,>(make: () => T): Record<AdGoal, T> =>
  Object.fromEntries(AD_GOALS.map((g) => [g, make()])) as Record<AdGoal, T>;

/** Başlangıç ve bitiş dahil her gün için sıfırlanmış seri. */
function emptySeries(startYmd: string, endYmd: string): GDay[] {
  const out: GDay[] = [];
  const end = ymdToUtcDate(endYmd).getTime();
  for (let t = ymdToUtcDate(startYmd).getTime(); t <= end; t += 86_400_000) {
    out.push({ date: new Date(t).toISOString().slice(0, 10), goals: byGoal(emptyG) });
  }
  return out;
}

export async function listGoogleControlBrands() {
  const tenants = await prisma.tenant.findMany({
    where: { visible: true },
    select: {
      id: true,
      slug: true,
      name: true,
      disabledIntegrations: true,
      mapping: { select: { adsCustomerId: true, adsTimezone: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return tenants
    .filter((t) => !isIntegrationDisabled(t, "google_ads") && resolveAdsCustomerId(t))
    .map((t) => ({ id: t.id, slug: t.slug, name: t.name }));
}

/** Google Ads kontrol analizi (salt okunur). Marka seçilmediyse ilk marka. */
export async function loadGoogleControlSnapshot(opts: {
  brandSlug?: string | null;
  startDate: string;
  endDate: string;
}): Promise<GoogleControlSnapshot> {
  const brandList = await listGoogleControlBrands();
  const picked = brandList.find((b) => b.slug === opts.brandSlug) ?? brandList[0] ?? null;

  const tenant = picked
    ? await prisma.tenant.findUnique({
        where: { id: picked.id },
        select: {
          id: true,
          slug: true,
          name: true,
          type: true,
          currency: true,
          disabledIntegrations: true,
          mapping: { select: { adsCustomerId: true, adsTimezone: true } },
          thresholds: { select: { cplTarget: true } },
        },
      })
    : null;
  const kind: TenantKind = tenant?.type === "lead" ? "lead" : "ecommerce";

  // Gecikme notu: son günler eksik yazılabilir. Marka analizi ve Tüm markalar
  // aynı seçilen aralığı kullanır; pencere sessizce kısaltılmaz.
  const lagDays = kind === "lead" ? 7 : 3;
  const today = istanbulYmd();
  let lagEnd = today;
  for (let i = 0; i < lagDays; i++) lagEnd = previousRange(lagEnd, lagEnd).end;
  const endClamped = opts.endDate > lagEnd;
  const endDate = opts.endDate;
  const startDate = opts.startDate > endDate ? endDate : opts.startDate;
  const prev = previousRange(startDate, endDate);
  const daysOfData =
    Math.round((ymdToUtcDate(endDate).getTime() - ymdToUtcDate(startDate).getTime()) / 86_400_000) + 1;

  const base = {
    brands: brandList.map(({ slug, name }) => ({ slug, name })),
    startDate,
    endDate,
    prevStart: prev.start,
    prevEnd: prev.end,
    lagDays,
    endClamped,
    daysOfData,
    conversionQuality: null,
    goals: [] as GGoalSummary[],
    daily: [] as GDay[],
    prevDaily: [] as GDay[],
    campaigns: [] as GCampaignRow[],
    adGroups: [] as GAdGroupRow[],
    terms: [] as GRow[],
    keywords: [] as GKeywordRow[],
    ads: [] as GAdRow[],
    creatives: EMPTY_CREATIVES,
    geos: [] as GGeoRow[],
    auctions: [] as GAuctionRow[],
    generalFindings: [] as Finding[],
    irrelevantSharePct: null,
    actions: [] as GAction[],
    liveErrors: [] as string[],
    liveNotes: [] as string[],
    coverage: {
      campaigns: 0,
      adGroups: 0,
      keywords: 0,
      terms: 0,
      ads: 0,
      geos: 0,
      auctions: 0,
    },
  };
  if (!tenant) return { ...base, brand: null, summary: null };

  const customerId = resolveAdsCustomerId(tenant);
  const targetCpa = num(tenant.thresholds?.cplTarget) > 0 ? num(tenant.thresholds?.cplTarget) : null;
  const hints = brandNameHints(tenant.name, tenant.slug);
  const isBrand = (campaignName: string) => isBrandCampaign(campaignName, hints);

  const dbRows = await prisma.googleAdsMetric.findMany({
    where: {
      tenantId: tenant.id,
      date: { gte: ymdToUtcDate(prev.start), lte: ymdToUtcDate(endDate) },
    },
    select: {
      date: true, campaignId: true, campaignName: true,
      cost: true, impressions: true, clicks: true, conversions: true, convValue: true,
    },
  });
  const curFrom = ymdToUtcDate(startDate);
  const summaryCur = emptyG();
  const summaryPrev = emptyG();
  const brandT = emptyG();
  const nonBrandT = emptyG();
  const campMap = new Map<string, { name: string; cur: GTotals; prev: GTotals }>();
  for (const r of dbRows) {
    const t = { cost: num(r.cost), impr: r.impressions, clicks: r.clicks, conv: num(r.conversions), convValue: num(r.convValue) };
    const isCur = r.date >= curFrom;
    addG(isCur ? summaryCur : summaryPrev, t);
    const id = r.campaignId || r.campaignName || "unknown";
    const c = campMap.get(id) ?? { name: r.campaignName || id, cur: emptyG(), prev: emptyG() };
    if (r.campaignName) c.name = r.campaignName;
    addG(isCur ? c.cur : c.prev, t);
    campMap.set(id, c);
    if (isCur) addG(isBrand(c.name) ? brandT : nonBrandT, t);
  }

  // Canlı detay — gerçek hatalar liveErrors; API izin kısıtları liveNotes.
  const liveErrors: string[] = [];
  const liveNotes: string[] = [];
  type ShareInfo = {
    budgetLost: number | null;
    rankLost: number | null;
    channelType: string | null;
    biddingStrategyType: string | null;
  };
  let shares = new Map<string, ShareInfo>();
  const shareByName = new Map<string, ShareInfo>();
  let termRows: Awaited<ReturnType<typeof fetchAdsSearchTerms>> = [];
  let kwRows: Awaited<ReturnType<typeof fetchAdsKeywords>> = [];
  let adRows: Awaited<ReturnType<typeof fetchAdsAds>> = [];
  let adGroupRows: Awaited<ReturnType<typeof fetchAdsAdGroups>> = [];
  let geoRows: Awaited<ReturnType<typeof fetchAdsGeoPerformance>> = [];
  let creativesRaw: GoogleCreativesRaw | null = null;
  let auctionRows: Awaited<ReturnType<typeof fetchAdsAuctionInsights>>["rows"] = [];
  if (customerId) {
    const [sh, st, kw, adsLive, agLive, geoLive, auctionLive] =
      await Promise.allSettled([
        fetchAdsCampaignLostShare({ customerId, from: startDate, to: endDate }),
        fetchAdsSearchTerms({
          customerId,
          from: startDate,
          to: endDate,
          tenantType: kind,
          limit: 120,
        }),
        fetchAdsKeywords({
          customerId,
          from: startDate,
          to: endDate,
          tenantType: kind,
          limit: 120,
        }),
        fetchAdsAds({
          customerId,
          from: startDate,
          to: endDate,
          tenantType: kind,
          limit: 100,
        }),
        fetchAdsAdGroups({
          customerId,
          from: startDate,
          to: endDate,
          tenantType: kind,
          limit: 100,
        }),
        fetchAdsGeoPerformance({
          customerId,
          from: startDate,
          to: endDate,
          limit: 80,
        }),
        fetchAdsAuctionInsights({
          customerId,
          from: startDate,
          to: endDate,
          limit: 100,
        }),
      ]);
    const msg = (r: PromiseRejectedResult) =>
      r.reason instanceof Error ? r.reason.message : String(r.reason);
    if (sh.status === "fulfilled") {
      shares = new Map();
      for (const s of sh.value) {
        const info: ShareInfo = {
          budgetLost: s.budgetLostIs,
          rankLost: s.rankLostIs,
          channelType: s.channelType,
          biddingStrategyType: s.biddingStrategyType,
        };
        shares.set(s.campaignId, info);
        if (s.campaign) shareByName.set(s.campaign, info);
      }
    } else classifyLiveFailure("Kaybedilen gösterim payı", msg(sh), liveErrors, liveNotes);
    if (st.status === "fulfilled") termRows = st.value;
    else classifyLiveFailure("Arama terimleri", msg(st), liveErrors, liveNotes);
    if (kw.status === "fulfilled") kwRows = kw.value;
    else classifyLiveFailure("Anahtar kelimeler", msg(kw), liveErrors, liveNotes);
    if (adsLive.status === "fulfilled") adRows = adsLive.value;
    else classifyLiveFailure("Reklamlar", msg(adsLive), liveErrors, liveNotes);
    if (agLive.status === "fulfilled") adGroupRows = agLive.value;
    else classifyLiveFailure("Reklam grupları", msg(agLive), liveErrors, liveNotes);
    if (geoLive.status === "fulfilled") geoRows = geoLive.value;
    else classifyLiveFailure("Bölgeler", msg(geoLive), liveErrors, liveNotes);
    if (auctionLive.status === "fulfilled") {
      auctionRows = auctionLive.value.rows;
      if (auctionLive.value.unavailableReason) {
        liveNotes.push(auctionLive.value.unavailableReason);
      }
    } else {
      classifyLiveFailure("Açık artırma", msg(auctionLive), liveErrors, liveNotes);
    }

    // Yalnızca hesapta bulunan formatların sorgusu atılır; türler okunamadıysa hepsi denenir.
    const formats = new Set<GFormat>([
      ...[...shares.values()].map((s) => formatOf(s.channelType)),
      ...adRows.map((a) => formatOf(a.channelType)),
    ]);
    const has = (...list: GFormat[]) => shares.size === 0 || list.some((f) => formats.has(f));
    const range = { customerId, from: startDate, to: endDate, tenantType: kind };
    const read = async <T,>(when: boolean, label: string, run: () => Promise<T>, empty: T): Promise<T> => {
      if (!when) return empty;
      try {
        return await run();
      } catch (e) {
        classifyLiveFailure(label, e instanceof Error ? e.message : String(e), liveErrors, liveNotes);
        return empty;
      }
    };
    const withAds = adRows.length > 0;
    const pmax = has("pmax");
    const [contents, adAssets, assetGroups, groupAssets, networks, videos, products] = await Promise.all([
      read(withAds, "Reklam metinleri", () => fetchAdContents(range), []),
      read(withAds, "Reklam öğeleri", () => fetchAdAssets(range), new Map()),
      read(pmax, "PMax öğe grupları", () => fetchAssetGroups(range), []),
      read<GoogleCreativesRaw["groupAssets"]>(pmax, "PMax öğeleri", () => fetchAssetGroupAssets(range), null),
      read(pmax, "PMax ağ dağılımı", () => fetchPmaxNetworks(range), []),
      read(has("video", "demand_gen"), "Videolar", () => fetchVideos(range), []),
      read(has("shopping", "pmax"), "Ürünler", () => fetchProducts(range), []),
    ]);
    creativesRaw = { contents, adAssets, assetGroups, groupAssets, networks, videos, products };
  } else {
    liveNotes.push("Google Ads hesabı bağlı değil — özet metrikler sınırlı olabilir");
  }

  // Hedef: kampanyanın teklif stratejisinden (yapı); okunamadıysa addan.
  const goalById = new Map<string, AdGoal>();
  const goalByName = new Map<string, AdGoal>();
  for (const [id, c] of campMap) {
    const bidding =
      shares.get(id)?.biddingStrategyType ??
      shareByName.get(c.name)?.biddingStrategyType;
    const goal = googleGoal({ biddingStrategyType: bidding, name: c.name });
    goalById.set(id, goal);
    goalByName.set(c.name, goal);
  }
  // Kıyas tabanı hedef grubudur: tıklama hedefli kampanya satış ortalamasıyla yargılanmaz.
  const goalCur = byGoal(emptyG);
  const goalPrev = byGoal(emptyG);
  // Marka ve marka dışı ayrı kıyaslanır: marka aramasının yüksek getirisi marka dışı
  // kampanyaların ortalamasını şişirip hepsini "kötü" göstermesin.
  const goalBrand = byGoal(emptyG);
  const goalNonBrand = byGoal(emptyG);
  const daily = emptySeries(startDate, endDate);
  const prevDaily = emptySeries(prev.start, prev.end);
  const dayIndex = new Map<string, GDay>();
  for (const d of [...daily, ...prevDaily]) dayIndex.set(d.date, d);
  for (const r of dbRows) {
    const goal = goalById.get(r.campaignId || r.campaignName || "unknown") ?? "sales";
    const t = { cost: num(r.cost), impr: r.impressions, clicks: r.clicks, conv: num(r.conversions), convValue: num(r.convValue) };
    addG(r.date >= curFrom ? goalCur[goal] : goalPrev[goal], t);
    if (r.date >= curFrom) {
      const cName =
        campMap.get(r.campaignId || r.campaignName || "unknown")?.name ||
        r.campaignName;
      addG(isBrand(cName) ? goalBrand[goal] : goalNonBrand[goal], t);
    }
    const day = dayIndex.get(r.date.toISOString().slice(0, 10));
    if (day) addG(day.goals[goal], t);
  }
  // Terim / kelime kuralları dönüşüm tabanlıdır: satış grubunun ortalaması esas.
  const salesBench =
    goalNonBrand.sales.cost > 0 ? goalNonBrand.sales : goalCur.sales.cost > 0 ? goalCur.sales : summaryCur;

  const bySpend = (a: { totals: GTotals }, b: { totals: GTotals }) => b.totals.cost - a.totals.cost;

  const campaigns: GCampaignRow[] = [...campMap.entries()]
    .filter(([, c]) => c.cur.cost > 0)
    .map(([id, c]) => {
      const sh = shares.get(id) ?? shareByName.get(c.name) ?? null;
      const goal = goalById.get(id) ?? "sales";
      const brand = isBrand(c.name);
      const benchmark = brand ? goalBrand[goal] : goalNonBrand[goal];
      const findings = evaluateGoogleCampaign({
        cur: c.cur,
        prev: c.prev.impr > 0 ? c.prev : null,
        benchmark,
        kind,
        targetCpa,
        name: c.name,
        shares: sh,
        goal,
        channelType: sh?.channelType,
        brandHints: hints,
      });
      const d = googleCampaignDecision({
        cur: c.cur,
        benchmark,
        kind,
        targetCpa,
        daysOfData,
        budgetLost: sh?.budgetLost ?? null,
        name: c.name,
        goal,
      });
      return {
        id,
        name: c.name,
        parent: "",
        goal,
        channelType: sh?.channelType ?? null,
        biddingStrategyType: sh?.biddingStrategyType ?? null,
        totals: c.cur,
        metrics: gMetrics(c.cur),
        prevMetrics: c.prev.impr > 0 ? gMetrics(c.prev) : null,
        findings,
        brand,
        decision: d.decision,
        decisionReason: d.reason,
        budgetLost: sh?.budgetLost ?? null,
        rankLost: sh?.rankLost ?? null,
      };
    })
    .sort(bySpend);

  const toT = (r: { spend: number; impr: number; clicks: number; conv: number; convValue: number }): GTotals => ({
    cost: r.spend, impr: r.impr, clicks: r.clicks, conv: r.conv, convValue: r.convValue,
  });
  const kwTexts = new Set(kwRows.map((k) => k.keyword.toLowerCase()));
  const goalOfName = (campaign: string): AdGoal => goalByName.get(campaign) ?? "sales";
  const termInputs = termRows.map((r) => ({ term: r.searchTerm, campaign: r.campaign, adGroup: r.adGroup, totals: toT(r), goal: goalOfName(r.campaign) }));
  const termFind = evaluateSearchTerms({ rows: termInputs, keywordTexts: kwTexts, targetCpa, benchmark: salesBench });
  const terms: GRow[] = termInputs
    .map((r) => ({
      id: `${r.campaign}~${r.adGroup}~${r.term}`,
      name: r.term,
      parent: `${r.campaign} › ${r.adGroup}`,
      goal: r.goal,
      totals: r.totals,
      metrics: gMetrics(r.totals),
      prevMetrics: null,
      findings: termFind.get(`${r.campaign}~${r.adGroup}~${r.term}`) ?? [],
    }))
    .sort(bySpend);
  const irr = irrelevantSpendShare(termInputs);

  const kwInputs = kwRows.map((r) => ({
    keyword: r.keyword,
    matchType: r.matchType,
    campaign: r.campaign,
    adGroup: r.adGroup,
    totals: toT(r),
    goal: goalOfName(r.campaign),
    qualityScore: r.qualityScore,
  }));
  const kwFind = evaluateKeywords({ rows: kwInputs, targetCpa, benchmark: salesBench });
  const keywords: GKeywordRow[] = kwInputs
    .map((r) => ({
      id: `${r.campaign}~${r.adGroup}~${r.keyword}~${r.matchType}`,
      name: `${r.keyword} [${r.matchType}]`,
      parent: `${r.campaign} › ${r.adGroup}`,
      goal: r.goal,
      totals: r.totals,
      metrics: gMetrics(r.totals),
      prevMetrics: null,
      findings: kwFind.byKey.get(`${r.campaign}~${r.adGroup}~${r.keyword}~${r.matchType}`) ?? [],
      matchType: r.matchType,
      qualityScore: r.qualityScore,
      keyword: r.keyword,
    }))
    .sort(bySpend);

  const adGroups: GAdGroupRow[] = adGroupRows
    .filter((r) => r.spend > 0)
    .map((r) => {
      const totals = toT(r);
      return {
        id: r.adGroupId,
        name: r.adGroup,
        parent: r.campaign,
        campaignId: r.campaignId,
        adGroupId: r.adGroupId,
        goal: goalOfName(r.campaign),
        totals,
        metrics: gMetrics(totals),
        prevMetrics: null,
        findings: [],
      };
    })
    .sort(bySpend);

  const adInputs = adRows.map((r) => ({
    adId: r.adId,
    adName: r.adName,
    campaign: r.campaign,
    campaignId: r.campaignId,
    adGroup: r.adGroup,
    adGroupId: r.adGroupId,
    channelType: r.channelType,
    totals: toT(r),
    goal: goalOfName(r.campaign),
  }));
  const adFind = evaluateAds({ rows: adInputs, targetCpa, benchmark: salesBench });
  const ads: GAdRow[] = adInputs
    .map((r) => ({
      id: r.adId,
      name: r.adName,
      parent: `${r.campaign} › ${r.adGroup}`,
      goal: r.goal,
      channelType: r.channelType,
      adType: adRows.find((a) => a.adId === r.adId)?.adType ?? null,
      adGroupId: r.adGroupId,
      campaignId: r.campaignId,
      totals: r.totals,
      metrics: gMetrics(r.totals),
      prevMetrics: null,
      findings: adFind.get(r.adId) ?? [],
    }))
    .sort(bySpend);

  const creatives = creativesRaw
    ? buildGoogleCreatives(creativesRaw, {
        ads,
        goalOf: (id, name) => goalById.get(id) ?? goalOfName(name),
        kind,
        refCpa: targetCpa ?? gMetrics(salesBench).cpa,
      })
    : EMPTY_CREATIVES;

  const geoInputs = geoRows.map((r) => ({
    id: `${r.campaignId}~${r.locationId}`,
    locationName: r.locationName,
    campaign: r.campaign,
    channelType: r.channelType,
    totals: toT(r),
    goal: goalOfName(r.campaign),
  }));
  const geoFind = evaluateGeo({ rows: geoInputs, targetCpa, benchmark: salesBench });
  const geos: GGeoRow[] = geoInputs
    .map((r) => ({
      id: r.id,
      name: r.locationName,
      parent: r.campaign,
      goal: r.goal,
      channelType: r.channelType,
      locationName: r.locationName,
      totals: r.totals,
      metrics: gMetrics(r.totals),
      prevMetrics: null,
      findings: geoFind.get(r.id) ?? [],
    }))
    .sort(bySpend);

  const auctionInputs = auctionRows.map((r) => ({
    id: `${r.campaignId}~${r.domain}`,
    campaign: r.campaign,
    domain: r.domain,
    searchImpressionShare: r.searchImpressionShare,
    overlapRate: r.overlapRate,
    positionAboveRate: r.positionAboveRate,
    outrankingShare: r.outrankingShare,
  }));
  const auctionFind = evaluateAuction({ rows: auctionInputs });
  const auctions: GAuctionRow[] = auctionRows
    .map((r) => ({
      id: `${r.campaignId}~${r.domain}`,
      campaign: r.campaign,
      campaignId: r.campaignId,
      domain: r.domain,
      searchImpressionShare: r.searchImpressionShare,
      overlapRate: r.overlapRate,
      positionAboveRate: r.positionAboveRate,
      topImpressionPercentage: r.topImpressionPercentage,
      absoluteTopImpressionPercentage: r.absoluteTopImpressionPercentage,
      outrankingShare: r.outrankingShare,
      findings: auctionFind.byKey.get(`${r.campaignId}~${r.domain}`) ?? [],
    }))
    .sort(
      (a, b) =>
        (b.searchImpressionShare ?? 0) - (a.searchImpressionShare ?? 0),
    );

  const generalFindings = [...kwFind.general, ...auctionFind.general];
  if (irr.total > 0 && irr.sharePct >= 15) {
    generalFindings.push({ code: "g-irrelevant-share", severity: "warning", title: `İlk 50 arama teriminde harcamanın %${Math.round(irr.sharePct)}'i bilgi amaçlı/alakasız terimlerde (eşik %15–20)`, action: "Hesap düzeyi negatif listesi genişletilir." });
  }

  const cand: GAction[] = [
    ...campaigns.map((r) => ({ level: "campaign" as const, r })),
    ...terms.map((r) => ({ level: "term" as const, r })),
    ...keywords.map((r) => ({ level: "keyword" as const, r })),
    ...ads.map((r) => ({ level: "ad" as const, r })),
    ...geos.map((r) => ({ level: "geo" as const, r })),
  ].flatMap(({ level, r }) =>
    r.findings
      .filter((f) => f.severity === "critical" || f.severity === "warning")
      .map((f) => ({ level, goal: r.goal, name: r.name, parent: r.parent, severity: f.severity, spend: r.totals.cost, title: f.title, action: f.action })),
  );
  for (const a of auctions) {
    for (const f of a.findings.filter((x) => x.severity === "critical" || x.severity === "warning")) {
      cand.push({
        level: "auction",
        goal: goalOfName(a.campaign),
        name: a.domain,
        parent: a.campaign,
        severity: f.severity,
        spend: 0,
        title: f.title,
        action: f.action,
      });
    }
  }
  const seen = new Set<string>();
  const actions = topActions(cand, 500)
    .filter((a) => {
      const k = `${a.level}:${a.name}:${a.parent}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 5);

  const brandCampaignNames = new Set(
    [...campMap.values()].filter((c) => isBrand(c.name)).map((c) => c.name),
  );
  let queryBrandCost = 0;
  let queryBrandConv = 0;
  for (const r of termRows) {
    if (!isBrandQuery(r.searchTerm, hints) || brandCampaignNames.has(r.campaign)) continue;
    queryBrandCost += r.spend;
    queryBrandConv += r.conv;
  }
  const movedCost = Math.min(queryBrandCost, nonBrandT.cost);
  const movedConv = Math.min(queryBrandConv, nonBrandT.conv);
  if (movedCost > 0 || movedConv > 0) {
    nonBrandT.cost -= movedCost;
    nonBrandT.conv -= movedConv;
    brandT.cost += movedCost;
    brandT.conv += movedConv;
  }

  let conversionQuality: GoogleControlSnapshot["conversionQuality"] = null;
  if (kind === "lead") {
    const convRows = await prisma.conversion.findMany({
      where: {
        tenantId: tenant.id,
        source: "Google Ads",
        date: { gte: ymdToUtcDate(startDate), lte: ymdToUtcDate(endDate) },
      },
      select: { name: true, count: true, category: true, dupeFlag: true },
    });
    const byName = new Map<
      string,
      { name: string; count: number; category: string | null; dupeFlag: boolean }
    >();
    for (const row of convRows) {
      const prev = byName.get(row.name) ?? {
        name: row.name,
        count: 0,
        category: row.category,
        dupeFlag: row.dupeFlag,
      };
      prev.count += Number(row.count);
      byName.set(row.name, prev);
    }
    const demand = resolveGoogleLeadDemand(
      [...byName.values()].map((r) => ({
        name: r.name,
        count: r.count,
        source: "Google Ads",
        category: r.category,
        dupeFlag: r.dupeFlag,
      })),
      summaryCur.conv,
    );
    if (demand.split) {
      summaryCur.conv = demand.qualified;
      const actions = [...byName.values()]
        .filter((r) => !r.dupeFlag && r.count > 0)
        .map((r) => ({
          name: r.name,
          count: r.count,
          pageVisit: isGooglePageVisit(r.name, r.category),
        }))
        .sort((a, b) => b.count - a.count);
      conversionQuality = {
        qualified: demand.qualified,
        pageVisits: demand.pageVisits,
        actions,
      };
      if (demand.pageVisits > 0) {
        const n1 = (n: number) =>
          n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
        generalFindings.push({
          code: "g-page-visit",
          severity: "warning",
          title: `${n1(demand.pageVisits)} randevu sayfası ziyareti dönüşüme dahil edilmedi; dönüşüm ${n1(demand.qualified)}`,
          action: "Karar sayfa ziyareti hariç dönüşüme göre verilir. Sayfa ziyareti ikincil işlem olarak işaretlenir.",
        });
      }
    }
  }

  const peers = await prisma.tenant.findMany({
    where: { visible: true, id: { not: tenant.id } },
    select: {
      slug: true,
      name: true,
      mapping: { select: { adsCustomerId: true } },
    },
  });
  const sharedWith = customerId
    ? peers.filter((p) => resolveAdsCustomerId(p) === customerId).map((p) => p.name)
    : [];

  return {
    ...base,
    brand: {
      slug: tenant.slug,
      name: tenant.name,
      currency: (tenant.currency || "TRY").toUpperCase(),
      kind,
      targetCpa,
      customerId,
      sharedWith,
    },
    conversionQuality,
    summary: {
      cur: summaryCur,
      prev: summaryPrev,
      metrics: gMetrics(summaryCur),
      prevMetrics: gMetrics(summaryPrev),
      brand: { totals: brandT, metrics: gMetrics(brandT) },
      nonBrand: { totals: nonBrandT, metrics: gMetrics(nonBrandT) },
    },
    goals: AD_GOALS.filter((g) => goalCur[g].cost > 0)
      .map((g) => ({
        goal: g,
        cur: goalCur[g],
        prev: goalPrev[g],
        metrics: gMetrics(goalCur[g]),
        prevMetrics: gMetrics(goalPrev[g]),
        campaigns: campaigns.filter((c) => c.goal === g).length,
        spendShare: summaryCur.cost > 0 ? (goalCur[g].cost / summaryCur.cost) * 100 : 0,
        nonBrandMetrics: gMetrics(goalNonBrand[g]),
      }))
      .sort((a, b) => b.cur.cost - a.cur.cost),
    daily,
    prevDaily,
    campaigns,
    adGroups,
    terms,
    keywords,
    ads,
    creatives,
    geos,
    auctions,
    generalFindings,
    irrelevantSharePct: irr.total > 0 ? irr.sharePct : null,
    actions,
    liveErrors,
    liveNotes,
    coverage: {
      campaigns: campaigns.length,
      adGroups: adGroups.length,
      keywords: keywords.length,
      terms: terms.length,
      ads: ads.length,
      geos: geos.length,
      auctions: auctions.length,
    },
  };
}
