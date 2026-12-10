import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import {
  fetchAdsCampaignLostShare,
  fetchAdsKeywords,
  fetchAdsSearchTerms,
} from "@/lib/integrations/google/ads";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { previousRange, type TenantKind } from "./core";
import {
  addG,
  emptyG,
  evaluateGoogleCampaign,
  evaluateKeywords,
  evaluateSearchTerms,
  G_DECISION_LABEL,
  gMetrics,
  googleCampaignDecision,
  irrelevantSpendShare,
  isBrandCampaign,
  type GDecision,
  type GMetrics,
  type GTotals,
} from "./google-rules";
import { topActions, type Finding, type Severity } from "./rules";

export { G_DECISION_LABEL };

export type GRow = {
  id: string;
  name: string;
  parent: string;
  totals: GTotals;
  metrics: GMetrics;
  prevMetrics: GMetrics | null;
  findings: Finding[];
};

export type GCampaignRow = GRow & {
  brand: boolean;
  decision: GDecision;
  decisionReason: string;
  budgetLost: number | null;
  rankLost: number | null;
};

export type GAction = {
  level: "campaign" | "term" | "keyword";
  name: string;
  parent: string;
  severity: Severity;
  spend: number;
  title: string;
  action: string;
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
  } | null;
  startDate: string;
  endDate: string;
  prevStart: string;
  prevEnd: string;
  /** Dönüşüm gecikmesi nedeniyle bitiş sınırlandı (gün). */
  lagDays: number;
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
  campaigns: GCampaignRow[];
  terms: GRow[];
  keywords: GRow[];
  generalFindings: Finding[];
  irrelevantSharePct: number | null;
  actions: GAction[];
  /** Canlı Google Ads sorgularında oluşan hatalar (veri eksik olabilir). */
  liveErrors: string[];
};

