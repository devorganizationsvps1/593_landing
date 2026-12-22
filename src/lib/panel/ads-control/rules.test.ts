import { describe, expect, it } from "vitest";
import { emptyTotals, type Totals } from "./core";
import {
  adsetSpendDistribution,
  campaignDecision,
  creativeFindings,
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

  it("CPC flat + CPA up on an instant form never talks about the website", () => {
    const prev = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, formLeads: 10, conversions: 10 });
    const cur = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, formLeads: 5, conversions: 5 });
    const f = evaluateEntity({ ...base, kind: "lead", goal: "sales", destination: "form", cur, prev }).find(
      (x) => x.code === "cpc-flat-cpa-up",
    );
    expect(f?.title).toMatch(/form/i);
    expect(`${f?.title} ${f?.action}`).not.toMatch(/site|stok|ödeme|fiyat/i);
  });

  it("CPC flat + CPA up on messaging points to the conversation start", () => {
    const prev = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, messagingStarts: 20, conversions: 20 });
    const cur = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, messagingStarts: 8, conversions: 8 });
    const f = evaluateEntity({ ...base, kind: "lead", goal: "sales", destination: "messaging", cur, prev }).find(
      (x) => x.code === "cpc-flat-cpa-up",
    );
    expect(f?.title).toMatch(/mesaj|konuşma/i);
    expect(`${f?.title} ${f?.action}`).not.toMatch(/site|stok|ödeme/i);
  });

  it("lead website copy has no e-commerce checkout words", () => {
    const prev = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, conversions: 10 });
    const cur = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, conversions: 5 });
    const f = evaluateEntity({ ...base, kind: "lead", goal: "sales", destination: "website", cur, prev }).find(
      (x) => x.code === "cpc-flat-cpa-up",
    );
    expect(`${f?.title} ${f?.action}`).not.toMatch(/stok|ödeme/i);
  });

  it("form ad with a better lead cost than its peers is not called a weak creative", () => {
    const formBench = t({ spend: 1000, impressions: 100_000, reach: 50_000, clicks: 2000, linkClicks: 1500, engagement: 5000, formLeads: 20, conversions: 20 });
    const cur = t({ spend: 300, impressions: 50_000, reach: 25_000, clicks: 700, linkClicks: 500, engagement: 600, formLeads: 10, conversions: 10 });
    const c = codes(evaluateEntity({ ...base, benchmark: formBench, kind: "lead", goal: "sales", destination: "form", cur, prev: null }));
    expect(c).not.toContain("creative-weak");
    const costly = { ...cur, formLeads: 2, conversions: 2 };
    expect(codes(evaluateEntity({ ...base, benchmark: formBench, kind: "lead", goal: "sales", destination: "form", cur: costly, prev: null }))).toContain("creative-weak");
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

  it("maliyet kıyasını ROAS değil CPA olarak yazar", () => {
    const prev = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 1000, clicks: 1100, purchases: 5, conversions: 5, convValue: 2000 });
    const cur = t({ spend: 500, impressions: 50000, reach: 25000, linkClicks: 500, clicks: 600, purchases: 1, conversions: 1, convValue: 400 });
    const f = evaluateEntity({ ...base, targetCpa: null, benchmark: prev, goal: "sales", destination: "website", cur, prev });
    const title = f.find((x) => x.code === "close-cpa-ctr")?.title;
    expect(title).toMatch(/^CPA, .*CPA'nın/);
    expect(title).not.toContain("ROAS");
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
    expect(codes(evaluateEntity({ ...base, cur, prev: null, format: "video" }))).toContain("hook-weak");
  });

  it("does not apply hook rules to image ads", () => {
    const cur = t({ spend: 100, impressions: 20000, reach: 15000, linkClicks: 200, clicks: 250, videoPlay: 3000, thruplay: 1000 });
    expect(codes(evaluateEntity({ ...base, cur, prev: null, format: "image", destination: "website" }))).not.toContain("hook-weak");
  });

  it("evaluates WhatsApp sales without website funnel", () => {
    const cur = t({
      spend: 300,
      impressions: 30000,
      reach: 20000,
      linkClicks: 400,
      clicks: 450,
      lpv: 0,
      conversions: 0,
      messagingStarts: 5,
    });
    const f = evaluateEntity({
      ...base,
      cur,
      prev: null,
      destination: "messaging",
      format: "image",
      goal: "sales",
    });
    expect(codes(f)).not.toContain("funnel-leak");
    expect(codes(f)).not.toContain("all-ctr-gap");
  });

  it("flags expensive messaging CPA vs peer structure", () => {
    const peer = t({
      spend: 1000,
      impressions: 100_000,
      reach: 50_000,
      linkClicks: 2000,
      clicks: 2200,
      messagingStarts: 100,
      conversions: 100,
    });
    const cur = t({
      spend: 400,
      impressions: 30_000,
      reach: 20_000,
      linkClicks: 500,
      clicks: 550,
      messagingStarts: 10,
      conversions: 10,
    });
    expect(
      codes(
        evaluateEntity({
          ...base,
          benchmark: peer,
          cur,
          prev: null,
          destination: "messaging",
          format: "image",
          goal: "sales",
        }),
      ),
    ).toContain("msg-cpa-high");
  });

  it("evaluates form sales with form lead CPA", () => {
    const peer = t({
      spend: 1000,
      impressions: 100_000,
      reach: 50_000,
      linkClicks: 2000,
      clicks: 2200,
      formLeads: 100,
      conversions: 0,
    });
    const cur = t({
      spend: 400,
      impressions: 30_000,
      reach: 20_000,
      linkClicks: 500,
      clicks: 550,
      formLeads: 10,
      conversions: 0,
    });
    expect(
      codes(
        evaluateEntity({
          ...base,
          kind: "lead",
          benchmark: peer,
          cur,
          prev: null,
          destination: "form",
          format: "image",
          goal: "sales",
        }),
      ),
    ).toContain("form-cpa-high");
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

describe("goal-aware rules (traffic / profile / creative)", () => {
  const trafficBench = t({ spend: 1000, impressions: 200_000, reach: 100_000, clicks: 6000, linkClicks: 4000, lpv: 3200, videoPlay: 40_000, engagement: 6000 });
  const base = { benchmark: trafficBench, kind: "ecommerce" as const, targetCpa: 100, remarketing: false, learning: false, level: "adset" as const };

  it("traffic: never recommends closing for missing sales, flags clicks that do not reach the page", () => {
    const cur = t({ spend: 600, impressions: 100_000, reach: 60_000, clicks: 3500, linkClicks: 3000, lpv: 1500, videoPlay: 20_000, engagement: 3000 });
    const c = codes(evaluateEntity({ ...base, goal: "traffic", destination: "website", cur, prev: null }));
    expect(c).toContain("traffic-lpv-leak");
    expect(c).not.toContain("close-no-sales");
    expect(c).not.toContain("funnel-leak");
    // Aynı satır satış hedefli okunsaydı kapatma önerilirdi.
    expect(codes(evaluateEntity({ ...base, goal: "sales", cur, prev: null }))).toContain("close-no-sales");
  });

  it("traffic: expensive vs efficient visits against the traffic average", () => {
    const pricey = t({ spend: 900, impressions: 100_000, reach: 60_000, clicks: 2000, linkClicks: 1500, lpv: 1300, videoPlay: 20_000, engagement: 3000 });
    expect(codes(evaluateEntity({ ...base, goal: "traffic", destination: "website", cur: pricey, prev: null }))).toContain("traffic-cost-high");
    const cheap = t({ spend: 300, impressions: 100_000, reach: 60_000, clicks: 3000, linkClicks: 2400, lpv: 2100, videoPlay: 20_000, engagement: 3000 });
    expect(codes(evaluateEntity({ ...base, goal: "traffic", destination: "website", cur: cheap, prev: null }))).toContain("traffic-cost-good");
  });

  it("traffic to a website with no LPV at all points to missing measurement", () => {
    const cur = t({ spend: 400, impressions: 100_000, reach: 60_000, clicks: 2500, linkClicks: 2000, videoPlay: 20_000, engagement: 3000 });
    const c = codes(evaluateEntity({ ...base, goal: "traffic", destination: "website", cur, prev: null }));
    expect(c).toContain("traffic-no-lpv");
    expect(c).not.toContain("traffic-lpv-leak");
  });

  it("profile destination: no LPV rules, flags a sales objective pointed at the profile", () => {
    const profileBench = t({ spend: 1000, impressions: 200_000, reach: 100_000, clicks: 5000, linkClicks: 2000, videoPlay: 40_000, engagement: 6000 });
    const cur = t({ spend: 500, impressions: 100_000, reach: 60_000, clicks: 2500, linkClicks: 1000, videoPlay: 20_000, engagement: 3000 });
    const c = codes(evaluateEntity({ ...base, benchmark: profileBench, goal: "profile", destination: "profile", objective: "OUTCOME_SALES", cur, prev: null }));
    expect(c).toContain("structure-sales-to-profile");
    expect(c).not.toContain("traffic-lpv-leak");
    expect(c).not.toContain("traffic-no-lpv");
    expect(c).not.toContain("close-no-sales");
  });

  it("awareness goal skips click and sales rules but still reads the creative", () => {
    const cur = t({ spend: 500, impressions: 100_000, reach: 60_000, clicks: 300, linkClicks: 100, videoPlay: 5000, thruplay: 500, engagement: 500 });
    const c = codes(evaluateEntity({ ...base, goal: "other", cur, prev: null }));
    expect(c).not.toContain("link-ctr-weak");
    expect(c).not.toContain("ctr-half-of-avg");
    expect(c).not.toContain("close-no-sales");
    expect(c).toContain("hook-weak");
    expect(c).toContain("creative-weak");
  });

  it("creative read runs for every goal and names the weakest part", () => {
    const weak = t({ impressions: 50_000, clicks: 1500, linkClicks: 1000, videoPlay: 2000, engagement: 1500 });
    const f = creativeFindings({ cur: weak, benchmark: trafficBench });
    expect(codes(f)).toEqual(["creative-weak"]);
    expect(f[0].title).toContain("Kanca");
    const strong = t({ impressions: 50_000, clicks: 2500, linkClicks: 1800, videoPlay: 16_000, engagement: 2600 });
    expect(codes(creativeFindings({ cur: strong, benchmark: trafficBench }))).toEqual(["creative-strong"]);
    expect(creativeFindings({ cur: t({ impressions: 200 }), benchmark: trafficBench })).toEqual([]);
    for (const goal of ["sales", "traffic", "profile", "other"] as const) {
      expect(codes(evaluateEntity({ ...base, goal, cur: { ...weak, spend: 300, reach: 30_000 }, prev: null }))).toContain("creative-weak");
    }
  });

  it("campaign decision for traffic uses visit cost and blocks scaling when clicks leak", () => {
    const d = { benchmark: trafficBench, kind: "ecommerce" as const, targetCpa: null, learning: false, prev: null, goal: "traffic" as const, destination: "website" as const };
    const cheap = t({ spend: 300, impressions: 100_000, reach: 60_000, clicks: 3000, linkClicks: 2400, lpv: 2100 });
    expect(campaignDecision({ ...d, cur: cheap }).decision).toBe("scale");
    const leaky = t({ spend: 300, impressions: 100_000, reach: 60_000, clicks: 3000, linkClicks: 2400, lpv: 1000 });
    expect(campaignDecision({ ...d, cur: leaky }).decision).toBe("fix");
    const pricey = t({ spend: 900, impressions: 100_000, reach: 60_000, clicks: 1500, linkClicks: 1100, lpv: 1000 });
    expect(campaignDecision({ ...d, cur: pricey }).decision).toBe("close");
    // Satış yok diye kapatılmaz: trafik kampanyası ziyaretle yargılanır.
    expect(campaignDecision({ ...d, cur: { ...cheap, conversions: 0 } }).decision).not.toBe("close");
  });

  it("set spend distribution judges a traffic set by visit cost", () => {
    const ads = [
      { id: "a", name: "A", totals: t({ spend: 900, linkClicks: 1000, lpv: 900 }) },
      { id: "b", name: "B", totals: t({ spend: 100, linkClicks: 300, lpv: 280 }) },
    ];
    const f = adsetSpendDistribution({ ads, targetCpa: null, benchmark: trafficBench, goal: "traffic" });
    expect(codes(f)).toEqual(["dominant-bad"]);
    expect(f[0].title).toContain("ziyaret (lpv) maliyeti");
  });
});

describe("evaluateBreakdown by goal", () => {
  it("reads a traffic ad set's segments by visits, not conversions", () => {
    const rows = [
      { key: "18-24", label: "18-24", totals: t({ spend: 600, clicks: 900, linkClicks: 700, lpv: 300 }) },
      { key: "25-34", label: "25-34", totals: t({ spend: 400, clicks: 1400, linkClicks: 1100, lpv: 900 }) },
    ];
    const f = evaluateBreakdown({ breakdown: "age", rows, tenantKind: "ecommerce", daysOfData: 30, goal: "traffic" });
    expect(codes(f.get("18-24") ?? [])).toEqual(["demo-mismatch"]);
    expect(f.get("18-24")?.[0].title).toContain("ziyaret payı");
    // Aynı satırlar satış hedefiyle: dönüşüm yok, kural üretmez.
    expect(evaluateBreakdown({ breakdown: "age", rows, tenantKind: "ecommerce", daysOfData: 30 }).size).toBe(0);
    // Bilinirlik hedefinde sonuç tabanlı kural yok.
    expect(evaluateBreakdown({ breakdown: "age", rows, tenantKind: "ecommerce", daysOfData: 30, goal: "other" }).size).toBe(0);
  });

  it("flags Audience Network for traffic sets with a traffic-specific reason", () => {
    const rows = [
      { key: "instagram", label: "Instagram", totals: t({ spend: 800, linkClicks: 900, lpv: 800 }) },
      { key: "audience_network", label: "Audience Network", totals: t({ spend: 200, linkClicks: 900, lpv: 100 }) },
    ];
    const f = evaluateBreakdown({ breakdown: "placement", rows, tenantKind: "lead", daysOfData: 30, goal: "traffic" });
    expect(f.get("audience_network")?.[0].title).toContain("sayfaya ulaşmayan");
  });
});
