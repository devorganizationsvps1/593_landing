import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const many = () => ({ findMany: vi.fn().mockResolvedValue([]) });
  return {
    tenant: { findMany: vi.fn(), findUnique: vi.fn() },
    syncJob: { findFirst: vi.fn().mockResolvedValue(null) },
    metaAdInsight: many(),
    metaAdsetInsight: many(),
    metaInsight: many(),
    metaBreakdownInsight: many(),
    metaAdsetBreakdownInsight: many(),
    metaAd: many(),
    metaAdSet: many(),
    metaCampaign: many(),
    metaAdCreativePeriod: many(),
    metaAdSetPeriod: many(),
    metaCreativeImage: many(),
  };
});
vi.mock("@/lib/db", () => ({ prisma: db }));

import { countResults, destinationTypeLabel, resolveStructure, resultKindOf, type TenantKind } from "./core";
import { loadControlSnapshot } from "./load";
import { outcomeLabel } from "./outcome-label";

const none = { purchases: 0, formLeads: 0, messagingStarts: 0 };
/** Sette görülen tüm olaylar: satın alma, form ve sohbet aynı anda. */
const all = { purchases: 5, formLeads: 6, messagingStarts: 12 };

function read(
  i: { objective: string; optimizationGoal: string; destinationType: string; name?: string; linkUrls?: string[] },
  tenantKind: TenantKind,
  seen = all,
) {
  const st = resolveStructure(i);
  const resultKind = resultKindOf({ ...st, ...seen, name: i.name, tenantKind });
  return { goal: st.goal, destination: st.destination, resultKind, n: countResults({ ...st, resultKind }, seen) };
}

describe("her set açıldığı amacın sonucunu sayar", () => {
  it.each(["lead", "ecommerce"] as const)("%s markada aynı kurgu aynı sonucu verir", (kind) => {
    const site = { goal: "sales", destination: "website", resultKind: "ecommerce", n: 5 };
    // Meta site setinde yönlendirmeyi çoğu zaman UNDEFINED döndürür.
    expect(read({ objective: "OUTCOME_SALES", optimizationGoal: "VALUE", destinationType: "UNDEFINED" }, kind)).toEqual(site);
    expect(read({ objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: "WEBSITE" }, kind)).toEqual(site);
    expect(read({ objective: "OUTCOME_SALES", optimizationGoal: "CONVERSATIONS", destinationType: "WHATSAPP" }, kind)).toMatchObject({ destination: "messaging", resultKind: "lead", n: 12 });
    expect(read({ objective: "OUTCOME_LEADS", optimizationGoal: "LEAD_GENERATION", destinationType: "ON_AD" }, kind)).toMatchObject({ destination: "form", resultKind: "lead", n: 6 });
    expect(read({ objective: "OUTCOME_LEADS", optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: "WEBSITE" }, kind)).toMatchObject({ destination: "website", resultKind: "lead", n: 6 });
  });

  it("piksel dönüşümünde kampanya adı yönlendirmeyi değiştirmez", () => {
    const set = { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: "UNDEFINED" };
    expect(resolveStructure({ ...set, name: "WhatsApp Satış" }).destination).toBe("website");
    expect(resolveStructure({ ...set, linkUrls: ["https://wa.me/900000000000"] }).destination).toBe("messaging");
  });

  it("lead markanın satış hedefli lead setini satın alma saymaz", () => {
    const set = { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: "WEBSITE" };
    expect(read(set, "lead", { ...none, formLeads: 8 })).toMatchObject({ resultKind: "lead", n: 8 });
    expect(read(set, "ecommerce", { ...none, formLeads: 8 })).toMatchObject({ resultKind: "ecommerce", n: 0 });
    expect(read({ ...set, optimizationGoal: "VALUE" }, "lead", { ...none, messagingStarts: 8 })).toMatchObject({ resultKind: "ecommerce", n: 0 });
  });

  it("tanımsız yönlendirme ekranda yazılmaz", () => {
    expect(destinationTypeLabel("UNDEFINED")).toBe("–");
    expect(destinationTypeLabel("MESSAGING_INSTAGRAM_DIRECT_WHATSAPP")).toBe("WhatsApp / Instagram DM");
  });
});

