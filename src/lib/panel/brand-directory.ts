import type { Role, TenantType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { addDaysYmd, istanbulYmd, startOfIstanbulMonthYmd } from "@/lib/date/tr";
import { sqlDate } from "@/lib/date/sql";
import {
  countCampaigns,
  googleCampaignState,
  isFresh,
  metaCampaignState,
  readGoogleCampaigns,
  withFreshness,
  type AdProvider,
  type CampaignCount,
  type PlatformCampaign,
  type ProviderCampaigns,
} from "@/lib/panel/campaign-status";
import { listAgencyBrands, type AgencyBrandCard } from "@/lib/panel/data";
import { resolveGa4PropertyId } from "@/lib/panel/ga4-property-map";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { resolveMetaAccountId } from "@/lib/panel/meta-ad-account-map";
import {
  accountToday,
  isSpendKnown,
  loadTodaySpend,
  spendSyncedThrough,
} from "@/lib/panel/today-spend";
// Hook değil — rules-of-hooks yanlış alarmını önlemek için takma ad.
import { useMockPanelData as isMockPanelData } from "@/lib/integrations/tokens";

/** Kart çizgisinin gün sayısı (bugün hariç: yarım gün düşüş gibi görünmesin). */
export const SPARK_DAYS = 14;

export type BrandDirectoryRow = AgencyBrandCard & {
  type: TenantType | null;
  website: string | null;
  currency: string;
  /** Reklam platformunda aktif kampanyalar (ajansın /kampanyalar kayıtları değil). */
  campaigns: CampaignCount;
  /** Bu ay Meta + Google harcaması (tabloyla aynı kural); hiç veri yoksa null. */
  spend: number | null;
  /** Harcama verisi alınamayan bağlı kanallar; toplam bunları içermez. */
  spendMissing: AdProvider[];
  /** Son SPARK_DAYS tam günün harcaması, eskiden yeniye; çekilmemiş gün null. */
  trend: (number | null)[];
  /** Kullandığı Meta / Google Ads / GA4 hesaplarının hepsi eşleşmiş. */
  connected: boolean;
};

export type BrandDirectory = {
  /** Aktif markalar önce; her grup kayıtlı sırada. */
  rows: BrandDirectoryRow[];
  /** Bu ay eklenen marka. */
  added: number;
};

const NO_CAMPAIGNS: ProviderCampaigns = { list: [], known: [], unknown: [] };
const PROVIDERS = ["meta", "google"] as const;

/**
 * Marka başına reklam platformu kampanyaları. Durum platformdan gelir: Meta
 * `effective_status` (yapı senkronu), Google `status` + `primary_status` (saatlik
 * hesap kontrolü). Harcama durumu belirlemez; yalnız teslimat bilgisini verir.
 */
export async function loadPlatformCampaigns(
  tenantIds: string[],
  now: Date = new Date(),
): Promise<Map<string, ProviderCampaigns>> {
  const out = new Map<string, ProviderCampaigns>();
  if (tenantIds.length === 0 || isMockPanelData()) return out;
  // Hesap günü İstanbul'dan bir gün geride olabilir: dün için iki gün geriye bak.
  const since = sqlDate(addDaysYmd(istanbulYmd(now), -2));
  const [tenants, served] = await Promise.all([
    prisma.tenant.findMany({
      where: { id: { in: tenantIds } },
      select: {
        id: true,
        slug: true,
        name: true,
        timezone: true,
        metaAccountId: true,
        disabledIntegrations: true,
        mapping: { select: { adsCustomerId: true, adsTimezone: true } },
        metaCampaigns: {
          select: {
            campaignId: true,
            campaignName: true,
            status: true,
            effectiveStatus: true,
            syncedAt: true,
          },
        },
        accountHealth: { where: { provider: "google" }, select: { raw: true, checkedAt: true } },
        syncJobs: {
          where: { service: { in: ["insights", "ads"] } },
          select: { provider: true, service: true, objective: true, status: true, lastSuccessAt: true },
        },
      },
    }),
    prisma.$queryRaw<Array<{ tenantId: string; provider: AdProvider; id: string; last: string }>>`
      SELECT "tenantId", 'meta' AS provider, "campaignId" AS id, to_char(MAX(date), 'YYYY-MM-DD') AS last
      FROM "MetaInsight"
      WHERE "tenantId" = ANY(${tenantIds}) AND date >= ${since} AND impressions > 0
      GROUP BY 1, 3
      UNION ALL
      SELECT "tenantId", 'google' AS provider, "campaignId" AS id, to_char(MAX(date), 'YYYY-MM-DD') AS last
      FROM "GoogleAdsMetric"
      WHERE "tenantId" = ANY(${tenantIds}) AND date >= ${since} AND impressions > 0
      GROUP BY 1, 3
    `,
  ]);
  const lastServed = new Map(served.map((r) => [`${r.tenantId}|${r.provider}|${r.id}`, r.last]));

  for (const t of tenants) {
    const yesterday = {
      meta: addDaysYmd(accountToday(t, "meta", now), -1),
      google: addDaysYmd(accountToday(t, "google", now), -1),
    };
    const delivering = (provider: AdProvider, id: string): boolean | null => {
      const synced = spendSyncedThrough(t.syncJobs, provider);
      if (!synced || synced < yesterday[provider]) return null;
      return (lastServed.get(`${t.id}|${provider}|${id}`) ?? "") >= yesterday[provider];
    };
    const google = t.accountHealth[0];
    const googleList = google ? readGoogleCampaigns(google.raw) : null;
    const googleFresh = isFresh(google?.checkedAt, now);
    const lists: Record<AdProvider, PlatformCampaign[]> = {
      meta: t.metaCampaigns.map((c) => ({
        provider: "meta",
        id: c.campaignId,
        name: c.campaignName || c.campaignId,
        state: withFreshness(metaCampaignState(c), isFresh(c.syncedAt, now)),
        delivering: delivering("meta", c.campaignId),
      })),
      google: (googleList ?? []).map((c) => ({
        provider: "google",
        id: c.id,
        name: c.name,
        state: withFreshness(googleCampaignState(c), googleFresh),
        delivering: delivering("google", c.id),
      })),
    };
    const readable: Record<AdProvider, boolean> = {
      meta:
        t.metaCampaigns.some((c) => isFresh(c.syncedAt, now)) ||
        t.syncJobs.some(
          (j) => j.provider === "meta" && j.objective === "structure" && isFresh(j.lastSuccessAt, now),
        ),
      google: googleList != null && googleFresh,
    };
    const used = PROVIDERS.filter((p) =>
      p === "meta"
        ? !t.disabledIntegrations.includes("meta") && resolveMetaAccountId(t)
        : !t.disabledIntegrations.includes("google_ads") && resolveAdsCustomerId(t),
    );
    out.set(t.id, {
      list: used.flatMap((p) => lists[p]),
      known: used.filter((p) => readable[p]),
      unknown: used.filter((p) => !readable[p]),
    });
  }
  return out;
}

export async function loadBrandDirectory(access: {
  role: Role;
  tenantIds: string[];
  hostSlug: string;
}): Promise<BrandDirectory> {
  const [active, inactive] = await Promise.all([
    listAgencyBrands({ ...access, visible: true }),
    listAgencyBrands({ ...access, visible: false }),
  ]);
  const cards = [...active, ...inactive];
  const empty = {
    type: null,
    website: null,
    currency: "TRY",
    campaigns: countCampaigns(NO_CAMPAIGNS),
    spend: null,
    spendMissing: [],
    trend: [],
    connected: false,
  };
  if (isMockPanelData()) return { rows: cards.map((c) => ({ ...c, ...empty })), added: 0 };

  const today = await getIstanbulTodayYmd();
  const monthStart = startOfIstanbulMonthYmd(today);
  const sparkStart = addDaysYmd(today, -SPARK_DAYS);
  const from = sparkStart < monthStart ? sparkStart : monthStart;

  const tenants = await prisma.tenant.findMany({
    where: { slug: { in: cards.map((c) => c.slug) } },
    select: {
      id: true,
      slug: true,
      name: true,
      type: true,
      website: true,
      currency: true,
      createdAt: true,
      metaAccountId: true,
      disabledIntegrations: true,
      mapping: { select: { adsCustomerId: true, ga4PropertyId: true } },
      syncJobs: {
        where: { service: { in: ["insights", "ads"] } },
        select: { provider: true, service: true, status: true, lastSuccessAt: true },
      },
    },
  });
  const ids = tenants.map((t) => t.id);
  const [spendRows, campaigns, hourly] = await Promise.all([
    prisma.$queryRaw<Array<{ tenantId: string; date: string; meta: number | null; google: number | null }>>`
      SELECT "tenantId", to_char(date, 'YYYY-MM-DD') AS date,
             SUM(meta)::float8 AS meta, SUM(google)::float8 AS google
      FROM (
        SELECT "tenantId", date, spend AS meta, NULL::numeric AS google FROM "MetaInsight"
        WHERE "tenantId" = ANY(${ids}) AND date >= ${sqlDate(from)} AND date <= ${sqlDate(today)}
        UNION ALL
        SELECT "tenantId", date, NULL::numeric AS meta, cost AS google FROM "GoogleAdsMetric"
        WHERE "tenantId" = ANY(${ids}) AND date >= ${sqlDate(from)} AND date <= ${sqlDate(today)}
      ) t
      GROUP BY "tenantId", date
    `,
    loadPlatformCampaigns(ids),
    loadTodaySpend(ids, today),
  ]);
  const spendBy = new Map<string, Map<string, { meta: number | null; google: number | null }>>();
  for (const r of spendRows) {
    const days = spendBy.get(r.tenantId) ?? new Map<string, { meta: number | null; google: number | null }>();
    days.set(r.date, r);
    spendBy.set(r.tenantId, days);
  }

  const bySlug = new Map(tenants.map((t) => [t.slug, t]));
  const monthStartAt = Date.parse(`${monthStart}T00:00:00+03:00`);
  return {
    added: tenants.filter((t) => t.createdAt.getTime() >= monthStartAt).length,
    rows: cards.map((card) => {
      const t = bySlug.get(card.slug);
      if (!t) return { ...card, ...empty };
      const days = spendBy.get(t.id) ?? new Map<string, { meta: number | null; google: number | null }>();
      const todaySpend = hourly.get(t.id) ?? {};
      const accounts = [
        ["meta", resolveMetaAccountId(t)],
        ["google_ads", resolveAdsCustomerId(t)],
        ["ga4", resolveGa4PropertyId(t)],
      ] as const;
      const used = accounts.filter(([key]) => !t.disabledIntegrations.includes(key));
      const usesAds = { meta: false, google: false };
      for (const [key, id] of used) {
        if (key === "meta" && id) usesAds.meta = true;
        if (key === "google_ads" && id) usesAds.google = true;
      }
      const monthRows = [...days].filter(([date]) => date >= monthStart);
      const known = PROVIDERS.filter((p) => {
        const hasRows = monthRows.some(([, d]) => d[p] != null);
        return (
          hasRows ||
          (usesAds[p] && isSpendKnown(t.syncJobs, p, { hasRows, hasHourly: todaySpend[p] != null }))
        );
      });
      const spendOf = (p: AdProvider) =>
        monthRows.reduce(
          (sum, [date, d]) => (date === today && todaySpend[p] != null ? sum : sum + (d[p] ?? 0)),
          todaySpend[p] ?? 0,
        );
      const through = known
        .map((p) => spendSyncedThrough(t.syncJobs, p))
        .filter((d) => d != null)
        .sort()[0];
      return {
        ...card,
        type: t.type,
        website: t.website,
        currency: t.currency,
        campaigns: countCampaigns(campaigns.get(t.id) ?? NO_CAMPAIGNS),
        spend: known.length ? known.reduce((sum, p) => sum + spendOf(p), 0) : null,
        spendMissing: PROVIDERS.filter((p) => usesAds[p] && !known.includes(p)),
        trend: Array.from({ length: SPARK_DAYS }, (_, i) => {
          const date = addDaysYmd(sparkStart, i);
          const d = days.get(date);
          if (d) return (d.meta ?? 0) + (d.google ?? 0);
          return through && date <= through ? 0 : null;
        }),
        connected: used.length > 0 && used.every(([, id]) => Boolean(id)),
      };
    }),
  };
}
