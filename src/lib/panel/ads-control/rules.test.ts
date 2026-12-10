import { describe, expect, it } from "vitest";
import { emptyTotals, type Totals } from "./core";
import {
  adsetSpendDistribution,
  campaignDecision,
  direction,
  evaluateBreakdown,
  evaluateEntity,
  isRemarketingName,
  topActions,
} from "./rules";

const t = (p: Partial<Totals>): Totals => ({ ...emptyTotals(), ...p });

const bench = t({ spend: 10000, impressions: 1_000_000, reach: 400_000, clicks: 20000, linkClicks: 10000, lpv: 8000, addToCart: 800, checkout: 400, purchases: 250, conversions: 250, convValue: 50000 });

function codes(f: { code: string }[]) {
  return f.map((x) => x.code);
}

describe("direction", () => {
  it("uses a flat band and null-guards", () => {
    expect(direction(1.25, 1)).toBe("up");
    expect(direction(0.7, 1)).toBe("down");
    expect(direction(1.05, 1)).toBe("flat");
    expect(direction(1, 0)).toBeNull();
    expect(direction(null, 1)).toBeNull();
  });
});

describe("evaluateEntity", () => {
  const base = { benchmark: bench, kind: "ecommerce" as const, targetCpa: 100, remarketing: false, learning: false, level: "ad" as const };

  it("refuses to judge below minimum impressions", () => {
    const f = evaluateEntity({ ...base, cur: t({ impressions: 500 }), prev: null });
    expect(codes(f)).toEqual(["min-data"]);
  });

  it("detects creative fatigue: CTR down, frequency up", () => {
    const prev = t({ spend: 500, impressions: 50000, reach: 25000, clicks: 600, linkClicks: 500 });
    const cur = t({ spend: 500, impressions: 50000, reach: 15000, clicks: 300, linkClicks: 250 });
    expect(codes(evaluateEntity({ ...base, cur, prev }))).toContain("creative-fatigue");
  });

  it("detects 'not interesting': CTR down with flat frequency", () => {
    const prev = t({ impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600 });
    const cur = t({ impressions: 50000, reach: 25000, linkClicks: 250, clicks: 300 });
    expect(codes(evaluateEntity({ ...base, cur, prev }))).toContain("creative-no-interest");
  });

  it("cpm up + ctr down = quality warning", () => {
    const prev = t({ spend: 300, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600 });
    const cur = t({ spend: 450, impressions: 50000, reach: 25000, linkClicks: 300, clicks: 400 });
    expect(codes(evaluateEntity({ ...base, cur, prev }))).toContain("cpm-up-ctr-down");
  });

  it("CPC flat + CPA up points to the site", () => {
    const prev = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, conversions: 10 });
    const cur = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, conversions: 5 });
    expect(codes(evaluateEntity({ ...base, cur, prev }))).toContain("cpc-flat-cpa-up");
  });

  it("flags the worst funnel step", () => {
    const cur = t({ spend: 300, impressions: 30000, reach: 20000, linkClicks: 400, clicks: 450, lpv: 200, addToCart: 20, checkout: 5, purchases: 1, conversions: 1 });
    const f = evaluateEntity({ ...base, cur, prev: null });
    expect(codes(f)).toContain("funnel-leak");
    expect(f.find((x) => x.code === "funnel-leak")?.title).toMatch(/LPV/);
  });

  it("recommends closing: spend ≥ 2× target CPA and no sales", () => {
    const cur = t({ spend: 250, impressions: 20000, reach: 15000, linkClicks: 200, clicks: 250 });
    expect(codes(evaluateEntity({ ...base, cur, prev: null }))).toContain("close-no-sales");
  });

  it("does not recommend closing during learning", () => {
    const cur = t({ spend: 250, impressions: 20000, reach: 15000, linkClicks: 200, clicks: 250 });
    const f = evaluateEntity({ ...base, cur, prev: null, learning: true });
    expect(codes(f)).not.toContain("close-no-sales");
    expect(codes(f)).toContain("learning");
  });

  it("uses the higher remarketing frequency limit", () => {
    const cur = t({ spend: 100, impressions: 40000, reach: 10000, linkClicks: 400, clicks: 500 });
    expect(codes(evaluateEntity({ ...base, cur, prev: null }))).toContain("freq-high");
    expect(codes(evaluateEntity({ ...base, cur, prev: null, remarketing: true }))).not.toContain("freq-high");
  });

  it("weak hook is reported for video ads", () => {
    const cur = t({ spend: 100, impressions: 20000, reach: 15000, linkClicks: 200, clicks: 250, videoPlay: 3000, thruplay: 1000 });
    expect(codes(evaluateEntity({ ...base, cur, prev: null }))).toContain("hook-weak");
  });
});