const num = (v: unknown): number => (v == null ? 0 : Number(v));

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

  // Kural kitabı: dönüşümler gecikmeli yazılır; son günler karar dışı.
  // E-ticaret 3 gün, lead/hizmet 7 gün (kitap: 3–7, pahalı hizmette 14–30).
  const lagDays = kind === "lead" ? 7 : 3;
  const today = istanbulYmd();
  let lagEnd = today;
  for (let i = 0; i < lagDays; i++) lagEnd = previousRange(lagEnd, lagEnd).end;
  const endClamped = opts.endDate > lagEnd;
  const endDate = endClamped ? lagEnd : opts.endDate;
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
    campaigns: [] as GCampaignRow[],
    terms: [] as GRow[],
    keywords: [] as GRow[],
    generalFindings: [] as Finding[],
    irrelevantSharePct: null,
    actions: [] as GAction[],
    liveErrors: [] as string[],
  };
  if (!tenant) return { ...base, brand: null, summary: null };

  const customerId = resolveAdsCustomerId(tenant);
  const targetCpa = num(tenant.thresholds?.cplTarget) > 0 ? num(tenant.thresholds?.cplTarget) : null;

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
    addG(isCur ? c.cur : c.prev, t);
    campMap.set(id, c);
    if (isCur) addG(isBrandCampaign(r.campaignName) ? brandT : nonBrandT, t);
  }

  // Canlı detay (arama terimi, anahtar kelime, kaybedilen IS) — hatalar veriyi eksik bırakabilir.
  const liveErrors: string[] = [];
  let shares = new Map<string, { budgetLost: number | null; rankLost: number | null }>();
  let termRows: Awaited<ReturnType<typeof fetchAdsSearchTerms>> = [];
  let kwRows: Awaited<ReturnType<typeof fetchAdsKeywords>> = [];
  if (customerId) {
    const [sh, st, kw] = await Promise.allSettled([
      fetchAdsCampaignLostShare({ customerId, from: startDate, to: endDate }),
      fetchAdsSearchTerms({ customerId, from: startDate, to: endDate, tenantType: kind }),
      fetchAdsKeywords({ customerId, from: startDate, to: endDate, tenantType: kind }),
    ]);
    const msg = (r: PromiseRejectedResult) => (r.reason instanceof Error ? r.reason.message : String(r.reason));
    if (sh.status === "fulfilled") {
      shares = new Map(sh.value.map((s) => [s.campaignId, { budgetLost: s.budgetLostIs, rankLost: s.rankLostIs }]));
    } else liveErrors.push(`Kaybedilen gösterim payı: ${msg(sh)}`);
    if (st.status === "fulfilled") termRows = st.value;
    else liveErrors.push(`Arama terimleri: ${msg(st)}`);
    if (kw.status === "fulfilled") kwRows = kw.value;
    else liveErrors.push(`Anahtar kelimeler: ${msg(kw)}`);
  } else {
    liveErrors.push("Google Ads hesabı bağlı değil");
  }

  const bySpend = (a: { totals: GTotals }, b: { totals: GTotals }) => b.totals.cost - a.totals.cost;

  const campaigns: GCampaignRow[] = [...campMap.entries()]
    .filter(([, c]) => c.cur.cost > 0)
    .map(([id, c]) => {
      const sh = shares.get(id) ?? null;
      const findings = evaluateGoogleCampaign({
        cur: c.cur,
        prev: c.prev.impr > 0 ? c.prev : null,
        benchmark: summaryCur,
        kind,
        targetCpa,
        name: c.name,
        shares: sh,
      });
      const d = googleCampaignDecision({
        cur: c.cur,
        benchmark: summaryCur,
        kind,
        targetCpa,
        daysOfData,
        budgetLost: sh?.budgetLost ?? null,
        name: c.name,
      });
      return {
        id,
        name: c.name,
        parent: "",
        totals: c.cur,
        metrics: gMetrics(c.cur),
        prevMetrics: c.prev.impr > 0 ? gMetrics(c.prev) : null,
        findings,
        brand: isBrandCampaign(c.name),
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
  const termInputs = termRows.map((r) => ({ term: r.searchTerm, campaign: r.campaign, adGroup: r.adGroup, totals: toT(r) }));
  const termFind = evaluateSearchTerms({ rows: termInputs, keywordTexts: kwTexts, targetCpa, benchmark: summaryCur });
  const terms: GRow[] = termInputs
    .map((r) => ({
      id: `${r.campaign}~${r.adGroup}~${r.term}`,
      name: r.term,
      parent: `${r.campaign} › ${r.adGroup}`,
      totals: r.totals,
      metrics: gMetrics(r.totals),
      prevMetrics: null,
      findings: termFind.get(`${r.campaign}~${r.adGroup}~${r.term}`) ?? [],
    }))
    .sort(bySpend);
  const irr = irrelevantSpendShare(termInputs);

  const kwInputs = kwRows.map((r) => ({ keyword: r.keyword, matchType: r.matchType, campaign: r.campaign, adGroup: r.adGroup, totals: toT(r) }));
  const kwFind = evaluateKeywords({ rows: kwInputs, targetCpa, benchmark: summaryCur });
  const keywords: GRow[] = kwInputs
    .map((r) => ({
      id: `${r.campaign}~${r.adGroup}~${r.keyword}~${r.matchType}`,
      name: `${r.keyword} [${r.matchType}]`,
      parent: `${r.campaign} › ${r.adGroup}`,
      totals: r.totals,
      metrics: gMetrics(r.totals),
      prevMetrics: null,
      findings: kwFind.byKey.get(`${r.campaign}~${r.adGroup}~${r.keyword}~${r.matchType}`) ?? [],
    }))
    .sort(bySpend);

  const generalFindings = [...kwFind.general];
  if (irr.total > 0 && irr.sharePct >= 15) {
    generalFindings.push({ code: "g-irrelevant-share", severity: "warning", title: `İlk 50 arama teriminde harcamanın %${Math.round(irr.sharePct)}'i bilgi amaçlı/alakasız terimlerde (eşik %15–20)`, action: "Hesap düzeyi negatif listesi genişletilir." });
  }

  const cand: GAction[] = [
    ...campaigns.map((r) => ({ level: "campaign" as const, r })),
    ...terms.map((r) => ({ level: "term" as const, r })),
    ...keywords.map((r) => ({ level: "keyword" as const, r })),
  ].flatMap(({ level, r }) =>
    r.findings
      .filter((f) => f.severity === "critical" || f.severity === "warning")
      .map((f) => ({ level, name: r.name, parent: r.parent, severity: f.severity, spend: r.totals.cost, title: f.title, action: f.action })),
  );
  const seen = new Set<string>();
  const actions = topActions(cand, 500)
    .filter((a) => {
      const k = `${a.level}:${a.name}:${a.parent}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 5);

  return {
    ...base,
    brand: {
      slug: tenant.slug,
      name: tenant.name,
      currency: (tenant.currency || "TRY").toUpperCase(),
      kind,
      targetCpa,
      customerId,
    },
    summary: {
      cur: summaryCur,
      prev: summaryPrev,
      metrics: gMetrics(summaryCur),
      prevMetrics: gMetrics(summaryPrev),
      brand: { totals: brandT, metrics: gMetrics(brandT) },
      nonBrand: { totals: nonBrandT, metrics: gMetrics(nonBrandT) },
    },
    campaigns,
    terms,
    keywords,
    generalFindings,
    irrelevantSharePct: irr.total > 0 ? irr.sharePct : null,
    actions,
    liveErrors,
  };
}
