import { describe, expect, it } from "vitest";
import { emptyTotals, type Totals } from "./core";
import {
  CREATIVE_SCORE_MIN_IMPR,
  googleTotalsAsCreative,
  percentileRank,
  scoreCreatives,
  sortCreatives,
  type CreativeMetricRow,
} from "./creative-scores";

function totals(p: Partial<Totals>): Totals {
  return { ...emptyTotals(), ...p };
}

function row(
  id: string,
  opts: Partial<CreativeMetricRow> & { totals: Totals },
): CreativeMetricRow {
  return {
    id,
    name: id,
    format: "video",
    destination: "website",
    ...opts,
  };
}

describe("percentileRank", () => {
  it("ranks relative to peers", () => {
    expect(percentileRank(50, [10, 20, 30, 40, 50])).toBe(80);
    expect(percentileRank(10, [10, 20, 30])).toBe(0);
    expect(percentileRank(100, [])).toBeNull();
  });
});

describe("scoreCreatives", () => {
  it("marks insufficient when below impression/spend floors", () => {
    const rows = [
      row("a", {
        totals: totals({ spend: 50, impressions: 200, videoPlay: 50, thruplay: 10, linkClicks: 5 }),
      }),
    ];
    const map = scoreCreatives(rows, "lead", 250);
    const s = map.get("a")!;
    expect(s.hook.tone).toBe("insufficient");
    expect(s.click.value).toBeNull();
  });

  it("scores hook/hold for videos with enough peers", () => {
    const mk = (id: string, hook: number, hold: number) =>
      row(id, {
        totals: totals({
          spend: 500,
          impressions: CREATIVE_SCORE_MIN_IMPR + 100,
          videoPlay: (CREATIVE_SCORE_MIN_IMPR + 100) * (hook / 100),
          thruplay: (CREATIVE_SCORE_MIN_IMPR + 100) * (hook / 100) * (hold / 100),
          linkClicks: 80,
          conversions: 8,
        }),
      });
    const rows = [mk("low", 10, 20), mk("mid", 25, 40), mk("high", 40, 60)];
    const map = scoreCreatives(rows, "lead", 250);
    expect(map.get("high")!.hook.value).toBeGreaterThan(map.get("low")!.hook.value!);
    expect(map.get("high")!.hold.tone).toBe("good");
  });

  it("hides video scores for image format", () => {
    const rows = [
      row("img", {
        format: "image",
        totals: totals({
          spend: 500,
          impressions: 5000,
          linkClicks: 100,
          conversions: 10,
        }),
      }),
    ];
    const s = scoreCreatives(rows, "lead", 250).get("img")!;
    expect(s.hook.hint).toMatch(/videoda/i);
    expect(s.click.value).not.toBeNull();
  });
});

describe("googleTotalsAsCreative", () => {
  it("maps cost/impr into Meta-shaped totals", () => {
    const t = googleTotalsAsCreative({
      cost: 100,
      impr: 2000,
      clicks: 40,
      conv: 3,
      convValue: 0,
    });
    expect(t.spend).toBe(100);
    expect(t.impressions).toBe(2000);
    expect(t.linkClicks).toBe(40);
    expect(t.videoPlay).toBe(0);
  });
});

describe("sortCreatives", () => {
  const mk = (id: string, spend: number, hook: number, clicks: number, conversions: number, extra: Partial<CreativeMetricRow> = {}) =>
    row(id, {
      totals: totals({ spend, impressions: 2000, videoPlay: 2000 * (hook / 100), linkClicks: clicks, conversions }),
      ...extra,
    });
  const rows = [
    mk("a", 300, 10, 90, 1),
    mk("b", 900, 30, 20, 4),
    mk("c", 600, 20, 50, 2),
    mk("gorsel", 700, 0, 100, 3, { format: "image" }),
    mk("trafik", 500, 5, 10, 9, { goal: "traffic" }),
  ];
  const order = (key: Parameters<typeof sortCreatives>[1], list = rows, min = 250) =>
    sortCreatives(list, key, scoreCreatives(list, "lead", min), "lead").map((r) => r.id);

  it("her ölçütte yüksekten düşüğe sıralar", () => {
    expect(order("spend")).toEqual(["b", "gorsel", "c", "trafik", "a"]);
    expect(order("click")).toEqual(["gorsel", "a", "c", "b", "trafik"]);
  });

  it("kancada görseli, dönüşümde trafik reklamını sona koyar", () => {
    expect(order("hook")).toEqual(["b", "c", "a", "trafik", "gorsel"]);
    expect(order("conversion").at(-1)).toBe("trafik");
    expect(order("conversion")[0]).toBe("b");
  });

  it("puan yoksa ham orana göre sıralar", () => {
    expect(order("hook", rows, 10_000)).toEqual(["b", "c", "a", "trafik", "gorsel"]);
  });
});
