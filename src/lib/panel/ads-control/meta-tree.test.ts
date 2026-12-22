import { describe, expect, it } from "vitest";
import type { ControlCreative } from "./load";
import { buildMetaTree, groupByParent } from "./meta-tree";

const row = (p: { id: string; name?: string; parent?: string; campaignId?: string; adsetId?: string; spend?: number }) =>
  ({ name: p.id, parent: "", ...p, totals: { spend: p.spend ?? 0 } }) as unknown as ControlCreative;

describe("buildMetaTree", () => {
  it("setleri ve reklamları harcamaya göre bağlar", () => {
    const t = buildMetaTree(
      [row({ id: "c1" })],
      [row({ id: "s1", campaignId: "c1", spend: 1 }), row({ id: "s2", campaignId: "c1", spend: 5 })],
      [row({ id: "a1", adsetId: "s1" })],
    );
    expect(t.setsOf.get("c1")!.map((s) => s.id)).toEqual(["s2", "s1"]);
    expect(t.adsOf.get("s1")!.map((a) => a.id)).toEqual(["a1"]);
  });

  it("aynı adlı set başka setin reklamını almaz", () => {
    const t = buildMetaTree([], [row({ id: "s1", name: "Geniş" }), row({ id: "s2", name: "Geniş" })], [
      row({ id: "a1", adsetId: "s1", parent: "Geniş" }),
    ]);
    expect(t.adsOf.get("s1")).toHaveLength(1);
    expect(t.adsOf.get("s2")).toEqual([]);
  });

  it("kimliği olmayan satırı adla eşler", () => {
    const t = buildMetaTree([row({ id: "c1", name: "K" })], [row({ id: "s1", parent: "K" })], []);
    expect(t.setsOf.get("c1")).toHaveLength(1);
  });
});

describe("groupByParent", () => {
  const campaigns = [row({ id: "c1", name: "Satış" }), row({ id: "c2", name: "Trafik" })];
  const sets = [
    row({ id: "s1", name: "Geniş", campaignId: "c1", spend: 5 }),
    row({ id: "s2", name: "Geniş", campaignId: "c2", spend: 9 }),
    row({ id: "s3", name: "Benzer", campaignId: "c1", spend: 6 }),
  ];
  const ads = [row({ id: "a1", adsetId: "s1", spend: 2 }), row({ id: "a2", adsetId: "s2", spend: 1 }), row({ id: "a3", adsetId: "s1", spend: 3 })];
  const tree = buildMetaTree(campaigns, sets, ads);

  it("setleri kampanyasına göre gruplar; toplam filtreden etkilenmez", () => {
    const g = groupByParent([sets[0]!, sets[1]!], "adset", tree, campaigns);
    expect(g.map((x) => [x.name, x.spend, x.total, x.rows.map((r) => r.id)])).toEqual([
      ["Satış", 11, 2, ["s1"]],
      ["Trafik", 9, 1, ["s2"]],
    ]);
  });

  it("aynı adlı setlerin reklamlarını kampanyasıyla ayırır", () => {
    const g = groupByParent(ads, "ad", tree, campaigns);
    expect(g.map((x) => [x.name, x.campaignName, x.rows.map((r) => r.id)])).toEqual([
      ["Geniş", "Satış", ["a3", "a1"]],
      ["Geniş", "Trafik", ["a2"]],
    ]);
  });

  it("aynı kampanyanın setlerini art arda getirir", () => {
    const all = [...ads, row({ id: "a4", adsetId: "s3", spend: 0.5 })];
    const g = groupByParent(all, "ad", buildMetaTree(campaigns, sets, all), campaigns);
    expect(g.map((x) => [x.campaignName, x.name])).toEqual([["Satış", "Geniş"], ["Satış", "Benzer"], ["Trafik", "Geniş"]]);
  });

  it("üst satırı bulunamayan reklamı kaybetmez", () => {
    const g = groupByParent([row({ id: "x", parent: "Eski set", spend: 4 })], "ad", tree, campaigns);
    expect(g).toMatchObject([{ name: "Eski set", campaignName: null, spend: 4, total: 1 }]);
  });
});
