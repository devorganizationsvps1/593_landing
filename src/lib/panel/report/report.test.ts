import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { emptyTotals, type AdDestination, type AdGoal, type TenantKind } from "@/lib/panel/ads-control/core";
import type { ControlSnapshot } from "@/lib/panel/ads-control/load";
import type { MockCampaignMetric } from "@/lib/panel/mock-data";
import type { ChannelView, PresentationModel } from "@/lib/panel/presentation";
import { buildReportData, reportAds, reportGroups, reportMoney } from "./model";
import { renderReport } from "./pdf";

vi.mock("@/lib/db", () => ({ prisma: {} }));

const camp = (campaignId: string, campaign: string, spend: number, x: Partial<MockCampaignMetric> = {}): MockCampaignMetric => ({
  campaignId, campaign, spend, impr: spend * 6, clicks: Math.round(spend / 6), conv: 0, convValue: 0, ...x,
});
const row = (
  id: string,
  name: string,
  goal: AdGoal,
  destination: AdDestination,
  resultKind: TenantKind,
  totals: Partial<ReturnType<typeof emptyTotals>>,
  x: object = {},
) => ({
  id, name, goal, destination, resultKind, parent: "", format: "image", structure: { mixed: false },
  totals: { ...emptyTotals(), ...totals }, thumbnailUrl: null, permalinkUrl: null, ...x,
});
const snap = (kind: TenantKind, campaigns: object[], ads: object[]) =>
  ({ brand: { slug: "m", currency: "TRY", kind }, campaigns, ads }) as unknown as ControlSnapshot;

const channel = (id: "meta" | "google", x: Partial<ChannelView>): ChannelView =>
  ({ id, status: "ok", reasons: [], spend: 0, clicks: 0, impr: 0, conv: 0, ctr: 0, costPerResult: null, prevSpend: 0, prevConv: 0, campaigns: [], ...x }) as ChannelView;
const series = (n: number, f: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => ({ label: `${i + 1} Ara`, spend: 0, conv: f(i), clicks: 0, impr: 0, reach: 0, convValue: 0 }));

const metaCampaigns = [
  camp("m1", "593 / Mareen Satış", 35426, { conv: 99, convValue: 212000, objective: "OUTCOME_SALES", effectiveStatus: "PAUSED" }),
  camp("m2", "Mareen Trafik", 14970, { objective: "OUTCOME_TRAFFIC", clicks: 6200 }),
  camp("m3", "Mareen Instagram Profil", 5299, { objective: "OUTCOME_TRAFFIC", clicks: 2100, conv: 1 }),
];
const googleCampaigns = [
  camp("g1", "1. Yıl Shop", 6951, { conv: 2, convValue: 9000 }),
  camp("g2", "1.12 New PMax", 4224, { conv: 6, convValue: 21000 }),
  camp("g3", "23 Aralık PMax", 2861, { conv: 4, convValue: 9800 }),
  camp("g4", "Mareen Brand", 2240, { conv: 8, convValue: 30500 }),
];
const googleTypes = new Map([["g1", "SHOPPING"], ["g2", "PERFORMANCE_MAX"], ["g3", "PERFORMANCE_MAX"], ["g4", "SEARCH"]]);
const shopSnap = snap(
  "ecommerce",
  [
    row("m1", "593 / Mareen Satış", "sales", "website", "ecommerce", { spend: 35426, conversions: 99 }),
    row("m2", "Mareen Trafik", "traffic", "website", "ecommerce", { spend: 14970, lpv: 4810, linkClicks: 6200 }),
    row("m3", "Mareen Instagram Profil", "profile", "profile", "ecommerce", { spend: 5299, linkClicks: 2100 }),
  ],
  [
    ...Array.from({ length: 6 }, (_, i) =>
      row(`a${i}`, `Yılbaşı koleksiyonu ${i + 1} 🎄`, "sales", "website", "ecommerce", { spend: 6000 - i * 700, conversions: 30 - i * 4, convValue: 60000 - i * 9000, impressions: 90000, linkClicks: 900 }, {
        campaignId: "m1", thumbnailUrl: `img${i}`, permalinkUrl: "https://www.instagram.com/p/abc/", format: i === 1 ? "video" : "image",
      })),
    row("t1", "Trafik reels", "traffic", "website", "ecommerce", { spend: 9000, lpv: 3000, linkClicks: 3900, impressions: 200000 }, { campaignId: "m2", format: "video" }),
    row("p1", "Profil tanıtım", "profile", "profile", "ecommerce", { spend: 5299, linkClicks: 2100, impressions: 99000 }, { campaignId: "m3", thumbnailUrl: "imgp" }),
  ],
);
const shop = {
  brand: "Mareen", tenantType: "ecommerce", currency: "TRY", healthReasons: ["Bütçe aşıldı"], totalSpend: 71971, totalConv: 120, totalRevenue: 282300,
  totalClicks: 13182, totalImpr: 500000, convComparable: true, googlePageVisits: 0,
  prev: { spend: 66000, conv: 96, clicks: 11000, impr: 1, revenue: 214000 },
  series: series(29, (i) => (i * 7) % 9), prevSeries: series(29, (i) => (i * 5) % 7),
  meta: channel("meta", { spend: 55695, conv: 100, clicks: 10755, ctr: 2.98, costPerResult: 556.95 }),
  google: channel("google", { spend: 16276, conv: 20, clicks: 2427, ctr: 1.95, costPerResult: 813.8 }),
} as unknown as PresentationModel;

