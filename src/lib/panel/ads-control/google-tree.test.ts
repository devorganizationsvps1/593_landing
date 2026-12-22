import { describe, expect, it } from "vitest";
import type { GAdGroupRow, GAdRow } from "./google-load";
import { gMetrics, type GTotals } from "./google-rules";
import { buildAdGroupTree } from "./google-tree";

const totals = (cost: number, conv = 0): GTotals => ({ cost, impr: 100, clicks: 10, conv, convValue: 0 });
const base = (t: GTotals) => ({
  goal: "sales" as const,
  totals: t,
  metrics: gMetrics(t),
  prevMetrics: null,
  findings: [],
});
const ad = (id: string, campaignId: string, parent: string, adGroupId: string, t: GTotals): GAdRow => ({
  ...base(t), id, name: id, parent, campaignId, adGroupId, channelType: "SEARCH", adType: null,
});
const group = (id: string, campaignId: string, parent: string, t: GTotals): GAdGroupRow => ({
  ...base(t), id, name: id, parent, campaignId, adGroupId: id,
});

describe("buildAdGroupTree", () => {
  it("canlı grup toplamı yoksa tüm reklamları toplar", () => {
    const tree = buildAdGroupTree([{ id: "1", name: "A" }], [], [
      ad("x", "1", "A › G", "g", totals(100, 1)),
      ad("y", "1", "A › G", "g", totals(50, 2)),
    ]);
    expect(tree.get("1")![0]!.totals).toEqual({ cost: 150, impr: 200, clicks: 20, conv: 3, convValue: 0 });
  });

  it("canlı grup toplamını reklamlarla bozmaz", () => {
    const tree = buildAdGroupTree([{ id: "1", name: "A" }], [group("g", "1", "A", totals(500))], [
      ad("x", "1", "A › g", "g", totals(100)),
    ]);
    expect(tree.get("1")![0]!.totals.cost).toBe(500);
    expect(tree.get("1")![0]!.ads).toHaveLength(1);
  });

  it("aynı adlı kampanyaları kimlikle ayırır, kimlik yoksa adla eşler", () => {
    const tree = buildAdGroupTree([{ id: "1", name: "A" }, { id: "2", name: "A" }, { id: "B", name: "B" }], [
      group("g1", "1", "A", totals(10)),
      group("g2", "2", "A", totals(20)),
      group("g3", "99", "B", totals(30)),
    ], []);
    expect(tree.get("1")!.map((g) => g.key)).toEqual(["g1"]);
    expect(tree.get("2")!.map((g) => g.key)).toEqual(["g2"]);
    expect(tree.get("B")!.map((g) => g.key)).toEqual(["g3"]);
  });
});
