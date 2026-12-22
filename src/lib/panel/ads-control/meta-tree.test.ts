import { describe, expect, it } from "vitest";
import type { ControlCreative } from "./load";
import { buildMetaTree } from "./meta-tree";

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
