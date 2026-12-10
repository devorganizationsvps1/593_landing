import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import {
  addRow,
  assess,
  creativeInterest,
  emptyTotals,
  metricsOf,
  previousRange,
  type Assessment,
  type CreativeInterest,
  type Metrics,
  type RawRow,
  type TenantKind,
  type Totals,
} from "./core";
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

export type ControlRow = {
  id: string;
  name: string;
  parent: string;
  totals: Totals;
  metrics: Metrics;
  prevMetrics: Metrics | null;
  assessment: Assessment;
  /** Kural kitabı teşhisleri (EĞER → TEŞHİS → AKSİYON). */
  findings: Finding[];
  learning: boolean;
};

export type ControlCampaign = ControlRow & {
  decision: CampaignDecision;
  decisionReason: string;
};

export type ControlAction = {
  level: "campaign" | "adset" | "ad";
  name: string;
  parent: string;
  severity: Severity;
  spend: number;
  title: string;
  action: string;
};

export type ControlCreative = ControlRow & {
  thumbnailUrl: string | null;
  interest: CreativeInterest;
  interestScore: number | null;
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
  } | null;
  /** Bugün yarım gün ve dönüşümler gecikmeli: bitiş dünle sınırlandı. */
  endClamped: boolean;
  startDate: string;
  endDate: string;
  prevStart: string;
  prevEnd: string;
  summary: { cur: Totals; prev: Totals; metrics: Metrics; prevMetrics: Metrics } | null;
  campaigns: ControlCampaign[];
  adsets: ControlRow[];
  ads: ControlCreative[];
  breakdowns: Record<BreakdownKind, ControlBreakdownRow[]>;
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
  if (kind === "gender") return GENDER_LABEL[key] ?? key;
  if (kind === "placement") return PLACEMENT_LABEL[key] ?? key;
  if (kind === "device") return DEVICE_LABEL[key] ?? key;
  if (kind === "hour") return key === "unknown" ? "Bilinmiyor" : `${key}:00`;
  return key === "unknown" ? "Bilinmiyor" : key;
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
};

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

type Group = {
  id: string;
  name: string;
  parent: string;
  cur: Totals;
  prev: Totals;
  /** Harcamalı ilk gün (YYYY-MM-DD) — öğrenme aşaması tahmini için. */
  firstSpendYmd: string | null;
};

