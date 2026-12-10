import { describe, expect, it } from "vitest";
import {
  addG,
  emptyG,
  evaluateGoogleCampaign,
  evaluateKeywords,
  evaluateSearchTerms,
  googleCampaignDecision,
  irrelevantSpendShare,
  isBrandCampaign,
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
    expect(isBrandCampaign("Search | non-brand")).toBe(false);
    expect(isPmaxCampaign("PMax - Feed 1")).toBe(true);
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