const shopData = (comment = "") =>
  buildReportData({ model: shop, from: "2026-12-01", to: "2026-12-29", metaCampaigns, googleCampaigns, snapshot: shopSnap, googleTypes, comment });

async function save(name: string, pdf: Uint8Array) {
  const dir = process.env.REPORT_SAMPLE_DIR;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), pdf);
}
const fonts = async () => {
  const dir = path.join(process.cwd(), "src/assets/fonts");
  const [regular, bold] = await Promise.all(["Geist-Regular.ttf", "Geist-Bold.ttf"].map((f) => readFile(path.join(dir, f))));
  return { regular: regular!, bold: bold! };
};
const jpeg = async (i: number) =>
  new Uint8Array(await sharp({ create: { width: 480, height: i % 2 ? 600 : 480, channels: 3, background: { r: 200 - i * 20, g: 150 + i * 10, b: 160 } } }).jpeg().toBuffer());

describe("kampanya türleri", () => {
  const groups = shopData().groups;
  const find = (title: string) => groups.find((g) => g.title === title)!;

  it("her türü kendi sonucuyla okur", () => {
    expect(find("Satış reklamları")).toMatchObject({ columns: ["Satış", "Satış maliyeti", "Reklam getirisi"], rows: [{ name: "Mareen Satış", cells: ["99", "358 TL", "5,98x"] }] });
    expect(find("Site trafiği reklamları")).toMatchObject({ columns: ["Site ziyareti", "Ziyaret maliyeti", "Tıklama oranı"], rows: [{ cells: ["4.810", "3,11 TL", "%6,90"] }] });
    expect(find("Google Arama reklamları").columns[0]).toBe("Dönüşüm");
    expect(find("Google Performance Max").rows.map((r) => r.name)).toEqual(["1.12 New PMax", "23 Aralık PMax"]);
  });

  it("trafik reklamından gelen satışı gizlemez", () => {
    expect(find("Instagram profil reklamları")).toMatchObject({ columns: ["Profil tıklaması", "Tıklama maliyeti", "Satış"], rows: [{ cells: ["2.100", "2,52 TL", "1"] }] });
  });

  it("durdurulan kampanyalar dahil, toplam kanalla tutar", () => {
    const sum = (id: string) => groups.filter((g) => g.channel === id).reduce((t, g) => t + g.spend, 0);
    expect(sum("meta")).toBe(55695);
    expect(sum("google")).toBe(16276);
  });

  it("fazla kampanyayı tek satırda toplar", () => {
    const many = Array.from({ length: 8 }, (_, i) => camp(`x${i}`, `K${i}`, 100 * (i + 1), { conv: 1, convValue: 500 }));
    const [g] = reportGroups({ meta: [], google: many, snapshot: null, googleTypes: new Map(), ecommerce: true, googleClicksOnly: false, currency: "TRY" });
    expect(g!.title).toBe("Google Ads");
    expect(g!.rows).toHaveLength(5);
    expect(g!.rows[4]).toMatchObject({ name: "Diğer 4 kampanya", spend: 1000, cells: ["4", "250 TL", "2,00x"] });
  });

  it("reklam ayrıntısı yoksa kampanya hedefinden okur", () => {
    const read = (c: MockCampaignMetric, ecommerce: boolean) =>
      reportGroups({ meta: [c], google: [], snapshot: null, googleTypes: new Map(), ecommerce, googleClicksOnly: false, currency: "TRY" })[0]!;
    expect(read(metaCampaigns[1]!, true)).toMatchObject({ title: "Site trafiği reklamları", columns: ["Tıklama", "Tıklama maliyeti", "Tıklama oranı"] });
    expect(read(camp("w", "WhatsApp mesaj", 900, { messages: 30, objective: "OUTCOME_ENGAGEMENT" }), false)).toMatchObject({ title: "Mesaj reklamları", rows: [{ cells: ["30", "30,00 TL", "%2,78"] }] });
    expect(read(camp("b", "Bilinirlik", 500, { objective: "OUTCOME_AWARENESS" }), true).title).toBe("Bilinirlik ve etkileşim reklamları");
  });
});

