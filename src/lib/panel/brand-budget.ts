import { Prisma, type Provider } from "@prisma/client";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import type { BudgetDailySpend } from "@/lib/panel/budget-pacing";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { sqlDate } from "@/lib/date/sql";
import {
  addDaysYmd,
  formatYmdTr,
  isValidYmd,
  subMonthsYmd,
  ymdToUtcDate,
} from "@/lib/date/tr";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export type BudgetProvider = "google" | "meta";

export type BudgetCampaignRow = {
  provider: BudgetProvider;
  /** Google: kampanya kimliği. Meta: reklam seti kimliği (eski planlar ve reklam seti verisi olmayan günler için kampanya kimliği). */
  campaignId: string;
  /** API'den gelen orijinal ad */
  campaignName: string;
  /** Meta reklam setinin bağlı olduğu kampanya */
  parentCampaignName: string | null;
  /** Kullanıcının verdiği görünen ad */
  label: string | null;
  audience: string | null;
  location: string | null;
  monthlyBudget: number | null;
  dailyBudget: number | null;
  monthSpend: number;
  todaySpend: number;
  /** Seçilen dönemde gün başına ortalama harcama */
  avgDailySpend: number;
  /** Şu an yayında (Meta reklam durumu / Google son 7 gün) */
  active: boolean;
};

