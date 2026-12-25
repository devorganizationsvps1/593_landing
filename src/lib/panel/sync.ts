import { archiveActiveCreatives, pinTopCreatives } from "@/lib/panel/creative-archive";
import type { Prisma, TenantType } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  fetchAdsCustomerTimeZone,
  fetchGoogleAdsCampaignMetrics,
} from "@/lib/integrations/google/ads";
import {
  addDaysYmd,
  istanbulYmd,
  ymdInTimeZone,
  ymdToUtcDate,
} from "@/lib/date/tr";
import { fetchGa4Daily } from "@/lib/integrations/google/ga4";
import { fetchGtmSnapshotResolved } from "@/lib/integrations/google/gtm";
import { fetchSearchConsoleQuery } from "@/lib/integrations/google/gsc";
import { fetchMerchantProductIssues } from "@/lib/integrations/google/merchant";
import {
  fetchMetaAdInsights,
  fetchMetaAdsWithCreatives,
  fetchMetaAdsetInsights,
  fetchMetaAdsetBreakdownInsights,
  fetchMetaBreakdownInsights,
} from "@/lib/integrations/meta/ads";
import {
  fetchMetaAdAccountCurrency,
  fetchMetaAdSetStructure,
  fetchMetaCampaignStructure,
} from "@/lib/integrations/meta/structure";
import { fetchMetaCampaignInsights } from "@/lib/integrations/meta/insights";
import { provisionTenantsFromMeta } from "@/lib/integrations/meta/provision";
import type { ProvisionResult } from "@/lib/integrations/meta/provision";
import { SECRET_REFS } from "@/lib/integrations/secrets";
import {
  IntegrationNotConfiguredError,
  getGoogleAdsLoginCustomerId,
  getMetaSystemUserToken,
} from "@/lib/integrations/tokens";
import { evaluateTenantAlerts } from "@/lib/panel/alerts-engine";
import { runSetupChecks } from "@/lib/panel/setup-checks";
import { hasBrandLogo } from "@/lib/panel/brand-logos";
import {
  hasAdSetStructureIdentity,
  hasCreativeIdentity,
  normalizeAdSetStructureIdentity,
  normalizeCreativeIdentity,
  planAdSetPeriodUpdate,
  planCreativePeriodUpdate,
  summarizeAdSetChange,
  summarizeCreativeChange,
} from "@/lib/panel/meta-creative-period";
import { resolveAdsCustomerId, adsCustomerIdFromCodeMap } from "@/lib/panel/google-ads-customer-map";
import {
  resolveMetaAccountId,
  shouldHealMetaAccountId,
} from "@/lib/panel/meta-ad-account-map";
import {
  isPlaceholderAdsCustomerId,
  isPlaceholderMerchantId,
} from "@/lib/panel/mapping-placeholders";
import { resolveGa4PropertyId } from "@/lib/panel/ga4-property-map";
import { resolveGtmApiRef } from "@/lib/panel/gtm-container-map";
import {
  SYNC_AD_LEVEL_DAYS,
  syncAdLevelLookbackRange,
  syncDailyLookbackRange,
  syncLookbackRange,
} from "@/lib/panel/period";
import { runSynced } from "@/lib/panel/sync-job";
import { verifyTenantSite } from "@/lib/panel/verify-tenant-site";
import { classifyConversionAction } from "@/lib/panel/classify-conversion";