describe("campaignDecision", () => {
  const args = { benchmark: bench, kind: "ecommerce" as const, targetCpa: null, prev: null, learning: false };
  it("scales strong ROAS with low frequency", () => {
    const cur = t({ spend: 1000, impressions: 100000, reach: 80000, linkClicks: 1500, clicks: 1800, conversions: 40, convValue: 8000 });
    expect(campaignDecision({ ...args, cur }).decision).toBe("scale");
  });
  it("waits while learning", () => {
    expect(campaignDecision({ ...args, cur: t({ spend: 10 }), learning: true }).decision).toBe("wait");
  });
  it("closes when spend is high and there are no conversions", () => {
    const cur = t({ spend: 1000, impressions: 100000, reach: 80000, linkClicks: 500, clicks: 600 });
    expect(campaignDecision({ ...args, cur, targetCpa: 100 }).decision).toBe("close");
  });
});

describe("adsetSpendDistribution", () => {
  it("flags a dominant ad above target CPA as critical", () => {
    const f = adsetSpendDistribution({
      ads: [
        { id: "a", name: "A", totals: t({ spend: 900, conversions: 3 }) },
        { id: "b", name: "B", totals: t({ spend: 100, conversions: 1 }) },
      ],
      targetCpa: 100,
      benchmark: bench,
    });
    expect(codes(f)).toContain("dominant-bad");
  });
  it("accepts a dominant ad below target CPA", () => {
    const f = adsetSpendDistribution({
      ads: [
        { id: "a", name: "A", totals: t({ spend: 900, conversions: 20 }) },
        { id: "b", name: "B", totals: t({ spend: 100, conversions: 1 }) },
      ],
      targetCpa: 100,
      benchmark: bench,
    });
    expect(codes(f)).toContain("dominant-good");
  });
});

describe("evaluateBreakdown", () => {
  it("flags Audience Network for ecommerce and respects minimum conversions", () => {
    const m = evaluateBreakdown({
      breakdown: "placement",
      tenantKind: "ecommerce",
      daysOfData: 30,
      rows: [
        { key: "facebook", label: "Facebook", totals: t({ spend: 700, conversions: 20 }) },
        { key: "audience_network", label: "AN", totals: t({ spend: 300, conversions: 1 }) },
      ],
    });
    expect(m.get("audience_network")?.map((f) => f.code)).toContain("audience-network");
    // 1 dönüşüm < 5: placement-cpa kararı verilmez
    expect(m.get("audience_network")?.map((f) => f.code)).not.toContain("placement-cpa");
  });
  it("hour rule needs 14+ days", () => {
    const rows = [
      { key: "03", label: "03:00", totals: t({ spend: 300, conversions: 5 }) },
      { key: "12", label: "12:00", totals: t({ spend: 700, conversions: 70 }) },
    ];
    expect(evaluateBreakdown({ breakdown: "hour", tenantKind: "ecommerce", daysOfData: 7, rows }).size).toBe(0);
    expect(evaluateBreakdown({ breakdown: "hour", tenantKind: "ecommerce", daysOfData: 21, rows }).get("03")).toBeTruthy();
  });
});

describe("helpers", () => {
  it("detects remarketing names", () => {
    expect(isRemarketingName("593/Marka/Satış/RMKT/021226")).toBe(true);
    expect(isRemarketingName("593/Marka/Satış/Geniş/021226")).toBe(false);
  });
  it("topActions orders by severity then spend and caps at 5", () => {
    const items = [
      { severity: "warning" as const, spend: 900 },
      { severity: "critical" as const, spend: 10 },
      { severity: "info" as const, spend: 5000 },
      ...Array.from({ length: 6 }, () => ({ severity: "warning" as const, spend: 1 })),
    ];
    const r = topActions(items);
    expect(r).toHaveLength(5);
    expect(r[0].severity).toBe("critical");
    expect(r.some((x) => x.severity === "info")).toBe(false);
  });
});