export function utcDateYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function inclusiveDayCount(from: string, to: string): number {
  if (from > to) return 0;
  const start = ymdToUtcDate(from);
  const end = ymdToUtcDate(to);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function displayCampaignName(row: {
  campaignName: string;
  label?: string | null;
}): string {
  const label = row.label?.trim();
  return label || row.campaignName;
}

export type BudgetProviderSummary = {
  provider: BudgetProvider;
  plannedMonthly: number;
  plannedDaily: number;
  monthSpend: number;
  todaySpend: number;
};

export type BudgetSummary = {
  plannedMonthly: number | null;
  plannedDaily: number | null;
  campaignMonthly: number;
  campaignDaily: number;
  monthSpend: number;
  todaySpend: number;
  remaining: number | null;
  pacePct: number | null;
  google: BudgetProviderSummary;
  meta: BudgetProviderSummary;
};

export function summarizeBudgetPlan(
  brand: {
    monthlyBudget: number | null;
    dailyBudget: number | null;
    googleBudget?: number | null;
    metaBudget?: number | null;
  },
  campaigns: Array<{
    provider: BudgetProvider;
    monthlyBudget: number | null;
    dailyBudget: number | null;
    monthSpend: number;
    todaySpend: number;
  }>,
): BudgetSummary {
  const empty = (): BudgetProviderSummary => ({
    provider: "google",
    plannedMonthly: 0,
    plannedDaily: 0,
    monthSpend: 0,
    todaySpend: 0,
  });
  const google: BudgetProviderSummary = { ...empty(), provider: "google" };
  const meta: BudgetProviderSummary = { ...empty(), provider: "meta" };

  let campaignMonthly = 0;
  let campaignDaily = 0;
  let monthSpend = 0;
  let todaySpend = 0;

  for (const row of campaigns) {
    const monthly = row.monthlyBudget ?? 0;
    const daily = row.dailyBudget ?? 0;
    campaignMonthly += monthly;
    campaignDaily += daily;
    monthSpend += row.monthSpend;
    todaySpend += row.todaySpend;
    const bucket = row.provider === "meta" ? meta : google;
    bucket.plannedMonthly += monthly;
    bucket.plannedDaily += daily;
    bucket.monthSpend += row.monthSpend;
    bucket.todaySpend += row.todaySpend;
  }

  // Marka seviyesinde kanal payı girildiyse kampanya toplamının önüne geçer.
  if (brand.googleBudget != null) google.plannedMonthly = brand.googleBudget;
  if (brand.metaBudget != null) meta.plannedMonthly = brand.metaBudget;
  const channelMonthly =
    brand.googleBudget != null || brand.metaBudget != null
      ? (brand.googleBudget ?? 0) + (brand.metaBudget ?? 0)
      : 0;

  const plannedMonthly =
    brand.monthlyBudget ?? (channelMonthly || campaignMonthly || null);
  const plannedDaily = brand.dailyBudget ?? (campaignDaily || null);
  const pacePct =
    plannedMonthly && plannedMonthly > 0
      ? Math.round((monthSpend / plannedMonthly) * 100)
      : null;

  return {
    plannedMonthly,
    plannedDaily,
    campaignMonthly,
    campaignDaily,
    monthSpend,
    todaySpend,
    remaining:
      plannedMonthly != null ? Math.max(0, plannedMonthly - monthSpend) : null,
    pacePct,
    google,
    meta,
  };
}

export function budgetPacePct(
  realized: number,
  planned: number | null,
): number | null {
  if (planned == null || planned <= 0) return null;
  return Math.round((realized / planned) * 100);
}

export type BrandBudgetPlan = {
  tenantId: string;
  slug: string;
  name: string;
  currency: string;
  existsInDb: true;
  /** Planın yazıldığı / düzenlenen ay (YYYY-MM). */
  month: string;
  monthLabel: string;
  prevMonth: string;
  nextMonth: string;
  monthStart: string;
  monthEnd: string;
  rangeFrom: string;
  rangeTo: string;
  rangeLabel: string;
  months: string[];
  canEdit: boolean;
  today: string;
  isCurrentMonth: boolean;
  dayOfMonth: number;
  daysInMonth: number;
  daysElapsed: number;
  warnPct: number;
  brand: BrandMonthBudget;
  /** Seçilen dönemdeki ayların plan toplamı (inceleme). */
  rangeBrand: {
    monthlyBudget: number | null;
    dailyBudget: number | null;
    googleBudget: number | null;
    metaBudget: number | null;
  };
  campaigns: BudgetCampaignRow[];
  /** Seçilen dönemde gün gün harcama (bugüne kadar). */
  daily: BudgetDailySpend[];
  /** Tempo: seçilen aralığın kapsadığı tam takvim ayları. */
  pace: {
    from: string;
    to: string;
    daily: BudgetDailySpend[];
  };
  /** Odak ayın yılı — ay ay plan ve gerçekleşen. */
  year: BudgetYear;
};

export type BrandMonthBudget = {
  monthlyBudget: number | null;
  dailyBudget: number | null;
  googleBudget: number | null;
  metaBudget: number | null;
  note: string;
};

export type BudgetYearMonth = BrandMonthBudget & {
  month: string;
  label: string;
  googleSpend: number;
  metaSpend: number;
  /** Ay içinde bugün varsa günceldir; bitmiş / gelecek ay. */
  phase: "past" | "current" | "future";
};

export type BudgetYear = {
  year: number;
  months: BudgetYearMonth[];
};

/** Plan toplamı: aylık rakam yoksa kanal payları toplanır. */
export function monthPlanTotal(row: {
  monthlyBudget: number | null;
  googleBudget: number | null;
  metaBudget: number | null;
}): number | null {
  if (row.monthlyBudget != null) return row.monthlyBudget;
  if (row.googleBudget == null && row.metaBudget == null) return null;
  return (row.googleBudget ?? 0) + (row.metaBudget ?? 0);
}

export type LoadBudgetOpts = {
  month?: string | null;
  from?: string | null;
  to?: string | null;
};

export function monthsInYmdRange(from: string, to: string): string[] {
  if (from > to) return [];
  const months: string[] = [];
  let cursor = from.slice(0, 7);
  const end = to.slice(0, 7);
  while (cursor <= end) {
    months.push(cursor);
    cursor = shiftBudgetMonth(cursor, 1);
  }
  return months;
}

export function isValidBudgetMonth(month: string): boolean {
  return MONTH_RE.test(month);
}

export function currentBudgetMonth(todayYmd: string): string {
  return todayYmd.slice(0, 7);
}

export function shiftBudgetMonth(month: string, delta: number): string {
  const ymd = `${month}-01`;
  return subMonthsYmd(ymd, -delta).slice(0, 7);
}

export function endOfMonthYmd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

export function formatBudgetMonthLabel(month: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Istanbul",
  }).format(new Date(`${month}-01T12:00:00+03:00`));
}

