import { describe, expect, it } from "vitest";
import { groupActiveCreatives } from "@/lib/panel/meta-creatives";
import type { MockMetaAdPerformance } from "@/lib/panel/mock-data";

function ad(over: Partial<MockMetaAdPerformance>): MockMetaAdPerformance {
  return {
    adId: "a", adName: "Reklam", campaignId: "c1", campaignName: "Satış", adsetId: "s1", adsetName: "Set",
    effectiveStatus: "ACTIVE", thumbnailUrl: null, imageUrl: null, permalinkUrl: null, linkUrl: null,
    spend: 0, impr: 0, clicks: 0, reach: 0, conv: 0, convValue: 0, ...over,
  };
}

describe("groupActiveCreatives", () => {
  it("kampanya ve sete göre gruplar, harcamaya göre sıralar", () => {
    const r = groupActiveCreatives(
      [
        ad({ adId: "1", spend: 10 }),
        ad({ adId: "2", spend: 30, adsetId: "s2", adsetName: "Set 2" }),
        ad({ adId: "3", spend: 100, campaignId: "c2", campaignName: "Trafik", adsetId: "s3" }),
      ],
      [],
    );
    expect(r.map((c) => [c.key, c.spend, c.adCount])).toEqual([["c2", 100, 1], ["c1", 40, 2]]);
    expect(r[1]!.sets.map((s) => s.key)).toEqual(["s2", "s1"]);
  });

  it("aynı adlı setleri karıştırmaz", () => {
    const r = groupActiveCreatives([ad({ adId: "1", adsetId: "s1" }), ad({ adId: "2", adsetId: "s2" })], []);
    expect(r[0]!.sets.map((s) => s.ads.map((a) => a.adId))).toEqual([["1"], ["2"]]);
  });

  it("harcaması olmayan aktif reklamı gösterir, durmuş olanı göstermez", () => {
    const r = groupActiveCreatives(
      [
        ad({ adId: "1" }),
        ad({ adId: "2", effectiveStatus: "PAUSED" }),
        ad({ adId: "3", campaignId: "c9", campaignName: "Eski" }),
      ],
      [{ campaign: "Eski", campaignId: "c9", effectiveStatus: "PAUSED" }],
    );
    expect(r.flatMap((c) => c.sets.flatMap((s) => s.ads.map((a) => a.adId)))).toEqual(["1"]);
  });

  it("durmuş kampanyayla aynı adı taşıyan yayındaki kampanyayı gizlemez", () => {
    const r = groupActiveCreatives([ad({ campaignId: "c1", campaignName: "Satış" })], [
      { campaign: "Satış", campaignId: "c9", effectiveStatus: "PAUSED" },
    ]);
    expect(r).toHaveLength(1);
  });
});
