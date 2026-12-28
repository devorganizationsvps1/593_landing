import { describe, expect, it } from "vitest";
import { buildHighlights, overviewCampaigns } from "./brand-highlights";
import type { PresentationModel } from "./presentation";

const camp = (campaign: string, spend: number, conv: number, over = {}) => ({
  campaign, campaignId: campaign, spend, conv, impr: 1000, clicks: 50, convValue: 0, ...over,
});

function model(over: Partial<PresentationModel> = {}): PresentationModel {
  return {
    tenantType: "ecommerce", currency: "TRY", convComparable: true,
    totalSpend: 1000, totalConv: 20, totalRevenue: 5000, totalClicks: 500,
    prev: { spend: 1000, conv: 10, clicks: 490, impr: 0, revenue: 2000 },
    meta: { status: "ok", spend: 1000, conv: 20, prevSpend: 1000, prevConv: 10, campaigns: [] },
    google: { status: "ok", campaigns: [] },
    ...over,
  } as unknown as PresentationModel;
}
const keys = (m: PresentationModel) => buildHighlights(m, 9).map((h) => h.key);

describe("Bu dönem iyi gidenler", () => {
  it("yalnız gerçek iyileşmeyi yazar", () => {
    expect(keys(model())).toEqual(["result", "cost", "roas"]);
    expect(buildHighlights(model())[0]).toMatchObject({ text: "Satış %100 arttı", detail: "10 → 20" });
    expect(keys(model({ totalConv: 8, totalRevenue: 1500, totalClicks: 300 }))).toEqual([]);
  });

  it("az sayıda sonuçtan ve önceki verisi olmayan dönemden oran çıkarmaz", () => {
    expect(keys(model({ totalConv: 4, prev: { spend: 100, conv: 1, clicks: 5, impr: 0, revenue: 10 } }))).toEqual([]);
    expect(keys(model({ prev: { spend: 0, conv: 0, clicks: 0, impr: 0, revenue: 0 } }))).toEqual([]);
  });

  it("lead markada maliyet Meta'dan okunur, karşılaştırılamayan lead artışı yazılmaz", () => {
    const meta = { status: "ok", spend: 1000, conv: 20, prevSpend: 1000, prevConv: 10, campaigns: [] } as never;
    expect(keys(model({ tenantType: "lead", totalRevenue: null, convComparable: false, meta }))).toEqual(["cost"]);
  });
});

describe("kampanya sırası", () => {
  const meta = {
    status: "ok", spend: 0, conv: 0, prevSpend: 0, prevConv: 0,
    campaigns: [camp("Pahalı", 900, 2, { objective: "OUTCOME_SALES" }), camp("Trafik", 500, 0, { objective: "OUTCOME_TRAFFIC" })],
  } as never;
  const google = { status: "ok", campaigns: [camp("Verimli", 100, 12)] } as never;

  it("en çok satan üstte olur, en çok harcanan değil", () => {
    const m = model({ meta, google });
    expect(overviewCampaigns(m).map((c) => [c.name, c.traffic])).toEqual([["Verimli", false], ["Pahalı", false], ["Trafik", true]]);
    expect(buildHighlights(m, 9).find((h) => h.key === "best")).toMatchObject({ detail: "12 satış", text: expect.stringContaining("Verimli") });
  });
});