function asMoney(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function campaignKey(provider: BudgetProvider, campaignId: string): string {
  return `${provider}:${campaignId}`;
}

function normalizeLoadOpts(
  opts?: string | null | LoadBudgetOpts,
): LoadBudgetOpts {
  if (opts == null) return {};
  if (typeof opts === "string") return { month: opts };
  return opts;
}

export async function loadBrandBudgetPlan(
  slug: string,
  opts?: string | null | LoadBudgetOpts,
): Promise<BrandBudgetPlan | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      name: true,
      currency: true,
      thresholds: { select: { budgetPaceWarnPct: true } },
    },
  });
  if (!tenant) return null;

  const today = await getIstanbulTodayYmd();
  const current = currentBudgetMonth(today);
  const parsed = normalizeLoadOpts(opts);

  const rangeFrom =
    parsed.from && isValidYmd(parsed.from) ? parsed.from : `${current}-01`;
  const rangeTo = parsed.to && isValidYmd(parsed.to) ? parsed.to : today;
  const from = rangeFrom <= rangeTo ? rangeFrom : rangeTo;
  const to = rangeFrom <= rangeTo ? rangeTo : rangeFrom;
  const months = monthsInYmdRange(from, to);

  const month =
    parsed.month && isValidBudgetMonth(parsed.month)
      ? parsed.month
      : months.length === 1
        ? months[0]
        : months.includes(current)
          ? current
          : (months[months.length - 1] ?? current);

  const monthStart = `${month}-01`;
  const monthEnd = endOfMonthYmd(month);
  const recentFrom = subMonthsYmd(today, 1);
  const listingFrom =
    months.some((m) => m >= current) && recentFrom < from ? recentFrom : from;
  const listingTo = to > today ? today : to;

  const fromDate = ymdToUtcDate(listingFrom);
  const toDate = ymdToUtcDate(listingTo);
  const spendFrom = ymdToUtcDate(from);
  const spendTo = ymdToUtcDate(to);

  const liveFrom = addDaysYmd(today, -6);
  const recentDate = ymdToUtcDate(liveFrom);

  const paceFrom = `${months[0] ?? month}-01`;
  const paceTo = endOfMonthYmd(months[months.length - 1] ?? month);

  const yearNum = Number(month.slice(0, 4));
  const yearMonths = Array.from(
    { length: 12 },
    (_, i) => `${yearNum}-${String(i + 1).padStart(2, "0")}`,
  );

  const [
    googleRows,
    metaRows,
    metaAdsetRows,
    brandRows,
    campaignRows,
    aliases,
    metaAds,
    recentGoogle,
    recentMeta,
    recentMetaAdsets,
    yearBudgetRows,
    yearSpendRows,
    paceDaily,
  ] = await Promise.all([
    prisma.googleAdsMetric.findMany({
      where: { tenantId: tenant.id, date: { gte: fromDate, lte: toDate } },
      select: {
        campaignId: true,
        campaignName: true,
        date: true,
        cost: true,
      },
    }),
    prisma.metaInsight.findMany({
      where: { tenantId: tenant.id, date: { gte: fromDate, lte: toDate } },
      select: {
        campaignId: true,
        campaignName: true,
        date: true,
        spend: true,
      },
    }),
    prisma.metaAdsetInsight.findMany({
      where: { tenantId: tenant.id, date: { gte: fromDate, lte: toDate } },
      select: {
        adsetId: true,
        adsetName: true,
        campaignId: true,
        campaignName: true,
        date: true,
        spend: true,
      },
    }),
    listTenantBudgets(tenant.id, months),
    listCampaignBudgets(tenant.id, months),
    listCampaignAliases(tenant.id),
    prisma.metaAd.findMany({
      // Durdurulmuş reklamlar bütçe "aktif mi?" işaretini bozmasın.
      where: { tenantId: tenant.id, effectiveStatus: "ACTIVE" },
      select: { adsetId: true, campaignId: true, effectiveStatus: true },
    }),
    prisma.googleAdsMetric.findMany({
      where: { tenantId: tenant.id, date: { gte: recentDate } },
      select: { campaignId: true },
      distinct: ["campaignId"],
    }),
    prisma.metaInsight.findMany({
      where: { tenantId: tenant.id, date: { gte: recentDate } },
      select: { campaignId: true },
      distinct: ["campaignId"],
    }),
    prisma.metaAdsetInsight.findMany({
      where: { tenantId: tenant.id, date: { gte: recentDate } },
      select: { adsetId: true },
      distinct: ["adsetId"],
    }),
    listTenantBudgets(tenant.id, yearMonths),
    listMonthlySpend(tenant.id, `${yearNum}-01-01`, `${yearNum}-12-31`),
    listDailySpend(tenant.id, paceFrom, paceTo < today ? paceTo : today),
  ]);

  const metaHasAd = new Set<string>();
  const metaLive = new Set<string>();
  for (const ad of metaAds) {
    for (const id of [ad.adsetId.trim(), ad.campaignId.trim()]) {
      if (!id) continue;
      metaHasAd.add(id);
      if (ad.effectiveStatus === "ACTIVE") metaLive.add(id);
    }
  }
  const googleLive = new Set(
    recentGoogle.map((row) => row.campaignId.trim()).filter(Boolean),
  );
  const metaRecent = new Set(
    [
      ...recentMeta.map((row) => row.campaignId.trim()),
      ...recentMetaAdsets.map((row) => row.adsetId.trim()),
    ].filter(Boolean),
  );

  const map = new Map<string, BudgetCampaignRow>();
  const dailyMap = new Map<string, BudgetDailySpend>();

  function touch(
    provider: BudgetProvider,
    campaignId: string,
    campaignName: string,
  ) {
    const id = campaignId.trim();
    if (!id) return;
    const key = campaignKey(provider, id);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, {
        provider,
        campaignId: id,
        campaignName: campaignName.trim() || id,
        parentCampaignName: null,
        label: null,
        audience: null,
        location: null,
        monthlyBudget: null,
        dailyBudget: null,
        monthSpend: 0,
        todaySpend: 0,
        avgDailySpend: 0,
        active: false,
      });
      return;
    }
    if (campaignName.trim()) prev.campaignName = campaignName.trim();
  }

  function addDailySpend(provider: BudgetProvider, date: Date, amount: number) {
    if (!Number.isFinite(amount) || date < spendFrom || date > spendTo) return;
    const ymd = utcDateYmd(date);
    const day = dailyMap.get(ymd) ?? { date: ymd, google: 0, meta: 0 };
    day[provider] += amount;
    dailyMap.set(ymd, day);
  }

  function addRowSpend(
    provider: BudgetProvider,
    campaignId: string,
    campaignName: string,
    date: Date,
    amount: number,
  ) {
    const id = campaignId.trim();
    if (!id) return;
    touch(provider, id, campaignName);
    const row = map.get(campaignKey(provider, id));
    if (!row || !Number.isFinite(amount)) return;
    if (date >= spendFrom && date <= spendTo) {
      row.monthSpend += amount;
      if (utcDateYmd(date) === today) {
        row.todaySpend += amount;
      }
    }
  }

  for (const row of googleRows) {
    if (!row.campaignId.trim()) continue;
    const cost = Number(row.cost);
    addRowSpend("google", row.campaignId, row.campaignName, row.date, cost);
    addDailySpend("google", row.date, cost);
  }
  // Meta satırları reklam seti bazında; günlük toplam kampanya tablosundan gelir.
  const metaAdsetDays = new Set<string>();
  for (const row of metaAdsetRows) {
    const adsetId = row.adsetId.trim();
    if (!adsetId) continue;
    metaAdsetDays.add(`${row.campaignId.trim()}|${utcDateYmd(row.date)}`);
    addRowSpend("meta", adsetId, row.adsetName, row.date, Number(row.spend));
    const adset = map.get(campaignKey("meta", adsetId));
    if (adset && row.campaignName.trim()) {
      adset.parentCampaignName = row.campaignName.trim();
    }
  }
  for (const row of metaRows) {
    const id = row.campaignId.trim();
    if (!id) continue;
    const spend = Number(row.spend);
    addDailySpend("meta", row.date, spend);
    // Reklam seti verisi olmayan günler (ör. 90 günden eski) kampanya satırında kalır.
    if (spend > 0 && !metaAdsetDays.has(`${id}|${utcDateYmd(row.date)}`)) {
      addRowSpend("meta", id, row.campaignName, row.date, spend);
    }
  }
  for (const row of campaignRows) {
    const provider = row.provider as BudgetProvider;
    touch(provider, row.campaignId, row.campaignName);
    const existing = map.get(campaignKey(provider, row.campaignId.trim()));
    if (!existing) continue;
    const monthly = asMoney(row.monthlyBudget);
    const daily = asMoney(row.dailyBudget);
    if (monthly != null) {
      existing.monthlyBudget = (existing.monthlyBudget ?? 0) + monthly;
    }
    if (daily != null) {
      existing.dailyBudget = (existing.dailyBudget ?? 0) + daily;
    }
    if (row.campaignName.trim()) existing.campaignName = row.campaignName.trim();
  }
  for (const alias of aliases) {
    const provider = alias.provider as BudgetProvider;
    touch(provider, alias.campaignId, alias.sourceName);
    const existing = map.get(campaignKey(provider, alias.campaignId.trim()));
    if (!existing) continue;
    existing.label = alias.label.trim() || null;
    existing.audience = alias.audience.trim() || null;
    existing.location = alias.location.trim() || null;
    if (alias.sourceName.trim() && !existing.campaignName) {
      existing.campaignName = alias.sourceName.trim();
    }
  }

  const elapsedTo = to < today ? to : today < from ? from : today;
  const daysElapsed = Math.max(1, inclusiveDayCount(from, elapsedTo));
  const campaigns = [...map.values()]
    .map((row) => ({
      ...row,
      avgDailySpend: row.monthSpend / daysElapsed,
      active: campaignIsActive(row.provider, row.campaignId, {
        metaHasAd,
        metaLive,
        metaRecent,
        googleLive,
      }),
    }))
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (b.monthSpend !== a.monthSpend) return b.monthSpend - a.monthSpend;
      if (a.provider !== b.provider) return a.provider.localeCompare(b.provider);
      return a.campaignName.localeCompare(b.campaignName, "tr");
    });

  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = Number(monthEnd.slice(8, 10));
  const focusBrand = brandRows.find((row) => row.month === month);
  const rangeMonthly = brandRows.reduce(
    (sum, row) => sum + (asMoney(row.monthlyBudget) ?? 0),
    0,
  );
  const rangeDaily = brandRows.reduce(
    (sum, row) => sum + (asMoney(row.dailyBudget) ?? 0),
    0,
  );
  const rangeGoogle = brandRows.reduce(
    (sum, row) => sum + (asMoney(row.googleBudget) ?? 0),
    0,
  );
  const rangeMeta = brandRows.reduce(
    (sum, row) => sum + (asMoney(row.metaBudget) ?? 0),
    0,
  );
  const rangeTotal = brandRows.reduce(
    (sum, row) => sum + (monthPlanTotal(toMonthBudget(row)) ?? 0),
    0,
  );

  const spendByMonth = new Map(
    yearSpendRows.map((row) => [row.month, row]),
  );
  const budgetByMonth = new Map(
    yearBudgetRows.map((row) => [row.month, toMonthBudget(row)]),
  );
  const year: BudgetYear = {
    year: yearNum,
    months: yearMonths.map((m) => {
      const spend = spendByMonth.get(m);
      return {
        ...(budgetByMonth.get(m) ?? emptyMonthBudget()),
        month: m,
        label: formatBudgetMonthLabel(m),
        googleSpend: Number(spend?.google ?? 0),
        metaSpend: Number(spend?.meta ?? 0),
        phase: m < current ? "past" : m === current ? "current" : "future",
      };
    }),
  };

  return {
    tenantId: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    currency: tenant.currency,
    existsInDb: true,
    month,
    monthLabel: formatBudgetMonthLabel(month),
    prevMonth: shiftBudgetMonth(month, -1),
    nextMonth: shiftBudgetMonth(month, 1),
    monthStart,
    monthEnd,
    rangeFrom: from,
    rangeTo: to,
    rangeLabel: `${formatYmdTr(from)} – ${formatYmdTr(to)}`,
    months,
    canEdit: months.length === 1,
    today,
    isCurrentMonth: from <= today && today <= to,
    dayOfMonth: month === current ? dayOfMonth : daysInMonth,
    daysInMonth,
    daysElapsed,
    warnPct: tenant.thresholds?.budgetPaceWarnPct ?? 85,
    brand: focusBrand ? toMonthBudget(focusBrand) : emptyMonthBudget(),
    rangeBrand: {
      monthlyBudget:
        rangeTotal > 0 ? rangeTotal : rangeMonthly > 0 ? rangeMonthly : null,
      dailyBudget: rangeDaily > 0 ? rangeDaily : null,
      googleBudget: rangeGoogle > 0 ? rangeGoogle : null,
      metaBudget: rangeMeta > 0 ? rangeMeta : null,
    },
    campaigns,
    daily: [...dailyMap.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    year,
    pace: { from: paceFrom, to: paceTo, daily: paceDaily },
  };
}

