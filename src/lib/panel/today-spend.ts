/**
 * Bugünün harcaması: saatlik senkron günlük tablodan daha tazedir. Marka kartı,
 * tablo ve marka detayı aynı kuralı kullanır ki üç yerde aynı tutar görünsün.
 */
import type { Provider } from "@prisma/client";
import { prisma } from "@/lib/db";
// Hook değil — rules-of-hooks yanlış alarmını önlemek için takma ad.
import { useMockPanelData as isMockPanelData } from "@/lib/integrations/tokens";
import { istanbulYmd, ymdInTimeZone, ymdToUtcDate } from "@/lib/date/tr";

export type ProviderSpend = Partial<Record<Provider, number>>;

/**
 * Hesabın raporlama gününde bugün: Meta marka saat diliminde, Google Ads hesap
 * saat diliminde. Saatlik satırlar bu tarihe yazılır.
 */
export function accountToday(
  tenant: { timezone: string; mapping?: { adsTimezone?: string | null } | null },
  provider: Provider,
  now: Date = new Date(),
): string {
  return ymdInTimeZone(
    provider === "google" ? (tenant.mapping?.adsTimezone ?? tenant.timezone) : tenant.timezone,
    now,
  );
}

/**
 * Saatlik verisi bugün için geçerli sağlayıcılar. Hesabın günü İstanbul'dan
 * farklıysa saatlik satırlar başka tarihe yazılır; o sağlayıcı günlük tablodan okunur.
 */
export function freshHourlyProviders(
  tenant: {
    timezone: string;
    mapping?: { adsTimezone?: string | null } | null;
    syncJobs: Array<{ provider: Provider; service: string; lastSuccessAt: Date | null }>;
  },
  today: string,
  now: Date = new Date(),
): Set<Provider> {
  const todayStart = Date.parse(`${today}T00:00:00+03:00`);
  return new Set(
    tenant.syncJobs
      .filter(
        (j) =>
          j.service === "hourly" &&
          j.lastSuccessAt != null &&
          j.lastSuccessAt.getTime() >= todayStart &&
          accountToday(tenant, j.provider, now) === today,
      )
      .map((j) => j.provider),
  );
}

const DAILY_SERVICE: Record<Provider, string> = { meta: "insights", google: "ads" };

export type SpendJob = {
  provider: Provider;
  service: string;
  status: string;
  lastSuccessAt: Date | string | null;
};

/** Günlük harcamanın son başarılı çekim günü (İstanbul); hiç çekilmediyse null. */
export function spendSyncedThrough(jobs: SpendJob[], provider: Provider): string | null {
  const days = jobs
    .filter((j) => j.provider === provider && j.service === DAILY_SERVICE[provider] && j.lastSuccessAt)
    .map((j) => istanbulYmd(new Date(j.lastSuccessAt!)));
  return days.sort().at(-1) ?? null;
}

/** Satır yoksa tutar ancak son çekim başarılıysa gerçek sıfırdır; değilse "veri yok". */
export function isSpendKnown(
  jobs: SpendJob[],
  provider: Provider,
  opts: { hasRows: boolean; hasHourly: boolean },
): boolean {
  return (
    opts.hasRows ||
    opts.hasHourly ||
    jobs.some(
      (j) =>
        j.provider === provider &&
        j.service === DAILY_SERVICE[provider] &&
        j.lastSuccessAt != null &&
        j.status !== "error",
    )
  );
}

/** Marka başına bugünün saatlik toplamı; yalnız verisi geçerli sağlayıcılar yer alır. */
export async function loadTodaySpend(
  tenantIds: string[],
  today: string,
): Promise<Map<string, ProviderSpend>> {
  if (tenantIds.length === 0 || isMockPanelData()) return new Map();
  const [tenants, sums] = await Promise.all([
    prisma.tenant.findMany({
      where: { id: { in: tenantIds } },
      select: {
        id: true,
        timezone: true,
        mapping: { select: { adsTimezone: true } },
        syncJobs: {
          where: { service: "hourly" },
          select: { provider: true, service: true, lastSuccessAt: true },
        },
      },
    }),
    prisma.hourlySpend.groupBy({
      by: ["tenantId", "provider"],
      where: { tenantId: { in: tenantIds }, date: ymdToUtcDate(today) },
      _sum: { spend: true },
    }),
  ]);
  return new Map(
    tenants.map((t) => {
      const out: ProviderSpend = {};
      for (const p of freshHourlyProviders(t, today)) {
        const row = sums.find((s) => s.tenantId === t.id && s.provider === p);
        out[p] = Number(row?._sum.spend ?? 0);
      }
      return [t.id, out];
    }),
  );
}