describe("öne çıkan reklamlar", () => {
  it("en çok sonuç getirenler, yanında trafik reklamları", () => {
    const ads = reportAds(shopSnap);
    expect(ads.map((a) => a.type)).toEqual(["Satış", "Satış", "Satış", "Satış", "Site trafiği", "Instagram profil"]);
    expect(ads[4]!.metrics[0]).toEqual({ label: "Site ziyareti", value: "3.000" });
  });

  it("aynı görseli tek kartta toplar, https olmayan bağlantıyı almaz", () => {
    const ad = (id: string) => row(id, id, "sales", "website", "ecommerce", { spend: 100, conversions: 2, convValue: 400 }, { thumbnailUrl: "x", permalinkUrl: "javascript:alert(1)" });
    const ads = reportAds(snap("ecommerce", [], [ad("a"), ad("b")]));
    expect(ads).toHaveLength(1);
    expect(ads[0]).toMatchObject({ link: null, metrics: [{ value: "4" }, { value: "50,00 TL" }, { value: "200 TL" }, { value: "4,00x" }] });
  });
});

describe("rapor", () => {
  it("kullanılmayan kanal çıkar; veri kesintisi ve eldeki veri kalır", () => {
    const ids = (status: "ok" | "unknown", unused: ("google" | "meta")[]) =>
      buildReportData({
        model: { ...shop, google: channel("google", { status }) }, from: "2026-12-01", to: "2026-12-29",
        metaCampaigns, googleCampaigns: [], snapshot: null, googleTypes, comment: "", unusedChannels: unused,
      }).channels.map((c) => c.id);
    expect(ids("unknown", ["google"])).toEqual(["meta"]);
    expect(ids("unknown", [])).toEqual(["meta", "google"]);
    expect(ids("ok", ["google"])).toEqual(["meta", "google"]);
  });

  it("özet rakamları ve uyarısız içerik", () => {
    const d = shopData();
    expect(d.kpis.map((k) => k.value)).toEqual(["71.971 TL", "120", "600 TL", "3,92x"]);
    expect(d.kpis[1]!.note).toBe("Önceki dönem 96 (+%25)");
    expect(JSON.stringify(d)).not.toMatch(/aşıldı|plan/i);
    expect(d.highlights.map((h) => h.key)).toContain("result");
    expect(d.highlights.find((h) => h.key === "cost")!.detail).toBe("688 TL → 600 TL");
    expect(reportMoney(1234.5, "EUR", 1)).toBe("1.234,5 EUR");
  });

  it("e-ticaret PDF'i", async () => {
    const d = shopData("Yılbaşı kampanyasında yeni görsellerle satış hacmini artırdık.\n\nOcak ayında sepete ekleyenlere özel yeniden pazarlama reklamı açacağız.");
    const images = await Promise.all(d.ads.map((a, i) => (a.imageUrl ? jpeg(i) : null)));
    const pdf = await renderReport(d, await fonts(), images);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(3);
    await save("ornek-eticaret.pdf", pdf);
  });

  it("lead PDF'i: Google sayfa ziyareti lead sayılmaz", async () => {
    const model = {
      ...shop, brand: "Örnek Klinik", tenantType: "lead", totalRevenue: null, totalSpend: 42000, totalConv: 310, totalClicks: 8900, googlePageVisits: 640,
      convComparable: false, prev: { spend: 45000, conv: 280, clicks: 9100, impr: 1, revenue: null },
      meta: channel("meta", { spend: 30000, conv: 270, clicks: 6900, ctr: 2.1, costPerResult: 111, prevSpend: 32000, prevConv: 240 }),
      google: channel("google", { spend: 12000, conv: 40, clicks: 2000, ctr: 4.2, costPerResult: 300 }),
    } as unknown as PresentationModel;
    const d = buildReportData({
      model, from: "2026-12-01", to: "2026-12-29", comment: "", googleTypes: new Map([["g", "SEARCH"]]),
      metaCampaigns: [
        camp("1", "WhatsApp randevu", 18000, { messages: 190, objective: "OUTCOME_ENGAGEMENT" }),
        camp("2", "Anlık form implant", 12000, { formLeads: 80, objective: "OUTCOME_LEADS" }),
      ],
      googleCampaigns: [camp("g", "Arama - implant", 12000, { conv: 680 })],
      snapshot: snap("lead", [], [
        row("a", "Gülüş tasarımı", "sales", "messaging", "lead", { spend: 9000, conversions: 120, impressions: 80000, linkClicks: 1500 }),
        row("b", "İmplant formu", "sales", "form", "lead", { spend: 7000, conversions: 60, impressions: 70000, linkClicks: 1100 }),
      ]),
    });
    expect(d.groups.map((g) => [g.title, g.columns[0]])).toEqual([["Mesaj reklamları", "Mesaj"], ["Form reklamları", "Form"], ["Google Arama reklamları", "Tıklama"]]);
    expect(d.highlights.map((h) => h.key)).not.toContain("best");
    const pdf = await renderReport(d, await fonts());
    await save("ornek-lead.pdf", pdf);
  });

  it("verisi olmayan markada ve uzun yorumda bozulmaz", async () => {
    const unknown = { status: "unknown" as const };
    const empty = { ...shop, totalSpend: 0, totalConv: 0, series: [], prevSeries: [], meta: channel("meta", unknown), google: channel("google", unknown) } as PresentationModel;
    const d = buildReportData({ model: empty, from: "2026-11-15", to: "2026-12-29", metaCampaigns, googleCampaigns, snapshot: null, googleTypes, comment: "Uzun yorum cümlesi. ".repeat(500) });
    expect(d.kpis.every((k) => k.value === "—")).toBe(true);
    expect(d.groups).toEqual([]);
    const pdf = await renderReport(d, await fonts());
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(3);
    await save("ornek-bos.pdf", pdf);
  });
});