function parseMetaUpdatedTime(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function maxYmd(a: string, b: string): string {
  return a > b ? a : b;
}

/**
 * Günlük modda reklam düzeyi penceresi: son başarılı reklam çekiminden 3 gün
 * öncesi (Meta atıf düzeltmeleri) — kaçırılan günler kendiliğinden dolar.
 * En az kısa pencere, en fazla SYNC_AD_LEVEL_DAYS.
 */
async function adLevelRangeFor(
  tenantId: string,
  base: { from: string; to: string },
  isDaily: boolean,
): Promise<{ from: string; to: string }> {
  if (!isDaily) return base;
  const job = await prisma.syncJob.findUnique({
    where: {
      tenantId_provider_service_objective: {
        tenantId,
        provider: "meta",
        service: "ad_insights",
        objective: "ad_daily",
      },
    },
    select: { lastSuccessAt: true },
  });
  const floor = addDaysYmd(base.to, -SYNC_AD_LEVEL_DAYS);
  const resume = job?.lastSuccessAt
    ? addDaysYmd(istanbulYmd(job.lastSuccessAt), -3)
    : floor;
  const from = [base.from, resume < floor ? floor : resume].sort()[0]!;
  return { from, to: base.to };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export type SyncSummary = {
  provision: Awaited<ReturnType<typeof provisionTenantsFromMeta>>;
  tenants: Array<{
    slug: string;
    services: Record<string, { ok: boolean; error?: string }>;
  }>;
};

async function ensureGoogleConnection() {
  try {
    const loginCustomerId = getGoogleAdsLoginCustomerId();
    await prisma.agencyConnection.upsert({
      where: { provider: "google" },
      update: {
        oauthTokenRef: SECRET_REFS.googleRefreshToken,
        loginCustomerId,
      },
      create: {
        provider: "google",
        oauthTokenRef: SECRET_REFS.googleRefreshToken,
        loginCustomerId,
      },
    });
  } catch (err) {
    if (!(err instanceof IntegrationNotConfiguredError)) throw err;
  }
}

async function ensureMetaConnection() {
  try {
    getMetaSystemUserToken();
    await prisma.agencyConnection.upsert({
      where: { provider: "meta" },
      update: { oauthTokenRef: SECRET_REFS.metaSystemUser },
      create: {
        provider: "meta",
        oauthTokenRef: SECRET_REFS.metaSystemUser,
        businessId: process.env.META_BUSINESS_ID?.trim() || null,
      },
    });
  } catch (err) {
    if (!(err instanceof IntegrationNotConfiguredError)) throw err;
  }
}

/**
 * Full agency sync: Meta provision → per-tenant reads → optional site verify → alerts.
 * Failures mark SyncJob.error and never invent zero metrics.
 *
 * providers:
 * - "meta" → BM provision + Meta insights
 * - "google" → Ads / GA4 / GTM / GSC / Merchant
 * Varsayılan: ikisi birden (geriye dönük).
 *
 * siteVerify:
 * - yalnızca açıkça true (GTM “Sitede test et” / API body)
 * - veya SITE_VERIFY_ON_SYNC=true (ajans geneli, yavaş)
 */
export type SyncProvider = "meta" | "google";

/**
 * full: her şey (720g). daily: son günler — kampanya + reklam düzeyi, kreatif,
 * GA4, GTM, GSC (provision / site testi yok).
 * backfill: 720g kampanya metrikleri + dönüşümler + GA4 — kreatif / reklam düzeyi /
 * GTM / GSC / provision atlanır (geriye dönük doldurma).
 */
export type SyncMode = "full" | "daily" | "backfill";

export async function missingOrInactiveTenantMessage(slug: string): Promise<string> {
  const existing = await prisma.tenant.findUnique({
    where: { slug },
    select: { visible: true },
  });
  if (existing && !existing.visible) {
    return `Marka devre dışı: ${slug}. Devre dışı firmalardan veri çekilmez.`;
  }
  return `Marka bulunamadı: ${slug} (slug değişmiş olabilir — sayfayı yenile).`;
}

export async function runAgencySync(opts?: {
  tenantSlug?: string;
  siteVerify?: boolean;
  providers?: SyncProvider[];
  mode?: SyncMode;
  logoOnly?: boolean;
  /** BM provision'ı (yeni marka açma) atla — tetikleyenin brands.create yetkisi yoksa. */
  skipProvision?: boolean;
}): Promise<SyncSummary> {
  const providers = new Set<SyncProvider>(
    opts?.providers?.length ? opts.providers : ["meta", "google"],
  );
  const doMeta = providers.has("meta");
  const doGoogle = providers.has("google");
  const isDaily = opts?.mode === "daily";
  // BM provision + site testi yalnızca tam sync'te (günlük + backfill atlar).
  const lean = isDaily || opts?.mode === "backfill";
  // Kreatif, reklam düzeyi, GTM, GSC: günlük otomatik çekimde de
  // (kısa pencereyle) çalışır — yalnızca backfill atlar. Aksi halde kreatif
  // görsel linkleri (fbcdn imzası ~4 gün) bayatlıyordu.
  const extras = opts?.mode !== "backfill";

  if (doGoogle) await ensureGoogleConnection();
  if (doMeta) await ensureMetaConnection();

  // Tek marka / günlük sync’te tüm BM’yi yeniden taramaya gerek yok.
  // Ajans geneli tam Meta sync’te tenant listesini taze tutmak için provision çalışır.
  const provision: ProvisionResult =
    doMeta && !opts?.tenantSlug && !lean && !opts?.skipProvision
      ? await provisionTenantsFromMeta()
      : doMeta
        ? {
            upserted: 0,
            accounts: [],
            skipped: true,
            reason: lean
              ? "Günlük / backfill sync — BM provision atlandı"
              : opts?.skipProvision
                ? "Marka ekleme yetkisi yok — BM provision atlandı"
                : "Tek marka sync — BM provision atlandı",
          }
        : {
            upserted: 0,
            accounts: [],
            skipped: true,
            reason: "Meta sync seçilmedi",
          };

  let tenants = await prisma.tenant.findMany({
    where: {
      visible: true,
      ...(opts?.tenantSlug ? { slug: opts.tenantSlug } : {}),
    },
    include: { mapping: true },
  });

  if (opts?.logoOnly) {
    tenants = tenants.filter((t) =>
      hasBrandLogo({ slug: t.slug, name: t.name, coverUrl: t.coverUrl }),
    );
  }

  if (opts?.tenantSlug && tenants.length === 0) {
    throw new Error(await missingOrInactiveTenantMessage(opts.tenantSlug));
  }

  const envVerify = process.env.SITE_VERIFY_ON_SYNC === "true";
  const doSiteVerify = !lean && (opts?.siteVerify === true || envVerify);

  const fullRange = isDaily ? null : await syncLookbackRange();
  const dailyRanges = isDaily ? syncDailyLookbackRange() : null;
  // Meta / Google pencereleri ayrı: geriye dönük atıf süreleri farklı.
  const metaRange = dailyRanges?.meta ?? fullRange!;
  const googleRange = dailyRanges?.google ?? fullRange!;
  const { from, to } = googleRange;
  const adLevel = isDaily
    ? metaRange
    : await syncAdLevelLookbackRange();
  const summary: SyncSummary["tenants"] = [];

  for (const tenant of tenants) {
    const services: SyncSummary["tenants"][number]["services"] = {};
    const mapping = tenant.mapping;
    // Markanın kullanmadığı platformlar — çağrı yapılmaz, hata kaydı açılmaz.
    const off = new Set(tenant.disabledIntegrations);
    let adsCustomerId = resolveAdsCustomerId(tenant);
    const mapAdsId = adsCustomerIdFromCodeMap(tenant);

    // Heal mock placeholder Ads IDs in DB so Settings/UI match sync.
    if (
      mapAdsId &&
      mapping?.adsCustomerId &&
      isPlaceholderAdsCustomerId(mapping.adsCustomerId)
    ) {
      await prisma.tenantMapping.update({
        where: { tenantId: tenant.id },
        data: { adsCustomerId: mapAdsId },
      });
      adsCustomerId = mapAdsId;
    }

    let metaAccountId = resolveMetaAccountId(tenant);
    // Placeholder veya bilinen yanlış/kopya act_ → kanonik map (ör. Ercan 6716… → 276871377).
    const healMetaId = shouldHealMetaAccountId(tenant);
    if (healMetaId) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: { metaAccountId: healMetaId },
      });
      tenant.metaAccountId = healMetaId;
      metaAccountId = healMetaId;
    }

    // --- Meta yapı: kampanya + set (PAUSED dahil; ARCHIVED/DELETED hariç) ---
    if (doMeta && extras && !off.has("meta")) {
      // Eski birleşik ads/ad_daily job’ı UI’da “reduce data” hatası olarak kalıyordu
      await prisma.syncJob.deleteMany({
        where: {
          tenantId: tenant.id,
          provider: "meta",
          service: "ads",
          objective: "ad_daily",
        },
      });

      const metaStructure = await runSynced(
        {
          tenantId: tenant.id,
          provider: "meta",
          service: "ads",
          objective: "structure",
        },
        async () => {
          if (!metaAccountId) {
            throw new Error(
              "metaAccountId yok — kampanya/set yapısı çekilemedi, 0 yazılmadı.",
            );
          }
          const syncedAt = new Date();
          const metaCurrency = await fetchMetaAdAccountCurrency({
            metaAccountId,
          });
          await prisma.tenant.update({
            where: { id: tenant.id },
            data: { metaCurrency },
          });
          const campaigns = await fetchMetaCampaignStructure({ metaAccountId });
          for (const c of campaigns) {
            await prisma.metaCampaign.upsert({
              where: {
                tenantId_campaignId: {
                  tenantId: tenant.id,
                  campaignId: c.campaignId,
                },
              },
              update: {
                metaAccountId,
                campaignName: c.campaignName,
                status: c.status,
                effectiveStatus: c.effectiveStatus,
                dailyBudgetMinor: c.dailyBudgetMinor,
                lifetimeBudgetMinor: c.lifetimeBudgetMinor,
                budgetLevel: c.budgetLevel,
                budgetKind: c.budgetKind,
                syncedAt,
              },
              create: {
                tenantId: tenant.id,
                metaAccountId,
                campaignId: c.campaignId,
                campaignName: c.campaignName,
                status: c.status,
                effectiveStatus: c.effectiveStatus,
                dailyBudgetMinor: c.dailyBudgetMinor,
                lifetimeBudgetMinor: c.lifetimeBudgetMinor,
                budgetLevel: c.budgetLevel,
                budgetKind: c.budgetKind,
                syncedAt,
              },
            });
          }
          // Yaş kesmesi durdurulmuşları getirmez — yalnızca canlı görünenler
          // kaybolursa tombstone (eski PAUSED satırları silinmiş sayma).
          await prisma.metaCampaign.updateMany({
            where: {
              tenantId: tenant.id,
              campaignId: { notIn: campaigns.map((c) => c.campaignId) },
              effectiveStatus: {
                in: [
                  "ACTIVE",
                  "PENDING_REVIEW",
                  "PREAPPROVED",
                  "PENDING_BILLING_INFO",
                  "IN_PROCESS",
                  "WITH_ISSUES",
                ],
              },
            },
            data: { effectiveStatus: "DELETED", syncedAt },
          });

          const adsets = await fetchMetaAdSetStructure({ metaAccountId });
          const structureToday = istanbulYmd(syncedAt);
          for (const a of adsets) {
            const prevSet = await prisma.metaAdSet.findUnique({
              where: {
                tenantId_adsetId: { tenantId: tenant.id, adsetId: a.adsetId },
              },
              select: {
                optimizationGoal: true,
                destinationType: true,
                dailyBudgetMinor: true,
                lifetimeBudgetMinor: true,
              },
            });
            const nextStruct = normalizeAdSetStructureIdentity({
              optimizationGoal: a.optimizationGoal,
              destinationType: a.destinationType,
              dailyBudgetMinor: a.dailyBudgetMinor,
              lifetimeBudgetMinor: a.lifetimeBudgetMinor,
            });
            await prisma.metaAdSet.upsert({
              where: {
                tenantId_adsetId: { tenantId: tenant.id, adsetId: a.adsetId },
              },
              update: {
                metaAccountId,
                adsetName: a.adsetName,
                campaignId: a.campaignId,
                campaignName: a.campaignName,
                status: a.status,
                effectiveStatus: a.effectiveStatus,
                dailyBudgetMinor: a.dailyBudgetMinor,
                lifetimeBudgetMinor: a.lifetimeBudgetMinor,
                budgetKind: a.budgetKind,
                optimizationGoal: a.optimizationGoal,
                destinationType: a.destinationType,
                updatedTime: parseMetaUpdatedTime(a.updatedTime) ?? undefined,
                syncedAt,
              },
              create: {
                tenantId: tenant.id,
                metaAccountId,
                adsetId: a.adsetId,
                adsetName: a.adsetName,
                campaignId: a.campaignId,
                campaignName: a.campaignName,
                status: a.status,
                effectiveStatus: a.effectiveStatus,
                dailyBudgetMinor: a.dailyBudgetMinor,
                lifetimeBudgetMinor: a.lifetimeBudgetMinor,
                budgetKind: a.budgetKind,
                optimizationGoal: a.optimizationGoal,
                destinationType: a.destinationType,
                updatedTime: parseMetaUpdatedTime(a.updatedTime),
                syncedAt,
              },
            });

            if (!hasAdSetStructureIdentity(nextStruct)) continue;
            const openSet = await prisma.metaAdSetPeriod.findFirst({
              where: {
                tenantId: tenant.id,
                adsetId: a.adsetId,
                validTo: null,
              },
              orderBy: { validFrom: "desc" },
            });
            const baseline = openSet
              ? normalizeAdSetStructureIdentity({
                  optimizationGoal: openSet.optimizationGoal,
                  destinationType: openSet.destinationType,
                  dailyBudgetMinor: openSet.dailyBudgetMinor,
                  lifetimeBudgetMinor: openSet.lifetimeBudgetMinor,
                })
              : prevSet
                ? normalizeAdSetStructureIdentity({
                    optimizationGoal: prevSet.optimizationGoal,
                    destinationType: prevSet.destinationType,
                    dailyBudgetMinor: prevSet.dailyBudgetMinor,
                    lifetimeBudgetMinor: prevSet.lifetimeBudgetMinor,
                  })
                : null;
            const setPlan = planAdSetPeriodUpdate({
              todayYmd: structureToday,
              previous: baseline,
              next: nextStruct,
              hasOpenPeriod: Boolean(openSet),
            });
            if (openSet && !setPlan.openFrom) {
              if (
                openSet.optimizationGoal !== nextStruct.optimizationGoal ||
                openSet.destinationType !== nextStruct.destinationType ||
                openSet.dailyBudgetMinor !== nextStruct.dailyBudgetMinor ||
                openSet.lifetimeBudgetMinor !== nextStruct.lifetimeBudgetMinor
              ) {
                await prisma.metaAdSetPeriod.update({
                  where: { id: openSet.id },
                  data: {
                    optimizationGoal:
                      nextStruct.optimizationGoal || openSet.optimizationGoal,
                    destinationType:
                      nextStruct.destinationType || openSet.destinationType,
                    dailyBudgetMinor:
                      nextStruct.dailyBudgetMinor || openSet.dailyBudgetMinor,
                    lifetimeBudgetMinor:
                      nextStruct.lifetimeBudgetMinor ||
                      openSet.lifetimeBudgetMinor,
                  },
                });
              }
            }
            if (setPlan.closeValidTo && openSet) {
              const openFromYmd = openSet.validFrom.toISOString().slice(0, 10);
              const validTo =
                setPlan.closeValidTo < openFromYmd
                  ? openFromYmd
                  : setPlan.closeValidTo;
              await prisma.metaAdSetPeriod.update({
                where: { id: openSet.id },
                data: { validTo: ymdToUtcDate(validTo) },
              });
            }
            if (setPlan.openFrom && setPlan.openIdentity) {
              const setSummary =
                baseline && hasAdSetStructureIdentity(baseline)
                  ? summarizeAdSetChange(baseline, setPlan.openIdentity)
                  : "";
              await prisma.metaAdSetPeriod.upsert({
                where: {
                  tenantId_adsetId_validFrom: {
                    tenantId: tenant.id,
                    adsetId: a.adsetId,
                    validFrom: ymdToUtcDate(setPlan.openFrom),
                  },
                },
                create: {
                  tenantId: tenant.id,
                  adsetId: a.adsetId,
                  optimizationGoal: setPlan.openIdentity.optimizationGoal,
                  destinationType: setPlan.openIdentity.destinationType,
                  dailyBudgetMinor: setPlan.openIdentity.dailyBudgetMinor,
                  lifetimeBudgetMinor: setPlan.openIdentity.lifetimeBudgetMinor,
                  validFrom: ymdToUtcDate(setPlan.openFrom),
                  validTo: null,
                  changeSummary: setSummary,
                  source: "sync",
                  detectedAt: syncedAt,
                },
                update: {
                  optimizationGoal: setPlan.openIdentity.optimizationGoal,
                  destinationType: setPlan.openIdentity.destinationType,
                  dailyBudgetMinor: setPlan.openIdentity.dailyBudgetMinor,
                  lifetimeBudgetMinor: setPlan.openIdentity.lifetimeBudgetMinor,
                  validTo: null,
                  changeSummary: setSummary || undefined,
                  source: "sync",
                  detectedAt: syncedAt,
                },
              });
            }
          }
          await prisma.metaAdSet.updateMany({
            where: {
              tenantId: tenant.id,
              adsetId: { notIn: adsets.map((a) => a.adsetId) },
              effectiveStatus: {
                in: [
                  "ACTIVE",
                  "PENDING_REVIEW",
                  "PREAPPROVED",
                  "PENDING_BILLING_INFO",
                  "IN_PROCESS",
                  "WITH_ISSUES",
                ],
              },
            },
            data: { effectiveStatus: "DELETED", syncedAt },
          });

          return { campaigns: campaigns.length, adsets: adsets.length };
        },
      );
      services.metaStructure = metaStructure.ok
        ? { ok: true }
        : { ok: false, error: metaStructure.error };

      const metaCreatives = await runSynced(
        {
          tenantId: tenant.id,
          provider: "meta",
          service: "ads",
          objective: "creatives",
        },
        async () => {
          if (!metaAccountId) {
            throw new Error(
              "metaAccountId yok — reklam/kreatif çekilemedi, 0 yazılmadı.",
            );
          }
          const creatives = await fetchMetaAdsWithCreatives({
            metaAccountId,
          });
          const syncedAt = new Date();
          const todayYmd = istanbulYmd(syncedAt);
          // META_AD_QUERY: ALL — sync yazar; okuyan ekranlar kendi filtresini uygular.
          for (const ad of creatives) {
            const prev = await prisma.metaAd.findUnique({
              where: {
                tenantId_adId: { tenantId: tenant.id, adId: ad.adId },
              },
              select: {
                thumbnailUrl: true,
                imageUrl: true,
                permalinkUrl: true,
                linkUrl: true,
                urlTags: true,
                objectType: true,
                creativeId: true,
                imageHash: true,
                effectiveObjectStoryId: true,
              },
            });
            const keepMedia = !(ad.thumbnailUrl || ad.imageUrl);
            // PAUSED sync medya çekmezse boş sinyalle eski kimliği ezme.
            const resolvedIdentity = normalizeCreativeIdentity({
              creativeId: ad.creativeId || prev?.creativeId || "",
              imageHash:
                ad.imageHash || (keepMedia ? prev?.imageHash : "") || "",
              effectiveObjectStoryId:
                ad.effectiveObjectStoryId ||
                (keepMedia ? prev?.effectiveObjectStoryId : "") ||
                "",
            });
            await prisma.metaAd.upsert({
              where: {
                tenantId_adId: { tenantId: tenant.id, adId: ad.adId },
              },
              update: {
                adName: ad.adName,
                adsetId: ad.adsetId,
                adsetName: ad.adsetName,
                campaignId: ad.campaignId,
                campaignName: ad.campaignName,
                status: ad.status,
                effectiveStatus: ad.effectiveStatus,
                creativeId: resolvedIdentity.creativeId,
                imageHash: resolvedIdentity.imageHash,
                effectiveObjectStoryId: resolvedIdentity.effectiveObjectStoryId,
                thumbnailUrl: keepMedia
                  ? prev?.thumbnailUrl
                  : ad.thumbnailUrl,
                imageUrl: keepMedia ? prev?.imageUrl : ad.imageUrl,
                permalinkUrl: ad.permalinkUrl || prev?.permalinkUrl || null,
                linkUrl: ad.linkUrl || prev?.linkUrl || null,
                urlTags: ad.urlTags ?? prev?.urlTags ?? null,
                objectType: ad.objectType || prev?.objectType || null,
                updatedTime: parseMetaUpdatedTime(ad.updatedTime) ?? undefined,
                syncedAt,
              },
              create: {
                tenantId: tenant.id,
                adId: ad.adId,
                adName: ad.adName,
                adsetId: ad.adsetId,
                adsetName: ad.adsetName,
                campaignId: ad.campaignId,
                campaignName: ad.campaignName,
                status: ad.status,
                effectiveStatus: ad.effectiveStatus,
                creativeId: resolvedIdentity.creativeId,
                imageHash: resolvedIdentity.imageHash,
                effectiveObjectStoryId: resolvedIdentity.effectiveObjectStoryId,
                thumbnailUrl: ad.thumbnailUrl,
                imageUrl: ad.imageUrl,
                permalinkUrl: ad.permalinkUrl,
                linkUrl: ad.linkUrl,
                urlTags: ad.urlTags,
                objectType: ad.objectType,
                updatedTime: parseMetaUpdatedTime(ad.updatedTime),
                syncedAt,
              },
            });

            if (!hasCreativeIdentity(resolvedIdentity)) continue;

            const open = await prisma.metaAdCreativePeriod.findFirst({
              where: { tenantId: tenant.id, adId: ad.adId, validTo: null },
              orderBy: { validFrom: "desc" },
            });
            const baseline = open
              ? normalizeCreativeIdentity({
                  creativeId: open.creativeId,
                  imageHash: open.imageHash,
                  effectiveObjectStoryId: open.effectiveObjectStoryId,
                })
              : null;
            const plan = planCreativePeriodUpdate({
              todayYmd,
              previous: baseline,
              next: resolvedIdentity,
              hasOpenPeriod: Boolean(open),
            });

            if (open && !plan.openFrom) {
              // Aynı sürüm: boş kalan sinyal alanlarını doldur.
              if (
                open.creativeId !== resolvedIdentity.creativeId ||
                open.imageHash !== resolvedIdentity.imageHash ||
                open.effectiveObjectStoryId !==
                  resolvedIdentity.effectiveObjectStoryId
              ) {
                await prisma.metaAdCreativePeriod.update({
                  where: { id: open.id },
                  data: {
                    creativeId: resolvedIdentity.creativeId || open.creativeId,
                    imageHash: resolvedIdentity.imageHash || open.imageHash,
                    effectiveObjectStoryId:
                      resolvedIdentity.effectiveObjectStoryId ||
                      open.effectiveObjectStoryId,
                  },
                });
              }
            }

            if (plan.closeValidTo && open) {
              const openFromYmd = open.validFrom.toISOString().slice(0, 10);
              const validTo =
                plan.closeValidTo < openFromYmd
                  ? openFromYmd
                  : plan.closeValidTo;
              await prisma.metaAdCreativePeriod.update({
                where: { id: open.id },
                data: { validTo: ymdToUtcDate(validTo) },
              });
            }

            if (plan.openFrom && plan.openIdentity) {
              const creativeSummary =
                baseline && hasCreativeIdentity(baseline)
                  ? summarizeCreativeChange(baseline, plan.openIdentity)
                  : "";
              await prisma.metaAdCreativePeriod.upsert({
                where: {
                  tenantId_adId_validFrom: {
                    tenantId: tenant.id,
                    adId: ad.adId,
                    validFrom: ymdToUtcDate(plan.openFrom),
                  },
                },
                create: {
                  tenantId: tenant.id,
                  adId: ad.adId,
                  creativeId: plan.openIdentity.creativeId,
                  imageHash: plan.openIdentity.imageHash,
                  effectiveObjectStoryId:
                    plan.openIdentity.effectiveObjectStoryId,
                  validFrom: ymdToUtcDate(plan.openFrom),
                  validTo: null,
                  changeSummary: creativeSummary,
                  source: "sync",
                  detectedAt: syncedAt,
                },
                update: {
                  creativeId: plan.openIdentity.creativeId,
                  imageHash: plan.openIdentity.imageHash,
                  effectiveObjectStoryId:
                    plan.openIdentity.effectiveObjectStoryId,
                  validTo: null,
                  changeSummary: creativeSummary || undefined,
                  source: "sync",
                  detectedAt: syncedAt,
                },
              });
            }
          }
          // Yaş kesmesi PAUSED’ı getirmez; yalnızca önce ACTIVE olanlar tombstone.
          await prisma.metaAd.updateMany({
            where: {
              tenantId: tenant.id,
              adId: { notIn: creatives.map((ad) => ad.adId) },
              effectiveStatus: {
                in: [
                  "ACTIVE",
                  "PENDING_REVIEW",
                  "PREAPPROVED",
                  "PENDING_BILLING_INFO",
                  "IN_PROCESS",
                  "WITH_ISSUES",
                ],
              },
            },
            data: { effectiveStatus: "DELETED", syncedAt },
          });
          // Ek veri: görsel arşivi hatası reklam senkronunu düşürmez.
          try {
            await archiveActiveCreatives(tenant.id, creatives, syncedAt);
          } catch (err) {
            console.warn(
              `Kreatif arşivi (${tenant.slug}):`,
              err instanceof Error ? err.message : err,
            );
          }
          return { creatives: creatives.length };
        },
      );
      services.metaAds = metaCreatives.ok
        ? { ok: true }
        : { ok: false, error: metaCreatives.error };
    }

    // --- Meta insights (paid only) ---
    if (doMeta && !off.has("meta")) {
      const meta = await runSynced(
        {
          tenantId: tenant.id,
          provider: "meta",
          service: "insights",
          objective: "campaign_daily",
        },
        async () => {
          if (!metaAccountId) {
            throw new Error(
              "metaAccountId yok — meta-ad-account-map / Tenant eksik (0 yazılmadı).",
            );
          }
          // Hesap saat dilimi İstanbul'dan ilerideyse "bugün" bir gün sonra olabilir.
          const metaTo = maxYmd(metaRange.to, ymdInTimeZone(tenant.timezone));
          const rows = await fetchMetaCampaignInsights({
            metaAccountId,
            from: metaRange.from,
            to: metaTo,
            tenantType: tenant.type as TenantType,
          });

          // Pencereyi komple değiştir: upsert'te Meta'nın artık döndürmediği
          // satırlar (objective değişimi, silinen kampanya) kalıp çift sayıyordu.
          const metaWindow = {
            gte: ymdToUtcDate(metaRange.from),
            lte: ymdToUtcDate(metaTo),
          };
          await prisma.$transaction([
            prisma.metaInsight.deleteMany({
              where: { tenantId: tenant.id, date: metaWindow },
            }),
            ...chunk(rows, 1000).map((part) =>
              prisma.metaInsight.createMany({
                skipDuplicates: true,
                data: part.map((row) => ({
                  tenantId: tenant.id,
                  date: ymdToUtcDate(row.date),
                  campaignId: row.campaignId,
                  campaignName: row.campaignName,
                  objective: row.objective || "unknown",
                  spend: row.spend,
                  impressions: row.impressions,
                  reach: row.reach,
                  frequency: row.frequency,
                  clicks: row.clicks,
                  ctr: row.ctr,
                  cpc: row.cpc,
                  actions: row.actions as Prisma.InputJsonValue,
                  actionValues: row.actionValues as Prisma.InputJsonValue,
                  conversions: row.conversions,
                  convValue: row.convValue,
                  cpa: row.cpa,
                  roas: row.roas,
                  cpaOrigin: "derived" as const,
                  roasOrigin: "derived" as const,
                })),
              }),
            ),
            // Eski toplu Meta dönüşüm satırları — türler artık MetaInsight.actions'tan.
            prisma.conversion.deleteMany({
              where: { tenantId: tenant.id, source: "Meta Ads" },
            }),
          ]);

          return rows.length;
        },
      );
      services.meta = meta.ok ? { ok: true } : { ok: false, error: meta.error };

      if (extras) {
      const metaAdPerf = await runSynced(
        {
          tenantId: tenant.id,
          provider: "meta",
          service: "ad_insights",
          objective: "ad_daily",
        },
        async () => {
          if (!metaAccountId) {
            throw new Error(
              "metaAccountId yok — reklam insights çekilemedi, 0 yazılmadı.",
            );
          }

          const adRange = await adLevelRangeFor(tenant.id, adLevel, isDaily);
          const adRows = await fetchMetaAdInsights({
            metaAccountId,
            from: adRange.from,
            to: adRange.to,
            tenantType: tenant.type as TenantType,
          });

          for (const row of adRows) {
            await prisma.metaAdInsight.upsert({
              where: {
                tenantId_date_adId: {
                  tenantId: tenant.id,
                  date: new Date(row.date),
                  adId: row.adId,
                },
              },
              update: {
                adName: row.adName,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                adsetId: row.adsetId,
                adsetName: row.adsetName,
                spend: row.spend,
                impressions: row.impressions,
                reach: row.reach,
                clicks: row.clicks,
                ctr: row.ctr,
                cpc: row.cpc,
                actions: row.actions as Prisma.InputJsonValue,
                actionValues: row.actionValues as Prisma.InputJsonValue,
                conversions: row.conversions,
                convValue: row.convValue,
                cpa: row.cpa,
                roas: row.roas,
              },
              create: {
                tenantId: tenant.id,
                date: new Date(row.date),
                adId: row.adId,
                adName: row.adName,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                adsetId: row.adsetId,
                adsetName: row.adsetName,
                spend: row.spend,
                impressions: row.impressions,
                reach: row.reach,
                clicks: row.clicks,
                ctr: row.ctr,
                cpc: row.cpc,
                actions: row.actions as Prisma.InputJsonValue,
                actionValues: row.actionValues as Prisma.InputJsonValue,
                conversions: row.conversions,
                convValue: row.convValue,
                cpa: row.cpa,
                roas: row.roas,
              },
            });
          }

          const adsetRows = await fetchMetaAdsetInsights({
            metaAccountId,
            from: adRange.from,
            to: adRange.to,
            tenantType: tenant.type as TenantType,
          });
          for (const row of adsetRows) {
            await prisma.metaAdsetInsight.upsert({
              where: {
                tenantId_date_adsetId: {
                  tenantId: tenant.id,
                  date: new Date(row.date),
                  adsetId: row.adsetId,
                },
              },
              update: {
                adsetName: row.adsetName,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                spend: row.spend,
                impressions: row.impressions,
                reach: row.reach,
                clicks: row.clicks,
                ctr: row.ctr,
                cpc: row.cpc,
                actions: row.actions as Prisma.InputJsonValue,
                actionValues: row.actionValues as Prisma.InputJsonValue,
                conversions: row.conversions,
                convValue: row.convValue,
                cpa: row.cpa,
                roas: row.roas,
              },
              create: {
                tenantId: tenant.id,
                date: new Date(row.date),
                adsetId: row.adsetId,
                adsetName: row.adsetName,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                spend: row.spend,
                impressions: row.impressions,
                reach: row.reach,
                clicks: row.clicks,
                ctr: row.ctr,
                cpc: row.cpc,
                actions: row.actions as Prisma.InputJsonValue,
                actionValues: row.actionValues as Prisma.InputJsonValue,
                conversions: row.conversions,
                convValue: row.convValue,
                cpa: row.cpa,
                roas: row.roas,
              },
            });
          }

          const breakdownRows = await fetchMetaBreakdownInsights({
            metaAccountId,
            from: adRange.from,
            to: adRange.to,
            tenantType: tenant.type as TenantType,
          });
          for (const row of breakdownRows) {
            await prisma.metaBreakdownInsight.upsert({
              where: {
                tenantId_date_breakdown_key: {
                  tenantId: tenant.id,
                  date: new Date(row.date),
                  breakdown: row.breakdown,
                  key: row.key,
                },
              },
              update: {
                spend: row.spend,
                impressions: row.impressions,
                reach: row.reach,
                clicks: row.clicks,
                conversions: row.conversions,
                convValue: row.convValue,
              },
              create: {
                tenantId: tenant.id,
                date: new Date(row.date),
                breakdown: row.breakdown,
                key: row.key,
                spend: row.spend,
                impressions: row.impressions,
                reach: row.reach,
                clicks: row.clicks,
                conversions: row.conversions,
                convValue: row.convValue,
              },
            });
          }

          // Reklam seti düzeyinde kırılım (kontrol ekranındaki reklam seti filtresi).
          // Ek veri: hata reklam / set / hesap kırılımı yazımını geri almaz.
          let adsetBreakdowns = 0;
          try {
            const adsetBd = await fetchMetaAdsetBreakdownInsights({
              metaAccountId,
              from: adRange.from,
              to: adRange.to,
              tenantType: tenant.type as TenantType,
            });
            const bdRows = adsetBd.rows.filter((r) => r.adsetId);
            if (adsetBd.okKinds.length > 0) {
              // Pencereyi yalnızca eksiksiz dönen kırılımlar için yenile.
              await prisma.$transaction([
                prisma.metaAdsetBreakdownInsight.deleteMany({
                  where: {
                    tenantId: tenant.id,
                    breakdown: { in: [...adsetBd.okKinds] },
                    date: {
                      gte: ymdToUtcDate(adRange.from),
                      lte: ymdToUtcDate(adRange.to),
                    },
                  },
                }),
                ...chunk(bdRows, 1000).map((part) =>
                  prisma.metaAdsetBreakdownInsight.createMany({
                    skipDuplicates: true,
                    data: part.map((row) => ({
                      tenantId: tenant.id,
                      date: ymdToUtcDate(row.date),
                      adsetId: row.adsetId,
                      breakdown: row.breakdown,
                      key: row.key,
                      spend: row.spend,
                      impressions: row.impressions,
                      reach: row.reach,
                      clicks: row.clicks,
                      linkClicks: row.linkClicks,
                      lpv: row.lpv,
                      conversions: row.conversions,
                      convValue: row.convValue,
                    })),
                  }),
                ),
              ]);
              adsetBreakdowns = bdRows.length;
            }
          } catch (err) {
            console.warn(
              `Meta adset breakdown yazımı (${tenant.slug}):`,
              err instanceof Error ? err.message : err,
            );
          }

          try {
            await pinTopCreatives({ id: tenant.id, metaAccountId });
          } catch (err) {
            console.warn(
              `En iyi kreatifler (${tenant.slug}):`,
              err instanceof Error ? err.message : err,
            );
          }

          return {
            insights: adRows.length,
            adsets: adsetRows.length,
            breakdowns: breakdownRows.length,
            adsetBreakdowns,
          };
        },
      );
      services.metaAdInsights = metaAdPerf.ok
        ? { ok: true }
        : { ok: false, error: metaAdPerf.error };

      }
    }

    if (doGoogle) {
      // --- Google Ads ---
      if (off.has("google_ads")) {
        // Platform bu markada kullanılmıyor.
      } else if (!adsCustomerId) {
        await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "ads",
            objective: "campaign_daily",
          },
          async () => {
            throw new Error(
              "adsCustomerId yok — google-ads-customer-map / TenantMapping eksik (0 yazılmadı).",
            );
          },
        );
        services.ads = { ok: false, error: "adsCustomerId eksik" };
      } else {
        const ads = await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "ads",
            objective: "campaign_daily",
          },
          async () => {
            async function persistAds(customerId: string) {
              // segments.date hesabın saat dilimindedir — kaydet, panel uyarsın.
              const adsTz = await fetchAdsCustomerTimeZone(customerId).catch(
                () => null,
              );
              if (adsTz && adsTz !== tenant.mapping?.adsTimezone) {
                await prisma.tenantMapping.upsert({
                  where: { tenantId: tenant.id },
                  update: { adsTimezone: adsTz },
                  create: { tenantId: tenant.id, adsTimezone: adsTz },
                });
              }
              const googleTo = maxYmd(googleRange.to, ymdInTimeZone(adsTz));

              const { campaigns: rows, conversions } =
                await fetchGoogleAdsCampaignMetrics({
                  customerId,
                  from: googleRange.from,
                  to: googleTo,
                  tenantType: tenant.type as TenantType,
                });

              const googleWindow = {
                gte: ymdToUtcDate(googleRange.from),
                lte: ymdToUtcDate(googleTo),
              };

              // Dönüşüm aksiyonu × gün (kampanyalar toplanır).
              const convByDayName = new Map<
                string,
                {
                  date: string;
                  name: string;
                  category: string | null;
                  counted: boolean;
                  count: number;
                  value: number;
                }
              >();
              for (const c of conversions) {
                const key = `${c.date}|${c.name}`;
                const prev = convByDayName.get(key) ?? {
                  date: c.date,
                  name: c.name,
                  category: c.category,
                  counted: c.counted,
                  count: 0,
                  value: 0,
                };
                prev.count += c.conv;
                prev.value += c.convValue;
                convByDayName.set(key, prev);
              }
              const names = new Set(
                [...convByDayName.values()].map((c) => c.name),
              );
              const lowerCount = new Map<string, number>();
              for (const n of names) {
                const k = n.toLowerCase();
                lowerCount.set(k, (lowerCount.get(k) ?? 0) + 1);
              }

              await prisma.$transaction([
                prisma.googleAdsMetric.deleteMany({
                  where: { tenantId: tenant.id, date: googleWindow },
                }),
                ...chunk(rows, 1000).map((part) =>
                  prisma.googleAdsMetric.createMany({
                    skipDuplicates: true,
                    data: part.map((row) => ({
                      tenantId: tenant.id,
                      date: ymdToUtcDate(row.date),
                      campaignId: row.campaignId,
                      campaignName: row.campaign,
                      cost: row.spend,
                      impressions: row.impr,
                      clicks: row.clicks,
                      conversions: row.conv,
                      convValue: row.convValue,
                      allConversions: row.allConv,
                      cpa: row.conv > 0 ? row.spend / row.conv : null,
                      roas: row.spend > 0 ? row.convValue / row.spend : null,
                      cpaOrigin: "derived" as const,
                      roasOrigin: "derived" as const,
                    })),
                  }),
                ),
                prisma.conversion.deleteMany({
                  where: {
                    tenantId: tenant.id,
                    source: "Google Ads",
                    date: googleWindow,
                  },
                }),
                ...chunk([...convByDayName.values()], 1000).map((part) =>
                  prisma.conversion.createMany({
                    data: part.map((c) => ({
                      tenantId: tenant.id,
                      date: ymdToUtcDate(c.date),
                      name: c.name,
                      source: "Google Ads",
                      primary: c.counted,
                      count: c.count,
                      value: c.value,
                      category: c.category,
                      kind: classifyConversionAction(c.name, c.category),
                      // Aynı ad farklı büyük/küçük harfle ya da GA4 içe aktarımı
                      // (Ads etiketiyle aynı işlemi ikinci kez sayabilir).
                      dupeFlag:
                        (lowerCount.get(c.name.toLowerCase()) ?? 0) > 1 ||
                        /ga4|import/i.test(c.name),
                    })),
                  }),
                ),
              ]);

              return rows.length;
            }

            try {
              return await persistAds(adsCustomerId);
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              const mapId = adsCustomerIdFromCodeMap(tenant);
              const notFound = /CUSTOMER_NOT_FOUND|No customer found/i.test(
                msg,
              );
              if (!notFound || !mapId || mapId === adsCustomerId) throw err;

              await prisma.tenantMapping.upsert({
                where: { tenantId: tenant.id },
                update: { adsCustomerId: mapId },
                create: {
                  tenantId: tenant.id,
                  adsCustomerId: mapId,
                },
              });
              return await persistAds(mapId);
            }
          },
        );
        services.ads = ads.ok ? { ok: true } : { ok: false, error: ads.error };

      }

      // --- GA4 (persist, günlük satırlar) ---
      const ga4PropertyId = resolveGa4PropertyId(tenant);
      if (off.has("ga4")) {
        // Platform bu markada kullanılmıyor.
      } else if (!ga4PropertyId) {
        await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "ga4",
            objective: "overview",
          },
          async () => {
            throw new Error("ga4PropertyId yok — map / Ayarlar eksik.");
          },
        );
        services.ga4 = { ok: false, error: "ga4PropertyId eksik" };
      } else {
        const ga4 = await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "ga4",
            objective: "overview",
          },
          async () => {
            // Günlük satırlar: dönem filtresi DB'de toplanır. Günlük modda son
            // 3 gün (GA4 verisi ~48 saatte kesinleşir).
            const ga4Range = isDaily
              ? { from: addDaysYmd(googleRange.to, -3), to: googleRange.to }
              : googleRange;
            const daily = await fetchGa4Daily({
              propertyId: ga4PropertyId,
              from: ga4Range.from,
              to: ga4Range.to,
              ecommerce: tenant.type === "ecommerce",
            });

            await prisma.$transaction([
              prisma.ga4Metric.deleteMany({
                where: {
                  tenantId: tenant.id,
                  date: {
                    gte: ymdToUtcDate(ga4Range.from),
                    lte: ymdToUtcDate(ga4Range.to),
                  },
                },
              }),
              ...chunk(daily.overview, 1000).map((part) =>
                prisma.ga4Metric.createMany({
                  skipDuplicates: true,
                  data: part.map((o) => ({
                    tenantId: tenant.id,
                    date: ymdToUtcDate(o.date),
                    dimensionType: "overview",
                    dimensionValue: "",
                    totalUsers: o.totalUsers,
                    sessions: o.sessions,
                    averageSessionDuration: o.averageSessionDuration,
                    bounceRate: o.bounceRate,
                    screenPageViewsPerSession: o.screenPageViewsPerSession,
                    sessionConversionRate: o.sessionKeyEventRate,
                    purchaseRevenue: o.purchaseRevenue,
                    transactions: o.transactions,
                    ecommercePurchases: o.ecommercePurchases,
                  })),
                }),
              ),
              ...chunk(daily.channels, 1000).map((part) =>
                prisma.ga4Metric.createMany({
                  skipDuplicates: true,
                  data: part.map((c) => ({
                    tenantId: tenant.id,
                    date: ymdToUtcDate(c.date),
                    dimensionType: "channel",
                    dimensionValue: c.channel.slice(0, 500),
                    sessions: c.sessions,
                    totalUsers: c.users,
                    keyEvents: c.keyEvents,
                    sessionConversionRate:
                      c.sessions > 0 ? c.keyEvents / c.sessions : null,
                  })),
                }),
              ),
            ]);

            return daily.overview.length;
          },
        );
        services.ga4 = ga4.ok ? { ok: true } : { ok: false, error: ga4.error };
      }

      if (extras) {

      // --- GTM ---
      const gtmRef = resolveGtmApiRef(tenant);
      if (off.has("gtm")) {
        // Platform bu markada kullanılmıyor.
      } else if (!gtmRef) {
        await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "gtm",
            objective: "config",
          },
          async () => {
            throw new Error("GTM container yok — map / Ayarlar eksik.");
          },
        );
        services.gtm = { ok: false, error: "GTM container eksik" };
      } else {
        const gtm = await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "gtm",
            objective: "config",
          },
          async () => {
            const { snapshot, path } = await fetchGtmSnapshotResolved(gtmRef);
            // Public ID tarama kotasını kesmek için numeric path’i DB’ye yaz.
            const numeric = `${path.accountId}/${path.containerId}`;
            if (tenant.mapping?.gtmContainerId !== numeric) {
              await prisma.tenantMapping.upsert({
                where: { tenantId: tenant.id },
                update: { gtmContainerId: numeric },
                create: {
                  tenantId: tenant.id,
                  gtmContainerId: numeric,
                },
              });
            }
            return snapshot.tags.length;
          },
        );
        services.gtm = gtm.ok ? { ok: true } : { ok: false, error: gtm.error };
      }

      // --- Search Console ---
      if (!off.has("gsc") && mapping?.gscSiteUrl) {
        const gsc = await runSynced(
          {
            tenantId: tenant.id,
            provider: "google",
            service: "gsc",
            objective: "query",
          },
          () =>
            fetchSearchConsoleQuery({
              siteUrl: mapping.gscSiteUrl!,
              from,
              to,
            }),
        );
        services.gsc = gsc.ok ? { ok: true } : { ok: false, error: gsc.error };
      }

      // --- Merchant (ecommerce only) ---
      if (tenant.type === "ecommerce" && mapping?.merchantId) {
        if (isPlaceholderMerchantId(mapping.merchantId)) {
          await prisma.tenantMapping.update({
            where: { tenantId: tenant.id },
            data: { merchantId: null },
          });
          // Skip API — mock/non-numeric ID; gerçek Merchant Center ID Ayarlar’dan.
        } else {
          const merch = await runSynced(
            {
              tenantId: tenant.id,
              provider: "google",
              service: "merchant",
              objective: "product_status",
            },
            () =>
              fetchMerchantProductIssues({ merchantId: mapping.merchantId! }),
          );
          services.merchant = merch.ok
            ? { ok: true }
            : { ok: false, error: merch.error };
        }
      }
      }
    }

    // --- Site tag verify (Playwright) — optional / single-tenant ---
    if (doSiteVerify && tenant.website) {
      try {
        const site = await verifyTenantSite({ tenantId: tenant.id });
        services.site_verify = {
          ok: site.status === "pass" || site.status === "partial",
          error:
            site.status === "fail" ||
            site.status === "error" ||
            site.status === "unknown"
              ? site.summary
              : undefined,
        };
      } catch (err) {
        services.site_verify = {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    await evaluateTenantAlerts(tenant.id);
    if (extras) {
      // Kurulum kontrolü (UTM, Pixel/CAPI, GA4 key event, Ads dönüşüm) — asla fırlatmaz.
      await runSetupChecks(tenant.id).catch((err) =>
        console.error("[setup-checks]", tenant.slug, err),
      );
    }
    summary.push({ slug: tenant.slug, services });
  }

  return { provision, tenants: summary };
}