export type SaveBrandBudgetInput = {
  month: string;
  monthlyBudget: number | null;
  dailyBudget: number | null;
  googleBudget?: number | null;
  metaBudget?: number | null;
  note?: string;
  campaigns: Array<{
    provider: BudgetProvider;
    campaignId: string;
    campaignName?: string;
    label?: string | null;
    audience?: string | null;
    location?: string | null;
    monthlyBudget: number | null;
    dailyBudget: number | null;
  }>;
  removeCampaigns?: Array<{
    provider: BudgetProvider;
    campaignId: string;
  }>;
};

export function isManualCampaignId(campaignId: string): boolean {
  return campaignId.startsWith("manual_");
}

function campaignIsActive(
  provider: BudgetProvider,
  campaignId: string,
  sets: {
    metaHasAd: Set<string>;
    metaLive: Set<string>;
    metaRecent: Set<string>;
    googleLive: Set<string>;
  },
): boolean {
  if (isManualCampaignId(campaignId)) return true;
  if (provider === "meta") {
    if (sets.metaHasAd.has(campaignId)) return sets.metaLive.has(campaignId);
    return sets.metaRecent.has(campaignId);
  }
  return sets.googleLive.has(campaignId);
}

export async function tenantHasBudgetPlan(
  tenantId: string,
  month?: string,
): Promise<boolean> {
  const today = await getIstanbulTodayYmd();
  const m = month && isValidBudgetMonth(month) ? month : currentBudgetMonth(today);
  const rows = await prisma.$queryRaw<Array<{ n: number }>>`
    SELECT (
      (SELECT COUNT(*)::int FROM "TenantBudget" WHERE "tenantId" = ${tenantId} AND month = ${m})
      +
      (SELECT COUNT(*)::int FROM "CampaignBudget" WHERE "tenantId" = ${tenantId} AND month = ${m})
    ) AS n
  `;
  return (rows[0]?.n ?? 0) > 0;
}