describe("loadControlSnapshot", () => {
  const date = new Date("2026-12-10T00:00:00Z");
  const row = (set: string, campaign: string, spend: number, actions: object, actionValues: object, stored: { conversions: number; convValue: number }) => ({
    date, adId: `ad-${set}`, adName: `Reklam ${set}`, adsetId: set, adsetName: `Set ${set}`, campaignId: campaign, campaignName: `Kampanya ${campaign}`,
    spend, impressions: 20_000, reach: 10_000, clicks: 500, ...stored, actions, actionValues,
  });
  const chat = "onsite_conversion.messaging_conversation_started_7d";

  beforeEach(() => {
    db.tenant.findMany.mockResolvedValue([{ id: "t", slug: "m", name: "M", metaAccountId: "1", disabledIntegrations: [] }]);
    db.tenant.findUnique.mockResolvedValue({
      id: "t", slug: "m", name: "M", type: "lead", currency: "TRY", metaCurrency: "TRY", metaAccountId: "1", thresholds: null,
    });
    // Senkron lead markada her satıra mesaj + form yazar (18).
    const rows = [
      row("site", "c1", 1000, { purchase: 10, lead: 6, [chat]: 12, link_click: 400 }, { purchase: 5000 }, { conversions: 18, convValue: 0 }),
      row("wa", "c2", 600, { purchase: 1, lead: 2, [chat]: 30, link_click: 300 }, { purchase: 100 }, { conversions: 32, convValue: 0 }),
      row("wa2", "c1", 200, { [chat]: 9, link_click: 80 }, {}, { conversions: 9, convValue: 0 }),
    ];
    db.metaAdInsight.findMany.mockResolvedValue(rows);
    db.metaAdsetInsight.findMany.mockResolvedValue(rows);
    db.metaInsight.findMany.mockResolvedValue([
      { campaignId: "c1", objective: "OUTCOME_SALES" },
      { campaignId: "c2", objective: "OUTCOME_ENGAGEMENT" },
    ]);
    db.metaAd.findMany.mockResolvedValue(rows.map((r) => ({ adId: r.adId, adsetId: r.adsetId, linkUrl: null })));
    db.metaAdSet.findMany.mockResolvedValue([
      { adsetId: "site", optimizationGoal: "VALUE", destinationType: "UNDEFINED", effectiveStatus: "ACTIVE" },
      { adsetId: "wa", optimizationGoal: "CONVERSATIONS", destinationType: "WHATSAPP", effectiveStatus: "ACTIVE" },
      { adsetId: "wa2", optimizationGoal: "CONVERSATIONS", destinationType: "WHATSAPP", effectiveStatus: "ACTIVE" },
    ]);
  });

  it("lead markanın satış setinde mesajı değil satın almayı ve getiriyi gösterir", async () => {
    const snap = await loadControlSnapshot({ brandSlug: "m", startDate: "2026-12-08", endDate: "2026-12-14" });
    for (const list of [snap.adsets, snap.ads]) {
      const site = list.find((r) => r.id.endsWith("site"))!;
      expect(site).toMatchObject({ resultKind: "ecommerce", destination: "website" });
      expect(site.totals.conversions).toBe(10);
      expect(site.metrics).toMatchObject({ roas: 5, cpa: 100 });
      expect(outcomeLabel(site.resultKind, site.destination, site.totals, "TRY", site.goal)).toMatchObject({ resultLabel: "Satış", resultCount: 10, yieldLabel: "Getiri" });
      const wa = list.find((r) => r.id.endsWith("wa"))!;
      expect(wa).toMatchObject({ resultKind: "lead", destination: "messaging" });
      expect(wa.metrics.cpa).toBe(20);
    }
  });

  it("karma kampanya baskın setin sonucunu sayar, özet satın alma ve lead'i ayırır", async () => {
    const snap = await loadControlSnapshot({ brandSlug: "m", startDate: "2026-12-08", endDate: "2026-12-14" });
    const mixed = snap.campaigns.find((c) => c.id === "c1")!;
    expect(mixed).toMatchObject({ resultKind: "ecommerce", structure: { mixed: true } });
    expect(mixed.totals.conversions).toBe(10);
    expect(snap.sales.ecommerce.cur).toMatchObject({ spend: 1000, conversions: 10, convValue: 5000 });
    expect(snap.sales.lead.cur).toMatchObject({ spend: 800, conversions: 39, messagingStarts: 39, formLeads: 0 });
    const day = snap.daily.find((d) => d.date === "2026-12-10")!.goals.sales;
    expect(day).toMatchObject({ conversions: 49, leads: 39, convValue: 5000 });
  });

  it("reklamın son kreatif değişikliğini dönemden bağımsız, amacına göre okur", async () => {
    db.metaAdCreativePeriod.findMany.mockResolvedValueOnce([
      { adId: "ad-site", validFrom: new Date("2026-12-05T00:00:00Z"), validTo: null, creativeId: "b" },
      { adId: "ad-site", validFrom: new Date("2000-01-01T00:00:00Z"), validTo: new Date("2026-12-04T00:00:00Z"), creativeId: "a" },
    ]);
    const snap = await loadControlSnapshot({ brandSlug: "m", startDate: "2026-12-08", endDate: "2026-12-14" });
    const [now, before] = snap.ads.find((a) => a.id === "ad-site")!.creativeHistory;
    expect(now).toMatchObject({ from: "2026-12-05", to: null, activeDays: 1 });
    expect(now.totals.conversions).toBe(10);
    expect(before).toMatchObject({ from: null, to: "2026-12-04", activeDays: 0 });
    expect(snap.ads.find((a) => a.id === "ad-wa")!.creativeHistory).toEqual([]);
    const lastQuery = db.metaAdInsight.findMany.mock.calls.at(-1)![0];
    expect(lastQuery.where).toMatchObject({ tenantId: "t", adId: { in: ["ad-site"] } });
  });
});
