import { describe, expect, it } from "vitest";
import type { MockCampaignMetric } from "@/lib/panel/mock-data";
import { isTrafficCampaign, readsAsTraffic, roasWithoutTraffic } from "./meta-traffic";

const c = (over: Partial<MockCampaignMetric>): MockCampaignMetric => ({
  campaign: "K", spend: 100, impr: 1000, clicks: 30, conv: 0, convValue: 0, ...over,
});

describe("trafik kampanyası", () => {
  it("Meta hedefinden okunur, ad satış hedefini değiştirmez", () => {
    expect(isTrafficCampaign(c({ objective: "OUTCOME_TRAFFIC" }))).toBe(true);
    expect(isTrafficCampaign(c({ objective: "LINK_CLICKS", campaign: "Satış" }))).toBe(true);
    expect(isTrafficCampaign(c({ objective: "OUTCOME_SALES", campaign: "Mareen Trafik" }))).toBe(false);
    expect(isTrafficCampaign(c({ campaign: "Mareen Trafik" }))).toBe(true);
    expect(isTrafficCampaign(c({ campaign: "Genel" }))).toBe(false);
  });

  it("lead markada mesaj getiren trafik kampanyası lead olarak kalır", () => {
    const t = c({ objective: "OUTCOME_TRAFFIC", messages: 5, conv: 5 });
    expect(readsAsTraffic(t, false)).toBe(false);
    expect(readsAsTraffic({ ...t, messages: 0, conv: 0 }, false)).toBe(true);
    expect(readsAsTraffic(t, true)).toBe(true);
  });

  it("trafik hariç getiri yalnız ayrım varsa hesaplanır", () => {
    const sale = c({ objective: "OUTCOME_SALES", spend: 200, convValue: 800 });
    const traffic = c({ objective: "OUTCOME_TRAFFIC", convValue: 50 });
    expect(roasWithoutTraffic([sale, traffic])).toBe(4);
    expect(roasWithoutTraffic([sale])).toBeNull();
    expect(roasWithoutTraffic([traffic])).toBeNull();
    expect(roasWithoutTraffic([sale, { ...traffic, spend: 0 }])).toBeNull();
  });
});