export function parseBudgetAmount(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error("Bütçe 0 veya pozitif olmalı");
    }
    return Math.round(value * 100) / 100;
  }
  if (typeof value !== "string") {
    throw new Error("Geçersiz bütçe");
  }
  const raw = value.trim();
  if (raw === "") return null;
  const normalized = raw.includes(",")
    ? raw.replace(/\s/g, "").replace(/\./g, "").replace(",", ".")
    : raw.replace(/\s/g, "");
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error("Bütçe 0 veya pozitif olmalı");
  }
  return Math.round(n * 100) / 100;
}

export async function saveBrandBudgetPlan(
  tenantId: string,
  input: SaveBrandBudgetInput,
) {
  if (!isValidBudgetMonth(input.month)) {
    throw new Error("Ay YYYY-MM olmalı");
  }

  const campaigns = input.campaigns
    .map((row) => {
      const campaignId = row.campaignId.trim();
      if (!campaignId) return null;
      if (row.provider !== "google" && row.provider !== "meta") return null;
      return {
        provider: row.provider as Provider,
        campaignId,
        campaignName: (row.campaignName ?? "").trim(),
        label: (row.label ?? "").trim(),
        audience: (row.audience ?? "").trim(),
        location: (row.location ?? "").trim(),
        monthlyBudget: row.monthlyBudget,
        dailyBudget: row.dailyBudget,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  const removals = (input.removeCampaigns ?? [])
    .map((row) => ({
      provider: row.provider,
      campaignId: row.campaignId.trim(),
    }))
    .filter(
      (row) =>
        row.campaignId &&
        (row.provider === "google" || row.provider === "meta") &&
        isManualCampaignId(row.campaignId),
    );

  await prisma.$transaction(async (tx) => {
    const note = (input.note ?? "").trim().slice(0, 500);
    const brandEmpty =
      input.monthlyBudget == null &&
      input.dailyBudget == null &&
      input.googleBudget == null &&
      input.metaBudget == null &&
      !note;
    if (brandEmpty) {
      await tx.$executeRaw`
        DELETE FROM "TenantBudget"
        WHERE "tenantId" = ${tenantId} AND month = ${input.month}
      `;
    } else {
      await upsertTenantBudget(tx, {
        tenantId,
        month: input.month,
        monthlyBudget: input.monthlyBudget,
        dailyBudget: input.dailyBudget,
        googleBudget: input.googleBudget ?? null,
        metaBudget: input.metaBudget ?? null,
        note,
      });
    }

    for (const row of campaigns) {
      const empty = row.monthlyBudget == null && row.dailyBudget == null;
      if (empty) {
        await tx.$executeRaw`
          DELETE FROM "CampaignBudget"
          WHERE "tenantId" = ${tenantId}
            AND month = ${input.month}
            AND provider = ${row.provider}::"Provider"
            AND "campaignId" = ${row.campaignId}
        `;
        continue;
      }
      await upsertCampaignBudget(tx, {
        tenantId,
        month: input.month,
        provider: row.provider,
        campaignId: row.campaignId,
        campaignName: row.campaignName,
        monthlyBudget: row.monthlyBudget,
        dailyBudget: row.dailyBudget,
      });
    }

    for (const row of removals) {
      await tx.$executeRaw`
        DELETE FROM "CampaignBudget"
        WHERE "tenantId" = ${tenantId}
          AND provider = ${row.provider}::"Provider"
          AND "campaignId" = ${row.campaignId}
      `;
      await tx.$executeRaw`
        DELETE FROM "CampaignAlias"
        WHERE "tenantId" = ${tenantId}
          AND provider = ${row.provider}::"Provider"
          AND "campaignId" = ${row.campaignId}
      `;
    }

    for (const row of campaigns) {
      const keepAlias =
        Boolean(row.label || row.audience || row.location) ||
        isManualCampaignId(row.campaignId);
      if (keepAlias) {
        await upsertCampaignAlias(tx, {
          tenantId,
          provider: row.provider,
          campaignId: row.campaignId,
          label: row.label || row.campaignName,
          sourceName: row.campaignName || row.label,
          audience: row.audience,
          location: row.location,
        });
      } else {
        await tx.$executeRaw`
          DELETE FROM "CampaignAlias"
          WHERE "tenantId" = ${tenantId}
            AND provider = ${row.provider}::"Provider"
            AND "campaignId" = ${row.campaignId}
        `;
      }
    }
  });
}

type BudgetSqlClient = {
  $queryRaw: typeof prisma.$queryRaw;
  $executeRaw: typeof prisma.$executeRaw;
};

type TenantBudgetRow = {
  id: string;
  tenantId: string;
  month: string;
  monthlyBudget: unknown;
  dailyBudget: unknown;
  googleBudget: unknown;
  metaBudget: unknown;
  note: string;
};

function toMonthBudget(row: TenantBudgetRow): BrandMonthBudget {
  return {
    monthlyBudget: asMoney(row.monthlyBudget),
    dailyBudget: asMoney(row.dailyBudget),
    googleBudget: asMoney(row.googleBudget),
    metaBudget: asMoney(row.metaBudget),
    note: row.note ?? "",
  };
}

function emptyMonthBudget(): BrandMonthBudget {
  return {
    monthlyBudget: null,
    dailyBudget: null,
    googleBudget: null,
    metaBudget: null,
    note: "",
  };
}

/** Gün bazında Google + Meta harcaması. */
async function listDailySpend(
  tenantId: string,
  from: string,
  to: string,
): Promise<BudgetDailySpend[]> {
  if (from > to) return [];
  const fromDate = sqlDate(from);
  const toDate = sqlDate(to);
  return prisma.$queryRaw<BudgetDailySpend[]>`
    SELECT date, SUM(google)::float8 AS google, SUM(meta)::float8 AS meta
    FROM (
      SELECT to_char(date, 'YYYY-MM-DD') AS date, cost AS google, 0::numeric AS meta
      FROM "GoogleAdsMetric"
      WHERE "tenantId" = ${tenantId} AND date >= ${fromDate} AND date <= ${toDate}
      UNION ALL
      SELECT to_char(date, 'YYYY-MM-DD') AS date, 0::numeric AS google, spend AS meta
      FROM "MetaInsight"
      WHERE "tenantId" = ${tenantId} AND date >= ${fromDate} AND date <= ${toDate}
    ) t
    GROUP BY date
    ORDER BY date
  `;
}

/** Ay bazında Google + Meta harcaması (İstanbul tarihli metrik tabloları). */
async function listMonthlySpend(
  tenantId: string,
  from: string,
  to: string,
): Promise<Array<{ month: string; google: number; meta: number }>> {
  const fromDate = sqlDate(from);
  const toDate = sqlDate(to);
  return prisma.$queryRaw<Array<{ month: string; google: number; meta: number }>>`
    SELECT month, SUM(google)::float8 AS google, SUM(meta)::float8 AS meta
    FROM (
      SELECT to_char(date, 'YYYY-MM') AS month, cost AS google, 0::numeric AS meta
      FROM "GoogleAdsMetric"
      WHERE "tenantId" = ${tenantId} AND date >= ${fromDate} AND date <= ${toDate}
      UNION ALL
      SELECT to_char(date, 'YYYY-MM') AS month, 0::numeric AS google, spend AS meta
      FROM "MetaInsight"
      WHERE "tenantId" = ${tenantId} AND date >= ${fromDate} AND date <= ${toDate}
    ) t
    GROUP BY month
  `;
}

type CampaignBudgetRow = {
  id: string;
  tenantId: string;
  month: string;
  provider: Provider;
  campaignId: string;
  campaignName: string;
  monthlyBudget: unknown;
  dailyBudget: unknown;
};

function newCuidLike() {
  return `c${randomBytes(12).toString("hex")}`;
}

async function listTenantBudgets(
  tenantId: string,
  months: string[],
): Promise<TenantBudgetRow[]> {
  if (months.length === 0) return [];
  return prisma.$queryRaw<TenantBudgetRow[]>`
    SELECT id, "tenantId", month, "monthlyBudget", "dailyBudget",
           "googleBudget", "metaBudget", note
    FROM "TenantBudget"
    WHERE "tenantId" = ${tenantId}
      AND month IN (${Prisma.join(months)})
  `;
}

type CampaignAliasRow = {
  provider: Provider;
  campaignId: string;
  label: string;
  sourceName: string;
  audience: string;
  location: string;
};

async function listCampaignAliases(
  tenantId: string,
): Promise<CampaignAliasRow[]> {
  return prisma.$queryRaw<CampaignAliasRow[]>`
    SELECT provider, "campaignId", label, "sourceName", audience, location
    FROM "CampaignAlias"
    WHERE "tenantId" = ${tenantId}
  `;
}

async function listCampaignBudgets(
  tenantId: string,
  months: string[],
): Promise<CampaignBudgetRow[]> {
  if (months.length === 0) return [];
  return prisma.$queryRaw<CampaignBudgetRow[]>`
    SELECT id, "tenantId", month, provider, "campaignId", "campaignName",
           "monthlyBudget", "dailyBudget"
    FROM "CampaignBudget"
    WHERE "tenantId" = ${tenantId}
      AND month IN (${Prisma.join(months)})
  `;
}

async function upsertTenantBudget(
  db: BudgetSqlClient,
  row: {
    tenantId: string;
    month: string;
    monthlyBudget: number | null;
    dailyBudget: number | null;
    googleBudget: number | null;
    metaBudget: number | null;
    note: string;
  },
) {
  await db.$executeRaw`
    INSERT INTO "TenantBudget"
      (id, "tenantId", month, "monthlyBudget", "dailyBudget",
       "googleBudget", "metaBudget", note, "createdAt", "updatedAt")
    VALUES
      (${newCuidLike()}, ${row.tenantId}, ${row.month}, ${row.monthlyBudget}, ${row.dailyBudget},
       ${row.googleBudget}, ${row.metaBudget}, ${row.note}, NOW(), NOW())
    ON CONFLICT ("tenantId", month)
    DO UPDATE SET
      "monthlyBudget" = EXCLUDED."monthlyBudget",
      "dailyBudget" = EXCLUDED."dailyBudget",
      "googleBudget" = EXCLUDED."googleBudget",
      "metaBudget" = EXCLUDED."metaBudget",
      note = EXCLUDED.note,
      "updatedAt" = NOW()
  `;
}

export type SaveBudgetYearRow = {
  month: string;
  monthlyBudget: number | null;
  googleBudget: number | null;
  metaBudget: number | null;
};

/**
 * Yıllık plan — birden fazla ayın toplam + kanal payını yazar.
 * Günlük plan ve not korunur; satır tamamen boşalırsa silinir.
 */
export async function saveBrandBudgetYear(
  tenantId: string,
  rows: SaveBudgetYearRow[],
) {
  for (const row of rows) {
    if (!isValidBudgetMonth(row.month)) {
      throw new Error("Ay YYYY-MM olmalı");
    }
  }
  await prisma.$transaction(async (tx) => {
    for (const row of rows) {
      await tx.$executeRaw`
        INSERT INTO "TenantBudget"
          (id, "tenantId", month, "monthlyBudget", "googleBudget", "metaBudget",
           "createdAt", "updatedAt")
        VALUES
          (${newCuidLike()}, ${tenantId}, ${row.month}, ${row.monthlyBudget},
           ${row.googleBudget}, ${row.metaBudget}, NOW(), NOW())
        ON CONFLICT ("tenantId", month)
        DO UPDATE SET
          "monthlyBudget" = EXCLUDED."monthlyBudget",
          "googleBudget" = EXCLUDED."googleBudget",
          "metaBudget" = EXCLUDED."metaBudget",
          "updatedAt" = NOW()
      `;
      await tx.$executeRaw`
        DELETE FROM "TenantBudget"
        WHERE "tenantId" = ${tenantId}
          AND month = ${row.month}
          AND "monthlyBudget" IS NULL
          AND "dailyBudget" IS NULL
          AND "googleBudget" IS NULL
          AND "metaBudget" IS NULL
          AND note = ''
      `;
    }
  });
}

async function upsertCampaignBudget(
  db: BudgetSqlClient,
  row: {
    tenantId: string;
    month: string;
    provider: Provider;
    campaignId: string;
    campaignName: string;
    monthlyBudget: number | null;
    dailyBudget: number | null;
  },
) {
  await db.$executeRaw`
    INSERT INTO "CampaignBudget"
      (id, "tenantId", month, provider, "campaignId", "campaignName",
       "monthlyBudget", "dailyBudget", "createdAt", "updatedAt")
    VALUES
      (${newCuidLike()}, ${row.tenantId}, ${row.month}, ${row.provider}::"Provider",
       ${row.campaignId}, ${row.campaignName}, ${row.monthlyBudget}, ${row.dailyBudget},
       NOW(), NOW())
    ON CONFLICT ("tenantId", month, provider, "campaignId")
    DO UPDATE SET
      "campaignName" = COALESCE(NULLIF(EXCLUDED."campaignName", ''), "CampaignBudget"."campaignName"),
      "monthlyBudget" = EXCLUDED."monthlyBudget",
      "dailyBudget" = EXCLUDED."dailyBudget",
      "updatedAt" = NOW()
  `;
}

async function upsertCampaignAlias(
  db: BudgetSqlClient,
  row: {
    tenantId: string;
    provider: Provider;
    campaignId: string;
    label: string;
    sourceName: string;
    audience: string;
    location: string;
  },
) {
  await db.$executeRaw`
    INSERT INTO "CampaignAlias"
      (id, "tenantId", provider, "campaignId", label, "sourceName",
       audience, location, "createdAt", "updatedAt")
    VALUES
      (${newCuidLike()}, ${row.tenantId}, ${row.provider}::"Provider",
       ${row.campaignId}, ${row.label}, ${row.sourceName},
       ${row.audience}, ${row.location}, NOW(), NOW())
    ON CONFLICT ("tenantId", provider, "campaignId")
    DO UPDATE SET
      label = EXCLUDED.label,
      "sourceName" = COALESCE(NULLIF(EXCLUDED."sourceName", ''), "CampaignAlias"."sourceName"),
      audience = EXCLUDED.audience,
      location = EXCLUDED.location,
      "updatedAt" = NOW()
  `;
}
