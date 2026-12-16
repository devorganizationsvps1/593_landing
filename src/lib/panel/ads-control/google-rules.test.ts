import { describe, expect, it } from "vitest";
import {
  addG,
  emptyG,
  evaluateAds,
  evaluateAuction,
  evaluateGeo,
  evaluateGoogleCampaign,
  evaluateKeywords,
  evaluateSearchTerms,
  googleCampaignDecision,
  googleGoal,
  brandNameHints,
  collapseSharedAdsAccounts,
  irrelevantSpendShare,
  isBrandCampaign,
  isBrandQuery,
  isPmaxCampaign,
  lostShareCombo,
  type GTotals,
} from "./google-rules";

const g = (p: Partial<GTotals>): GTotals => ({ ...emptyG(), ...p });
const bench = g({ cost: 10000, impr: 200000, clicks: 8000, conv: 200, convValue: 40000 });
const codes = (f: { code: string }[]) => f.map((x) => x.code);

describe("campaign name detection", () => {
  it("separates brand from non-brand and detects PMax", () => {
    expect(isBrandCampaign("Arama_Marka_Satış_2026")).toBe(true);
    expect(isBrandCampaign("Arama_MarkaDışı_Satış_Elbise_2026")).toBe(false);
    expect(isBrandCampaign("Arama_Marka_Disi_Elbise")).toBe(false);
    expect(isBrandCampaign("Search | non-brand")).toBe(false);
    expect(isPmaxCampaign("PMax - Feed 1")).toBe(true);
  });

  it("matches tenant brand name/slug when marka|brand token missing", () => {
    const hints = brandNameHints("Mareen Beauty", "mareen");
    expect(isBrandCampaign("Mareen Exact Search", hints)).toBe(true);
    expect(isBrandCampaign("593 / Mareen / Arama", hints)).toBe(true);
    expect(isBrandCampaign("Elbise Genel Satış", hints)).toBe(false);
    expect(isBrandCampaign("Mareen Marka Dışı Elbise", hints)).toBe(false);
  });

  it("counts a brand search term even when the campaign name has no brand token", () => {
    const hints = brandNameHints("BAHEX Mobilya", "bahex");
    expect(isBrandQuery("bahex mobilya", hints)).toBe(true);
    expect(isBrandQuery("bahex", hints)).toBe(true);
    expect(isBrandQuery("mobilya fiyat", hints)).toBe(false);
    expect(isBrandQuery("koltuk takımı", hints)).toBe(false);
  });
});

