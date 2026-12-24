/**
 * Marka kartı, tablo ve marka detayı aynı harcamayı göstermeli; sonuç veritabanı
 * oturumunun saat diliminden etkilenmemeli. Yalnız adı `brands_test` olan
 * veritabanında çalışır, aksi hâlde atlanır:
 * PANEL_DATA_MODE=live DATABASE_URL="postgresql://…/brands_test?options=-c%20timezone%3DEurope/Istanbul" npx vitest run src/lib/panel/brand-spend.integration.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { addDaysYmd, istanbulYmd, startOfIstanbulMonthYmd, ymdToUtcDate } from "@/lib/date/tr";
import { loadActiveCampaigns } from "./active-campaigns";
import { loadBrandDirectory, loadPlatformCampaigns } from "./brand-directory";
import { withTodaySpend } from "./brand-overview";
import { loadBrandTable } from "./brand-table";
import { getTenantBundle } from "./data";
import { loadTodaySpend } from "./today-spend";

const enabled = /\/brands_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
const access = { role: "admin" as const, tenantIds: [], hostSlug: "admin" };

describe.skipIf(!enabled)("marka harcaması ve kampanya durumu (postgres)", () => {
  const now = new Date();
  const today = istanbulYmd(now);
  const monthStart = startOfIstanbulMonthYmd(today);
  const days = [...new Set([monthStart, addDaysYmd(today, -1), today])].filter((d) => d >= monthStart);
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: { startsWith: "it-" } } });
    const make = async (slug: string, status: "success" | "error", adsTimezone: string | null = null) => {
      const t = await prisma.tenant.create({
        data: {
          slug,
          name: slug,
          type: "ecommerce",
          metaAccountId: `act_${slug.length}${Date.now() % 1e6}`,
          mapping: { create: { adsCustomerId: "1234567890", adsTimezone } },
          syncJobs: {
            create: (
              [
                ["meta", "insights", "default"],
                ["google", "ads", "campaign_daily"],
              ] as const
            ).map(([provider, service, objective]) => ({
              provider,
              service,
              objective,
              status,
              lastSuccessAt: status === "success" ? now : null,
            })),
          },
        },
      });
      ids[slug] = t.id;
      return t.id;
    };
    const full = await make("it-dolu", "success");
    await make("it-bos", "success");
    await make("it-hata", "error");
    // Ay sınırının iki yanı: önceki ayın son günü toplama girmemeli, ayın ilki girmeli.
    for (const date of [addDaysYmd(monthStart, -1), ...days]) {
      const common = { tenantId: full, date: ymdToUtcDate(date), impressions: 1000, clicks: 10 };
      await prisma.metaInsight.create({
        data: { ...common, campaignId: "11", campaignName: "Duran", objective: "", spend: 100, reach: 1, actions: {}, actionValues: {} },
      });
      await prisma.googleAdsMetric.create({
        data: { ...common, campaignId: "21", campaignName: "Arama", cost: 40 },
      });
    }
    await prisma.metaCampaign.createMany({
      data: [
        { tenantId: full, campaignId: "11", campaignName: "Duran", status: "PAUSED", effectiveStatus: "PAUSED", syncedAt: now },
        { tenantId: full, campaignId: "12", campaignName: "Yeni", status: "ACTIVE", effectiveStatus: "ACTIVE", syncedAt: now },
        {
          tenantId: full, campaignId: "13", campaignName: "Eski bilgi", status: "ACTIVE", effectiveStatus: "ACTIVE",
          syncedAt: new Date(now.getTime() - 72 * 3_600_000),
        },
      ],
    });
  });
  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: { startsWith: "it-" } } });
    await prisma.$disconnect();
  });

  const spends = async (slug: string) => {
    const [directory, table, bundle, hourly] = await Promise.all([
      loadBrandDirectory(access),
      loadBrandTable({ ...access, visible: true }),
      getTenantBundle(slug, { from: monthStart, to: today }),
      loadTodaySpend([ids[slug]], today),
    ]);
    const daily = withTodaySpend(bundle!.dailySpend, today, hourly.get(ids[slug]) ?? {});
    return {
      card: directory.rows.find((r) => r.slug === slug)!,
      table: table.rows.find((r) => r.slug === slug)!,
      detail: daily.reduce((s, d) => s + d.total, 0),
    };
  };

  it("ayın ilk günü dahil üç yerde aynı tutar", async () => {
    const s = await spends("it-dolu");
    const expected = days.length * 140;
    expect([s.card.spend, s.table.spent, s.detail]).toEqual([expected, expected, expected]);
    const active = await loadActiveCampaigns({ startDate: monthStart, endDate: today });
    expect(active.brands.find((b) => b.slug === "it-dolu")!.campaigns.find((c) => c.provider === "google")!.spendMonth).toBe(
      days.length * 40,
    );
  });

  it("bugünün saatlik verisi üç yerde aynı şekilde kullanılır", async () => {
    const tenantId = ids["it-dolu"];
    await prisma.syncJob.create({
      data: { tenantId, provider: "meta", service: "hourly", objective: "today", status: "success", lastSuccessAt: now },
    });
    await prisma.hourlySpend.createMany({
      data: [0, 1].map((hour) => ({ tenantId, provider: "meta" as const, date: ymdToUtcDate(today), hour, spend: 75 })),
    });
    const s = await spends("it-dolu");
    const expected = days.length * 140 + 50;
    expect([s.card.spend, s.table.spent, s.detail]).toEqual([expected, expected, expected]);
  });

  it("sıfır ile veri yok ayrılır", async () => {
    const zero = await spends("it-bos");
    expect(zero.card.spend).toBe(0);
    expect(zero.table.channels.meta.known).toBe(true);
    const failed = await spends("it-hata");
    expect(failed.card.spend).toBeNull();
    expect(failed.card.trend.every((v) => v === null)).toBe(true);
    expect(failed.table.channels.meta.known || failed.table.channels.google.known).toBe(false);
  });

  it("harcayan ama durdurulmuş kampanya aktif değildir; okunamayan durum bilinmiyordur", async () => {
    const tenantId = ids["it-dolu"];
    const before = (await loadPlatformCampaigns([tenantId])).get(tenantId)!;
    expect(before.list.map((c) => [c.id, c.state, c.delivering])).toEqual(
      expect.arrayContaining([["11", "stopped", true], ["12", "active", false], ["13", "unknown", false]]),
    );
    expect([before.known, before.unknown]).toEqual([["meta"], ["google"]]);

    await prisma.accountHealth.create({
      data: {
        tenantId, provider: "google", status: "ok", label: "Aktif", checkedAt: now,
        raw: { campaigns: [{ id: "21", name: "Arama", status: "ENABLED", primaryStatus: "ELIGIBLE" }] },
      },
    });
    const card = (await loadBrandDirectory(access)).rows.find((r) => r.slug === "it-dolu")!;
    expect(card.campaigns).toEqual({ active: 2, delivering: 1, known: ["meta", "google"], unknown: [] });
  });
});
