import { describe, expect, it } from "vitest";
import {
  addRow,
  assess,
  creativeInterest,
  emptyTotals,
  metricsOf,
  previousRange,
  type Totals,
} from "./core";

function totals(p: Partial<Totals>): Totals {
  return { ...emptyTotals(), ...p };
}

const bench = totals({
  spend: 1000,
  impressions: 100_000,
  reach: 40_000,
  clicks: 1000,
  conversions: 50,
  convValue: 3000,
  videoPlay: 20_000,
  thruplay: 4000,
  engagement: 2000,
});

describe("metricsOf", () => {
  it("derives ratios and null-guards zero denominators", () => {
    const m = metricsOf(bench);
    expect(m.ctr).toBeCloseTo(1);
    expect(m.frequency).toBeCloseTo(2.5);
    expect(m.cpa).toBeCloseTo(20);
    expect(m.roas).toBeCloseTo(3);
    expect(m.hookRate).toBeCloseTo(20);
    expect(m.holdRate).toBeCloseTo(20);
    const z = metricsOf(emptyTotals());
    expect(z.ctr).toBeNull();
    expect(z.roas).toBeNull();
  });
});

describe("addRow", () => {
  it("accumulates video and engagement actions", () => {
    const t = emptyTotals();
    addRow(t, {
      spend: 10,
      impressions: 100,
      reach: 80,
      clicks: 2,
      conversions: 1,
      convValue: 30,
      actions: { video_play: 40, video_thruplay: 10, post_engagement: 5 },
    });
    expect(t.videoPlay).toBe(40);
    expect(t.thruplay).toBe(10);
    expect(t.engagement).toBe(5);
  });
});

describe("assess", () => {
  it("returns insufficient below min spend", () => {
    const r = assess({ cur: totals({ spend: 10 }), benchmark: bench, kind: "ecommerce", minSpend: 100 });
    expect(r.verdict).toBe("insufficient");
  });

  it("flags spend without conversions as bad", () => {
    const r = assess({ cur: totals({ spend: 300, impressions: 5000, reach: 3000 }), benchmark: bench, kind: "lead", minSpend: 100 });
    expect(r.verdict).toBe("bad");
  });

  it("marks high-ROAS ad as good and low-ROAS as bad (ecommerce)", () => {
    const good = assess({ cur: totals({ spend: 200, impressions: 20000, reach: 9000, conversions: 20, convValue: 1000 }), benchmark: bench, kind: "ecommerce", minSpend: 100 });
    expect(good.verdict).toBe("good");
    const bad = assess({ cur: totals({ spend: 200, impressions: 20000, reach: 9000, conversions: 5, convValue: 200 }), benchmark: bench, kind: "ecommerce", minSpend: 100 });
    expect(bad.verdict).toBe("bad");
  });

  it("uses CPA for lead brands (lower is better)", () => {
    const good = assess({ cur: totals({ spend: 200, impressions: 20000, reach: 9000, conversions: 20 }), benchmark: bench, kind: "lead", minSpend: 100 });
    expect(good.verdict).toBe("good");
  });

  it("downgrades good to watch on high frequency and CTR drop", () => {
    const cur = totals({ spend: 200, impressions: 20000, reach: 5000, clicks: 100, conversions: 20, convValue: 1000 });
    const prev = totals({ spend: 200, impressions: 20000, reach: 9000, clicks: 300, conversions: 20, convValue: 1000 });
    const r = assess({ cur, prev, benchmark: bench, kind: "ecommerce", minSpend: 100 });
    expect(r.verdict).toBe("watch");
    expect(r.reasons.join(" ")).toMatch(/Sıklık yüksek/);
    expect(r.reasons.join(" ")).toMatch(/CTR/);
  });
});

describe("creativeInterest", () => {
  it("classifies by ratio to benchmark", () => {
    const high = creativeInterest({ cur: totals({ impressions: 10000, clicks: 200, videoPlay: 4000, engagement: 400 }), benchmark: bench });
    expect(high.level).toBe("high");
    const low = creativeInterest({ cur: totals({ impressions: 10000, clicks: 40, videoPlay: 800, engagement: 80 }), benchmark: bench });
    expect(low.level).toBe("low");
    expect(creativeInterest({ cur: totals({ impressions: 100 }), benchmark: bench }).level).toBe("insufficient");
  });
});

describe("previousRange", () => {
  it("returns the equal-length window right before", () => {
    expect(previousRange("2026-12-01", "2026-12-07")).toEqual({ start: "2026-11-24", end: "2026-11-30" });
  });
});
