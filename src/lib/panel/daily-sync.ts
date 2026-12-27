import { prisma } from "@/lib/db";
import { hasBrandLogo } from "@/lib/panel/brand-logos";
import { runAgencySync, type SyncSummary } from "@/lib/panel/sync";
import { runWithSyncContext } from "@/lib/panel/sync-context";
import { pruneSyncRuns, upsertSyncJob } from "@/lib/panel/sync-job";
import { syncEnvProblems } from "@/lib/integrations/tokens";
import { syncSocialInsights } from "@/lib/social-insights/sync";

const LOCK_SERVICE = "cron";
const LOCK_OBJECTIVE = "daily_sync";
const SLOT_MS = 3 * 60 * 60 * 1000;
const STALE_RUNNING_MS = 25 * 60 * 1000;

export async function listLogoTenants() {
  const tenants = await prisma.tenant.findMany({
    where: { visible: true },
    select: { id: true, slug: true, name: true, coverUrl: true },
  });
  return tenants
    .filter((t) =>
      hasBrandLogo({ slug: t.slug, name: t.name, coverUrl: t.coverUrl }),
    )
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

export type DailySyncResult = {
  skipped?: boolean;
  reason?: string;
  slugs?: string[];
  summary?: SyncSummary;
};

/**
 * Logolu görünür markalar — kısa pencereyle Meta + Google kampanya ve reklam
 * metrikleri, kreatifler, GA4, GTM, GSC. Tam 720g / BM provision
 * çekilmez.
 */
export async function runScheduledDailySync(): Promise<DailySyncResult> {
  const tenants = await listLogoTenants();
  if (tenants.length === 0) {
    return { skipped: true, reason: "Logolu görünür marka yok." };
  }

  const lockTenantId = tenants[0].id;
  const now = Date.now();

  const lock = await prisma.syncJob.findUnique({
    where: {
      tenantId_provider_service_objective: {
        tenantId: lockTenantId,
        provider: "meta",
        service: LOCK_SERVICE,
        objective: LOCK_OBJECTIVE,
      },
    },
  });

  if (
    lock?.status === "running" &&
    lock.updatedAt.getTime() > now - STALE_RUNNING_MS
  ) {
    return { skipped: true, reason: "Günlük sync zaten çalışıyor." };
  }
  if (lock?.lastSuccessAt && lock.lastSuccessAt.getTime() > now - SLOT_MS) {
    return { skipped: true, reason: "Bu slot zaten çekildi." };
  }

  // Otomatik çekim manuel ile aynı env'i görüyor mu? (yalnızca adlar kaydedilir)
  const envProblems = syncEnvProblems();
  if (envProblems.length) {
    console.warn("[daily sync] env:", envProblems.join(", "));
  }

  await upsertSyncJob({
    tenantId: lockTenantId,
    provider: "meta",
    service: LOCK_SERVICE,
    objective: LOCK_OBJECTIVE,
    status: "running",
    error: envProblems.length ? `Env: ${envProblems.join(", ")}` : null,
  });

  for (const t of tenants) {
    for (const provider of ["meta", "google"] as const) {
      await upsertSyncJob({
        tenantId: t.id,
        provider,
        service: "panel_sync",
        objective: "run",
        status: "running",
        error: null,
      });
    }
  }

  // Reklam çekimiyle yan yana; birinin hatası diğerini durdurmaz.
  const social = syncSocialInsights().catch((err) => console.error("[daily sync] hesap analizleri", err));

  try {
    const summary = await runWithSyncContext({ trigger: "cron" }, () =>
      runAgencySync({
        mode: "daily",
        logoOnly: true,
        providers: ["meta", "google"],
      }),
    );

    for (const t of tenants) {
      for (const provider of ["meta", "google"] as const) {
        const tenantSummary = summary.tenants.find((x) => x.slug === t.slug);
        const failed = tenantSummary
          ? Object.values(tenantSummary.services).some((s) => s && !s.ok)
          : false;
        const firstErr = tenantSummary
          ? Object.values(tenantSummary.services).find((s) => s && !s.ok)
              ?.error
          : null;
        await upsertSyncJob({
          tenantId: t.id,
          provider,
          service: "panel_sync",
          objective: "run",
          status: failed ? "error" : "success",
          error: failed ? firstErr || "kısmi hata" : null,
          markSuccess: !failed,
        });
      }
    }

    const failedSlugs = tenants
      .filter((t) => {
        const ts = summary.tenants.find((x) => x.slug === t.slug);
        return ts
          ? Object.values(ts.services).some((sv) => sv && !sv.ok)
          : false;
      })
      .map((t) => t.slug);
    await upsertSyncJob({
      tenantId: lockTenantId,
      provider: "meta",
      service: LOCK_SERVICE,
      objective: LOCK_OBJECTIVE,
      status: "success",
      // Hangi markada sorun olduğu + env notu Veri çekimi sayfasında görünsün.
      error:
        [
          envProblems.length ? `Env: ${envProblems.join(", ")}` : null,
          failedSlugs.length ? `Kısmi hata: ${failedSlugs.join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
      markSuccess: true,
    });

    await pruneSyncRuns().catch((err) =>
      console.error("[daily sync] SyncRun temizliği", err),
    );

    return { slugs: tenants.map((t) => t.slug), summary };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[daily sync]", message);
    const withEnv = envProblems.length
      ? `${message} (Env: ${envProblems.join(", ")})`
      : message;
    for (const t of tenants) {
      for (const provider of ["meta", "google"] as const) {
        await upsertSyncJob({
          tenantId: t.id,
          provider,
          service: "panel_sync",
          objective: "run",
          status: "error",
          error: withEnv,
        });
      }
    }
    await upsertSyncJob({
      tenantId: lockTenantId,
      provider: "meta",
      service: LOCK_SERVICE,
      objective: LOCK_OBJECTIVE,
      status: "error",
      error: withEnv,
    });
    throw err;
  } finally {
    await social;
  }
}
