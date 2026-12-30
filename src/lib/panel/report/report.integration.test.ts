/**
 * Marka raporu veritabanından PDF'e (dışarı istek çıkmaz). Yalnız adı `brands_test`
 * olan, migration'ları uygulanmış veritabanında çalışır:
 * DATABASE_URL="postgresql://…/brands_test" npx vitest run src/lib/panel/report/report.integration.test.ts
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { ymdToUtcDate } from "@/lib/date/tr";
import { buildBrandReport } from "@/lib/panel/brand-report";
import { creativeImageUrl } from "@/lib/panel/creative-archive";
import { loadAdImages, loadReportSnapshot } from "./load";
import { reportAds } from "./model";

const enabled = /\/brands_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
const [A, B] = ["it-rapor-a", "it-rapor-b"];
const RANGE = { from: "2026-12-01", to: "2026-12-10" };

describe.skipIf(!enabled)("marka raporu (postgres)", () => {
  let a = "";
  let b = "";
  let imageId = "";

  beforeAll(async () => {
    vi.stubEnv("PANEL_DATA_MODE", "live");
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: "kapalı" } }, { status: 400 }));
    await prisma.tenant.deleteMany({ where: { slug: { in: [A, B] } } });
    a = (await prisma.tenant.create({ data: { slug: A, name: "Rapor A", type: "ecommerce", metaAccountId: "act_991" } })).id;
    b = (await prisma.tenant.create({ data: { slug: B, name: "Rapor B", type: "ecommerce", metaAccountId: "" } })).id;
    const date = ymdToUtcDate("2026-12-05");
    const actions = { purchase: 4, landing_page_view: 80, link_click: 100 };
    const common = { tenantId: a, date, campaignId: "c1", spend: 400, impressions: 5000, clicks: 120, actions, actionValues: { purchase: 2000 }, conversions: 4, convValue: 2000 };
    await prisma.metaInsight.create({ data: { ...common, campaignName: "Satış", objective: "OUTCOME_SALES" } });
    await prisma.metaAdInsight.create({ data: { ...common, campaignName: "Satış", adId: "ad1", adName: "Kış", adsetId: "s1", adsetName: "Set" } });
    await prisma.metaAdSet.create({ data: { tenantId: a, adsetId: "s1", campaignId: "c1", optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: "WEBSITE" } });
    await prisma.metaAd.create({ data: { tenantId: a, adId: "ad1", adName: "Kış", adsetId: "s1", campaignId: "c1", creativeId: "k1", imageHash: "h1", effectiveStatus: "PAUSED", permalinkUrl: "https://www.instagram.com/p/x/" } });
    const data = new Uint8Array(await sharp({ create: { width: 400, height: 500, channels: 3, background: "#aa3355" } }).webp().toBuffer());
    imageId = (await prisma.metaCreativeImage.create({ data: { tenantId: a, mediaKey: "h1", data, sizeBytes: data.length, lastSeenAt: new Date() } })).id;
  });
  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: { in: [A, B] } } });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await prisma.$disconnect();
  });

  it("durdurulan reklam görseli ve sonucuyla gelir", async () => {
    const ads = reportAds(await loadReportSnapshot(A, RANGE.from, RANGE.to));
    expect(ads).toMatchObject([{ name: "Kış", campaign: "Satış", type: "Satış", imageUrl: creativeImageUrl(imageId), metrics: [{ label: "Satış", value: "4" }, { value: "100 TL" }, { value: "400 TL" }, { value: "5,00x" }] }]);
    const [image] = await loadAdImages(a, [ads[0]!.imageUrl]);
    expect((await sharp(image!).metadata()).format).toBe("jpeg");
  });

  it("Meta hesabı olmayan markaya başka markanın reklamı ya da görseli girmez", async () => {
    expect(await loadReportSnapshot(B, RANGE.from, RANGE.to)).toBeNull();
    expect(await loadAdImages(b, [creativeImageUrl(imageId)])).toEqual([null]);
  });

  it("PDF uçtan uca üretilir; harcaması olmayan markada da çıkar", async () => {
    const full = await buildBrandReport({ slug: A, ...RANGE, comment: "Not" });
    expect((await PDFDocument.load(full.pdf)).getPageCount()).toBe(3);
    expect(full.summaryText).toContain("Satış: 4");
    const dir = process.env.REPORT_SAMPLE_DIR;
    if (dir) {
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, "ornek-veritabani.pdf"), full.pdf);
    }
    expect((await PDFDocument.load((await buildBrandReport({ slug: B, ...RANGE, comment: "" })).pdf)).getPageCount()).toBe(2);
  });
});