function group(
  map: Map<string, Group>,
  id: string,
  name: string,
  parent: string,
): Group {
  let g = map.get(id);
  if (!g) {
    g = { id, name: name || id, parent, cur: emptyTotals(), prev: emptyTotals(), firstSpendYmd: null };
    map.set(id, g);
  } else if (name && g.name === g.id) {
    g.name = name;
  }
  return g;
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
}): Promise<ControlSnapshot> {
  // Kural kitabı: bugünün verisi kullanılmaz (yarım gün + 24–72 sa gecikmeli dönüşüm).
  const yesterday = previousRange(istanbulYmd(), istanbulYmd()).end;
  const endClamped = opts.endDate > yesterday;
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
    campaigns: [],
    adsets: [],
    ads: [],
    breakdowns: emptyBreakdowns,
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
      thresholds: { select: { minSpendForAlert: true, cplTarget: true } },
    },
  });
  if (!tenant) return { ...base, brand: null, summary: null };

  const kind: TenantKind = tenant.type === "lead" ? "lead" : "ecommerce";
  const minSpend = Math.max(num(tenant.thresholds?.minSpendForAlert) || 100, 1);
  const targetCpa = num(tenant.thresholds?.cplTarget) > 0 ? num(tenant.thresholds?.cplTarget) : null;
  const curFrom = ymdToUtcDate(startDate);
  const curTo = ymdToUtcDate(endDate);
  const prevFrom = ymdToUtcDate(prevRange.start);
  const inCur = (d: Date) => d >= curFrom && d <= curTo;
  const where = { tenantId: tenant.id, date: { gte: prevFrom, lte: curTo } };
  const learningCutoff = new Date(curTo.getTime() - 6 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const [adRows, adsetRows, bdRows] = await Promise.all([
    prisma.metaAdInsight.findMany({ where }),
    prisma.metaAdsetInsight.findMany({ where }),
    prisma.metaBreakdownInsight.findMany({
      where: {
        tenantId: tenant.id,
        date: { gte: curFrom, lte: curTo },
        breakdown: { in: [...BREAKDOWN_KINDS] },
      },
    }),
  ]);

  const summaryCur = emptyTotals();
  const summaryPrev = emptyTotals();
  const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
  const touch = (g: Group, r: InsightRowLike, raw: RawRow) => {
    addRow(inCur(r.date) ? g.cur : g.prev, raw);
    if (raw.spend > 0) {
      const y = ymdOf(r.date);
      if (g.firstSpendYmd == null || y < g.firstSpendYmd) g.firstSpendYmd = y;
    }
  };

  const adsetMap = new Map<string, Group>();
  for (const r of adsetRows) {
    touch(group(adsetMap, r.adsetId, r.adsetName, r.campaignName), r, toRaw(r));
  }
  const campaignMap = new Map<string, Group>();
  const adMap = new Map<string, Group>();
  for (const r of adRows) {
    const raw = toRaw(r);
    addRow(inCur(r.date) ? summaryCur : summaryPrev, raw);
    touch(group(adMap, r.adId, r.adName, r.adsetName || r.campaignName), r, raw);
    touch(group(campaignMap, r.campaignId || r.campaignName, r.campaignName, ""), r, raw);
  }

  const isLearning = (g: Group) =>
    g.prev.spend <= 0 && g.firstSpendYmd != null && g.firstSpendYmd >= learningCutoff;

  const rowOf = (g: Group, level: "campaign" | "adset" | "ad", remarketing: boolean): ControlRow => {
    const learning = isLearning(g);
    return {
      id: g.id,
      name: g.name,
      parent: g.parent,
      totals: g.cur,
      metrics: metricsOf(g.cur),
      prevMetrics: g.prev.impressions > 0 ? metricsOf(g.prev) : null,
      assessment: assess({ cur: g.cur, prev: g.prev, benchmark: summaryCur, kind, minSpend }),
      findings:
        g.cur.spend >= minSpend
          ? evaluateEntity({
              cur: g.cur,
              prev: g.prev.impressions > 0 ? g.prev : null,
              benchmark: summaryCur,
              kind,
              targetCpa,
              remarketing,
              learning,
              level,
            })
          : [],
      learning,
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
        prev: g.prev.impressions > 0 ? g.prev : null,
        benchmark: summaryCur,
        kind,
        targetCpa,
        learning: row.learning,
      });
      return { ...row, decision: d.decision, decisionReason: d.reason };
    })
    .sort(bySpend);

  const adsets = [...adsetMap.values()]
    .filter((g) => g.cur.spend > 0)
    .map((g) => rowOf(g, "adset", isRemarketingName(g.name, g.parent)))
    .sort(bySpend);

  // META_AD_QUERY: ALL — duraklatılmış reklamlar da analizde görünür (yalnızca görsel için).
  const adGroups = [...adMap.values()].filter((g) => g.cur.spend > 0);
  const adMeta = await prisma.metaAd.findMany({
    where: { tenantId: tenant.id, adId: { in: adGroups.map((g) => g.id) } },
    select: { adId: true, thumbnailUrl: true, imageUrl: true, adsetId: true },
  });
  const metaById = new Map(adMeta.map((a) => [a.adId, a]));
  const ads: ControlCreative[] = adGroups
    .map((g) => {
      const interest = creativeInterest({ cur: g.cur, benchmark: summaryCur });
      const meta = metaById.get(g.id);
      return {
        ...rowOf(g, "ad", isRemarketingName(g.name, g.parent)),
        thumbnailUrl: meta ? meta.thumbnailUrl || meta.imageUrl : null,
        interest: interest.level,
        interestScore: interest.score,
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
      ...adsetSpendDistribution({ ads: list, targetCpa, benchmark: summaryCur }),
    );
  }

  const breakdowns = emptyBreakdowns;
  const daysOfData = Math.round((curTo.getTime() - curFrom.getTime()) / 86_400_000) + 1;
  for (const kindKey of BREAKDOWN_KINDS) {
    const m = new Map<string, Totals>();
    for (const r of bdRows) {
      if (r.breakdown !== kindKey) continue;
      const t = m.get(r.key) ?? emptyTotals();
      addRow(t, toRaw(r));
      m.set(r.key, t);
    }
    const total = [...m.values()].reduce((sum, t) => sum + t.spend, 0);
    // Kırılım satırında marka ortalaması: kırılımın kendi toplamı.
    const bench = emptyTotals();
    for (const t of m.values()) {
      for (const f of Object.keys(bench) as Array<keyof Totals>) bench[f] += t[f];
    }
    const segFindings = evaluateBreakdown({
      breakdown: kindKey,
      tenantKind: kind,
      daysOfData,
      rows: [...m.entries()].map(([key, t]) => ({ key, label: labelFor(kindKey, key), totals: t })),
    });
    let rows = [...m.entries()].map(([key, t]) => ({
      key,
      label: labelFor(kindKey, key),
      totals: t,
      metrics: metricsOf(t),
      spendShare: total > 0 ? (t.spend / total) * 100 : 0,
      assessment: assess({ cur: t, benchmark: bench, kind, minSpend: minSpend / 4 }),
      findings: segFindings.get(key) ?? [],
    }));
    if (kindKey === "hour" || kindKey === "age") {
      rows.sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
    } else {
      rows.sort(bySpend);
    }
    if (kindKey === "region") rows = rows.slice(0, 20);
    breakdowns[kindKey] = rows;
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
        name: r.name,
        parent: r.parent,
        severity: f.severity,
        spend: r.totals.spend,
        title: f.title,
        action: f.action,
      })),
  );
  // Aynı varlık için tek aksiyon (en önemli teşhis).
  const seen = new Set<string>();
  const actions = topActions(
    [...actionCandidates].sort(
      (a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1),
    ),
    200,
  )
    .filter((a) => {
      const k = `${a.level}:${a.name}`;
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
      currency: (tenant.metaCurrency || tenant.currency || "TRY").toUpperCase(),
      kind,
      minSpend,
      targetCpa,
    },
    summary: {
      cur: summaryCur,
      prev: summaryPrev,
      metrics: metricsOf(summaryCur),
      prevMetrics: metricsOf(summaryPrev),
    },
    campaigns,
    adsets,
    ads,
    breakdowns,
    actions,
  };
}