describe("collapseSharedAdsAccounts", () => {
  it("keeps one row when two brands share a Google Ads customer id", () => {
    const rows = collapseSharedAdsAccounts([
      { name: "Anadolu International Hospitals", adsCustomerId: "1234567890", cost: 3844, sharedWith: [] as string[] },
      { name: "İl > Silivri Anadolu", adsCustomerId: "123-456-7890", cost: 3844, sharedWith: [] as string[] },
      { name: "BAHEX", adsCustomerId: "3136474048", cost: 2257, sharedWith: [] as string[] },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.name).toBe("Anadolu International Hospitals");
    expect(rows[0]?.sharedWith).toEqual(["İl > Silivri Anadolu"]);
    expect(rows[1]?.name).toBe("BAHEX");
  });
});

describe("lostShareCombo", () => {
  it("covers the four budget × rank cases", () => {
    expect(lostShareCombo({ budgetLost: 0.2, rankLost: 0.1 })?.code).toBe("g-is-budget");
    expect(lostShareCombo({ budgetLost: 0.05, rankLost: 0.4 })?.code).toBe("g-is-rank");
    expect(lostShareCombo({ budgetLost: 0.2, rankLost: 0.4 })?.code).toBe("g-is-both");
    expect(lostShareCombo({ budgetLost: 0.02, rankLost: 0.1 })?.code).toBe("g-is-low");
    expect(lostShareCombo({ budgetLost: null, rankLost: 0.1 })).toBeNull();
  });
});

describe("evaluateGoogleCampaign", () => {
  const base = { benchmark: bench, kind: "ecommerce" as const, targetCpa: 100, shares: null };

  it("refuses to judge below 300 impressions", () => {
    expect(codes(evaluateGoogleCampaign({ ...base, name: "X", cur: g({ impr: 100 }), prev: null }))).toEqual(["g-min-data"]);
  });

  it("flags tracking when clicks are flat and conversions fall", () => {
    const prev = g({ cost: 500, impr: 20000, clicks: 1000, conv: 20 });
    const cur = g({ cost: 500, impr: 20000, clicks: 1000, conv: 10 });
    expect(codes(evaluateGoogleCampaign({ ...base, name: "Arama_MarkaDışı", cur, prev }))).toContain("g-clicks-flat-conv-down");
  });

  it("CPC flat + CVR down + CPA up points to the site", () => {
    const prev = g({ cost: 1000, impr: 40000, clicks: 1000, conv: 40 });
    const cur = g({ cost: 1000, impr: 40000, clicks: 1000, conv: 20 });
    expect(codes(evaluateGoogleCampaign({ ...base, name: "Arama_MarkaDışı", cur, prev }))).toContain("g-cvr-down");
  });

  it("brand campaign losing budget share is critical", () => {
    const cur = g({ cost: 300, impr: 5000, clicks: 1500, conv: 30 });
    const f = evaluateGoogleCampaign({ ...base, name: "Arama_Marka", cur, prev: null, shares: { budgetLost: 0.1, rankLost: 0.05 } });
    expect(f.find((x) => x.code === "g-brand-budget")?.severity).toBe("critical");
  });

  it("recommends action when spend ≥ 2× CPA with no conversions (non-brand)", () => {
    const cur = g({ cost: 250, impr: 5000, clicks: 100, conv: 0 });
    expect(codes(evaluateGoogleCampaign({ ...base, name: "Arama_MarkaDışı", cur, prev: null }))).toContain("g-no-conv");
  });

  it("does not apply search CTR thresholds to PMax", () => {
    const cur = g({ cost: 100, impr: 10000, clicks: 100, conv: 5 });
    expect(codes(evaluateGoogleCampaign({ ...base, name: "PMax Feed", cur, prev: null }))).not.toContain("g-ctr-weak");
  });
});

describe("googleCampaignDecision", () => {
  const args = { benchmark: bench, kind: "ecommerce" as const, targetCpa: null, budgetLost: 0.15, name: "x" };
  it("waits for fewer than 14 days", () => {
    expect(googleCampaignDecision({ ...args, cur: g({ cost: 1000 }), daysOfData: 7 }).decision).toBe("wait");
  });
  it("scales strong ROAS with budget loss", () => {
    const cur = g({ cost: 1000, impr: 50000, clicks: 2000, conv: 60, convValue: 8000 });
    expect(googleCampaignDecision({ ...args, cur, daysOfData: 21 }).decision).toBe("scale");
  });
  it("closes weak campaigns only after 28+ days", () => {
    const cur = g({ cost: 1000, impr: 50000, clicks: 1000, conv: 10, convValue: 1500 });
    expect(googleCampaignDecision({ ...args, cur, daysOfData: 21 }).decision).toBe("fix");
    expect(googleCampaignDecision({ ...args, cur, daysOfData: 30 }).decision).toBe("close");
  });
});

describe("evaluateSearchTerms", () => {
  it("flags info-intent terms and zero-conversion spend, and suggests winners", () => {
    const m = evaluateSearchTerms({
      keywordTexts: new Set(["elbise"]),
      targetCpa: 100,
      benchmark: bench,
      rows: [
        { term: "elbise nedir", campaign: "c", adGroup: "a", totals: g({ cost: 250, impr: 500, clicks: 50 }) },
        { term: "kırmızı elbise", campaign: "c", adGroup: "a", totals: g({ cost: 80, impr: 900, clicks: 40, conv: 3 }) },
      ],
    });
    expect(codes(m.get("c~a~elbise nedir") ?? [])).toEqual(expect.arrayContaining(["g-term-info", "g-term-no-conv"]));
    expect(codes(m.get("c~a~kırmızı elbise") ?? [])).toContain("g-term-winner");
  });
  it("irrelevantSpendShare counts info-intent spend", () => {
    const r = irrelevantSpendShare([
      { term: "bedava elbise", campaign: "c", adGroup: "a", totals: g({ cost: 20 }) },
      { term: "elbise", campaign: "c", adGroup: "a", totals: g({ cost: 80 }) },
    ]);
    expect(Math.round(r.sharePct)).toBe(20);
  });
});

describe("evaluateKeywords", () => {
  it("flags zero-conversion spend and duplicates", () => {
    const { byKey } = evaluateKeywords({
      targetCpa: 100,
      benchmark: bench,
      rows: [
        { keyword: "elbise", matchType: "PHRASE", campaign: "c", adGroup: "a1", totals: g({ cost: 300 }) },
        { keyword: "elbise", matchType: "PHRASE", campaign: "c", adGroup: "a2", totals: g({ cost: 10, conv: 1 }) },
      ],
    });
    expect(codes(byKey.get("c~a1~elbise~PHRASE") ?? [])).toEqual(expect.arrayContaining(["g-kw-no-conv", "g-kw-dup"]));
  });
});

describe("addG", () => {
  it("accumulates", () => {
    const t = emptyG();
    addG(t, { cost: 1, impr: 2 });
    addG(t, { cost: 1, clicks: 3 });
    expect(t).toMatchObject({ cost: 2, impr: 2, clicks: 3 });
  });
});

describe("googleGoal (campaign structure → analysis goal)", () => {
  it("reads the bidding strategy first, then the name", () => {
    expect(googleGoal({ biddingStrategyType: "TARGET_SPEND", name: "Arama | Genel" })).toBe("traffic");
    expect(googleGoal({ biddingStrategyType: "TARGET_ROAS", name: "Trafik" })).toBe("sales");
    expect(googleGoal({ biddingStrategyType: "TARGET_IMPRESSION_SHARE", name: "Marka" })).toBe("other");
    expect(googleGoal({ biddingStrategyType: "MANUAL_CPC", name: "TR | Trafik | Blog" })).toBe("traffic");
    expect(googleGoal({ biddingStrategyType: "MAXIMIZE_CONVERSIONS", name: "Arama | Trafik" })).toBe("sales");
    expect(googleGoal({ biddingStrategyType: null, name: "Arama | Genel" })).toBe("sales");
    expect(googleGoal({ biddingStrategyType: null, name: "Randevu sayfası ziyareti" })).toBe("sales");
    expect(googleGoal({ biddingStrategyType: null, name: "Arama | Trafik" })).toBe("traffic");
  });
});

describe("traffic campaigns are judged by clicks, not conversions", () => {
  const trafficBench = g({ cost: 1000, impr: 40_000, clicks: 2000 });
  const cur = g({ cost: 900, impr: 20_000, clicks: 1000 });

  it("does not flag missing conversions or weak CVR", () => {
    const asTraffic = codes(evaluateGoogleCampaign({ cur, prev: null, benchmark: trafficBench, kind: "ecommerce", targetCpa: 100, name: "Arama | Genel", shares: null, goal: "traffic" }));
    expect(asTraffic).not.toContain("g-no-conv");
    expect(asTraffic).not.toContain("g-cvr-weak");
    expect(asTraffic).toContain("g-cpc-high");
    const asSales = codes(evaluateGoogleCampaign({ cur, prev: null, benchmark: trafficBench, kind: "ecommerce", targetCpa: 100, name: "Arama | Genel", shares: null }));
    expect(asSales).toContain("g-no-conv");
  });

  it("decides on CPC against the traffic average", () => {
    const d = { benchmark: trafficBench, kind: "ecommerce" as const, targetCpa: null, daysOfData: 30, name: "Trafik", goal: "traffic" as const };
    expect(googleCampaignDecision({ ...d, cur: g({ cost: 300, impr: 20_000, clicks: 1000 }), budgetLost: 0.2 }).decision).toBe("scale");
    expect(googleCampaignDecision({ ...d, cur: g({ cost: 480, impr: 20_000, clicks: 1000 }), budgetLost: 0 }).decision).toBe("keep");
    expect(googleCampaignDecision({ ...d, cur, budgetLost: 0 }).decision).toBe("close");
  });

  it("skips conversion rules for search terms and keywords of traffic campaigns", () => {
    const row = { term: "ürün fiyat", campaign: "Trafik", adGroup: "AG", totals: g({ cost: 500, impr: 1000, clicks: 200 }) };
    const sales = evaluateSearchTerms({ rows: [row], keywordTexts: new Set(), targetCpa: 100, benchmark: trafficBench });
    expect(codes(sales.get("Trafik~AG~ürün fiyat") ?? [])).toContain("g-term-no-conv");
    const traffic = evaluateSearchTerms({ rows: [{ ...row, goal: "traffic" }], keywordTexts: new Set(), targetCpa: 100, benchmark: trafficBench });
    expect(traffic.get("Trafik~AG~ürün fiyat") ?? []).toEqual([]);
  });
});

describe("ads / geo / auction control rules", () => {
  it("flags weak Search ad CTR and no-conversion ads", () => {
    const f = evaluateAds({
      rows: [
        {
          adId: "1",
          adName: "RSA A",
          campaign: "Arama",
          adGroup: "AG",
          channelType: "SEARCH",
          totals: g({ cost: 250, impr: 20_000, clicks: 100 }),
          goal: "sales",
        },
      ],
      targetCpa: 100,
      benchmark: bench,
    });
    expect(codes(f.get("1") ?? [])).toContain("g-ad-no-conv");
  });

  it("flags expensive geo EBM on sales campaigns", () => {
    const f = evaluateGeo({
      rows: [
        {
          id: "c~istanbul",
          locationName: "İstanbul",
          campaign: "PMax",
          channelType: "PERFORMANCE_MAX",
          totals: g({ cost: 500, impr: 10_000, clicks: 200, conv: 2 }),
          goal: "sales",
        },
        {
          id: "c~izmir",
          locationName: "İzmir",
          campaign: "PMax",
          channelType: "PERFORMANCE_MAX",
          totals: g({ cost: 100, impr: 5_000, clicks: 80, conv: 5 }),
          goal: "sales",
        },
      ],
      targetCpa: 50,
      benchmark: bench,
    });
    expect(codes(f.get("c~istanbul") ?? [])).toContain("g-geo-ebm-high");
  });

  it("flags rival auction share", () => {
    const { byKey, general } = evaluateAuction({
      rows: [
        {
          id: "c~rakip.com",
          campaign: "Arama Marka",
          domain: "rakip.com",
          searchImpressionShare: 0.4,
          overlapRate: 0.5,
          positionAboveRate: 0.5,
          outrankingShare: 0.4,
        },
      ],
    });
    expect(codes(byKey.get("c~rakip.com") ?? [])).toContain("g-auction-rival-share");
    expect(codes(byKey.get("c~rakip.com") ?? [])).toContain("g-auction-above");
    expect(general.length).toBe(0);
  });

  it("adds PMax EBM finding on expensive performance max", () => {
    const cur = g({ cost: 900, impr: 30_000, clicks: 600, conv: 10, convValue: 1000 });
    const f = codes(
      evaluateGoogleCampaign({
        cur,
        prev: null,
        benchmark: bench,
        kind: "ecommerce",
        targetCpa: 40,
        name: "PMax Feed",
        shares: null,
        goal: "sales",
        channelType: "PERFORMANCE_MAX",
      }),
    );
    expect(f).toContain("g-pmax-ebm-high");
  });
});
