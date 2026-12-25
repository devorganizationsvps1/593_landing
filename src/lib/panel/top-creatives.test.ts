import { describe, expect, it } from "vitest";
import {
  creativeMediaKey,
  rankTopCreatives,
  sortTopCreatives,
  topCreativeRange,
  type AdInfo,
  type AdVersion,
  type TopInsightRow,
} from "@/lib/panel/top-creatives";

const row = (p: Partial<TopInsightRow> & { adId: string }): TopInsightRow => ({
  date: "2026-12-01",
  adName: p.adId,
  campaignName: "K",
  spend: 10,
  impressions: 100,
  conversions: 1,
  convValue: 0,
  ...p,
});
const ad = (hash: string, active = false, creativeId = `c-${hash}`): AdInfo => ({
  creativeId,
  imageHash: hash,
  effectiveObjectStoryId: "",
  active,
});
const rank = (
  rows: TopInsightRow[],
  ads: Record<string, AdInfo> = {},
  versions: Record<string, AdVersion[]> = {},
  limit?: number,
) =>
  rankTopCreatives({
    rows,
    ads: new Map(Object.entries(ads)),
    versions: new Map(Object.entries(versions)),
    limit,
  });

describe("topCreativeRange", () => {
  it("bugün dahil 90 gün", () => {
    expect(topCreativeRange("2026-12-25")).toEqual({ from: "2026-09-27", to: "2026-12-25" });
  });
});

describe("creativeMediaKey", () => {
  it("görsel → gönderi → kreatif kimliği", () => {
    const id = { creativeId: "c", imageHash: "h", effectiveObjectStoryId: "s" };
    expect(creativeMediaKey(id)).toBe("h");
    expect(creativeMediaKey({ ...id, imageHash: "" })).toBe("s");
    expect(creativeMediaKey({ ...id, imageHash: "", effectiveObjectStoryId: "" })).toBe("c");
  });
});

describe("rankTopCreatives", () => {
  it("aynı görseli kullanan reklamları toplar, en iyi reklamın adını kullanır", () => {
    const out = rank(
      [
        row({ adId: "a", conversions: 2, spend: 20 }),
        row({ adId: "b", conversions: 5, spend: 30, date: "2026-12-03" }),
        row({ adId: "c", conversions: 6 }),
      ],
      { a: ad("x"), b: ad("x", true), c: ad("y") },
    );
    expect(out.map((c) => [c.key, c.conversions])).toEqual([["x", 7], ["y", 6]]);
    expect(out[0]).toMatchObject({
      name: "b", adIds: ["b", "a"], spend: 50, active: true,
      firstDay: "2026-12-01", lastDay: "2026-12-03",
    });
  });

  it("dönüşümü olmayan günün harcaması maliyete girer, hiç dönüşümü olmayan listelenmez", () => {
    const out = rank(
      [row({ adId: "a" }), row({ adId: "a", date: "2026-12-02", conversions: 0, spend: 90 }), row({ adId: "z", conversions: 0 })],
      { a: ad("x"), z: ad("z") },
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.spend).toBe(100);
  });

  it("görseli değişen reklamda sonuç o günkü görsele yazılır; eski görsel yayında sayılmaz", () => {
    const v = (hash: string, validFrom: string, validTo: string | null): AdVersion => ({
      creativeId: `c-${hash}`, imageHash: hash, effectiveObjectStoryId: "", validFrom, validTo,
    });
    const out = rank(
      [row({ adId: "a", conversions: 9 }), row({ adId: "a", date: "2026-12-10", conversions: 2 })],
      { a: ad("yeni", true) },
      { a: [v("yeni", "2026-12-05", null), v("eski", "2000-01-01", "2026-12-04")] },
    );
    expect(out.map((c) => [c.key, c.conversions, c.active])).toEqual([["eski", 9, false], ["yeni", 2, true]]);
  });

  it("kaydı olmayan (silinmiş) reklam da listelenir", () => {
    expect(rank([row({ adId: "yok" })])[0]).toMatchObject({ key: "ad:yok", creativeId: "", active: false });
  });

  it("varsayılan sınır 10", () => {
    const rows = Array.from({ length: 14 }, (_, i) => row({ adId: `a${i}`, conversions: i + 1 }));
    const out = rank(rows);
    expect(out).toHaveLength(10);
    expect(out[0]!.conversions).toBe(14);
    expect(out[9]!.conversions).toBe(5);
  });
});

describe("sortTopCreatives", () => {
  it("maliyet artan, getiri azalan", () => {
    const a = { conversions: 10, spend: 100, convValue: 200 };
    const b = { conversions: 5, spend: 20, convValue: 30 };
    expect(sortTopCreatives([a, b], "cost")).toEqual([b, a]);
    expect(sortTopCreatives([b, a], "roas")).toEqual([a, b]);
    expect(sortTopCreatives([b, a], "conversions")).toEqual([a, b]);
  });
});
