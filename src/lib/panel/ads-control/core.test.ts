import { describe, expect, it } from "vitest";
import {
  addRow,
  assess,
  creativeInterest,
  destinationFromOptimization,
  destinationFromType,
  destinationFromUrl,
  emptyTotals,
  sumTotals,
  goalLabel,
  metaGoal,
  purchaseSignal,
  readsAsPurchase,
  metricsOf,
  previousRange,
  primaryConversions,
  resolveCreativeFormat,
  resolveStructure,
  salesLeadLabel,
  trafficCost,
  type Totals,
} from "./core";

function totals(p: Partial<Totals>): Totals {
  return { ...emptyTotals(), ...p };
}
const t = totals;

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

describe("sumTotals", () => {
  it("adds every counter so a campaign can roll up from its ad sets", () => {
    const sum = sumTotals([
      t({ spend: 5532, messagingStarts: 173, impressions: 1000 }),
      t({ spend: 4563, messagingStarts: 127, impressions: 800 }),
    ]);
    expect(sum.spend).toBe(10095);
    expect(sum.messagingStarts).toBe(300);
    expect(sum.impressions).toBe(1800);
    expect(sum.formLeads).toBe(0);
  });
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

describe("purchase vs lead", () => {
  it("keeps a sales objective as purchase on a lead-typed brand", () => {
    expect(purchaseSignal({ objective: "OUTCOME_SALES" })).toBe("purchase");
    expect(purchaseSignal({ objective: "PRODUCT_CATALOG_SALES" })).toBe("purchase");
    expect(purchaseSignal({ objective: "OUTCOME_SALES", name: "lead form", destination: "messaging" })).toBe("purchase");
    expect(purchaseSignal({ optimizationGoal: "VALUE" })).toBe("purchase");
    expect(purchaseSignal({ optimizationGoal: "MESSAGING_PURCHASE_CONVERSION" })).toBe("purchase");
  });

  it("does not call an explicit lead structure a purchase", () => {
    expect(purchaseSignal({ objective: "OUTCOME_LEADS", name: "Avantaj Satış" })).toBe("lead");
    expect(purchaseSignal({ objective: "LEAD_GENERATION" })).toBe("lead");
    expect(purchaseSignal({ objective: "MESSAGES" })).toBe("lead");
    expect(purchaseSignal({ optimizationGoal: "CONVERSATIONS" })).toBe("lead");
    expect(purchaseSignal({ optimizationGoal: "LEAD_GENERATION" })).toBe("lead");
    expect(purchaseSignal({ destination: "form", name: "Satış" })).toBe("lead");
    expect(purchaseSignal({ destination: "messaging" })).toBe("lead");
  });

  it("uses the name or purchase results only when the objective is silent", () => {
    expect(purchaseSignal({ name: "Avantaj Satış" })).toBe("purchase");
    expect(purchaseSignal({ name: "Lead Form" })).toBe("lead");
    expect(purchaseSignal({ name: "Dönüşüm kampanyası" })).toBe("unknown");
    expect(purchaseSignal({ name: "WhatsApp Satış" })).toBe("unknown");
    expect(purchaseSignal({ purchases: 4 })).toBe("purchase");
    expect(purchaseSignal({ formLeads: 3 })).toBe("lead");
    expect(purchaseSignal({ messagingStarts: 2, purchases: 1 })).toBe("unknown");
    expect(purchaseSignal({})).toBe("unknown");
  });

  it("inherits a purchase campaign when the child row has no structure", () => {
    const parent = { id: "c1", objective: "OUTCOME_SALES" };
    expect(readsAsPurchase({ id: "a1", campaignId: "c1" }, [parent])).toBe(true);
    expect(readsAsPurchase({ id: "a2", campaignId: "c1", objective: "OUTCOME_LEADS" }, [parent])).toBe(false);
  });
});

describe("structure → goal", () => {
  it("maps Meta objectives and falls back to the campaign name", () => {
    expect(metaGoal("OUTCOME_TRAFFIC")).toBe("traffic");
    expect(metaGoal("OUTCOME_TRAFFIC", "IG | Trafik | Profil")).toBe("profile");
    expect(metaGoal("OUTCOME_SALES")).toBe("sales");
    expect(metaGoal("OUTCOME_AWARENESS")).toBe("other");
    expect(metaGoal("", "TR | Trafik | Blog")).toBe("traffic");
    expect(metaGoal("", "Instagram profil ziyaret")).toBe("profile");
    expect(metaGoal(null, "isimsiz")).toBe("sales");
  });

  it("classifies destinations from Meta destination_type and creative links", () => {
    expect(destinationFromType("INSTAGRAM_PROFILE")).toBe("profile");
    expect(destinationFromType("WEBSITE")).toBe("website");
    expect(destinationFromType("WHATSAPP")).toBe("messaging");
    expect(destinationFromType("")).toBeNull();
    expect(destinationFromUrl("https://www.instagram.com/marka/")).toBe("profile");
    expect(destinationFromUrl("https://marka.com/urun?x=1")).toBe("website");
    expect(destinationFromUrl("https://wa.me/905550000000")).toBe("messaging");
    expect(destinationFromUrl("not a url")).toBeNull();
  });

  it("reads the ad set structure: optimization goal and destination win over the objective", () => {
    const profile = resolveStructure({ objective: "OUTCOME_TRAFFIC", optimizationGoal: "PROFILE_VISIT", destinationType: "INSTAGRAM_PROFILE" });
    expect(profile).toMatchObject({ goal: "profile", destination: "profile", inferred: false });

    const web = resolveStructure({ objective: "OUTCOME_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", destinationType: "WEBSITE" });
    expect(web).toMatchObject({ goal: "traffic", destination: "website" });

    // Etkileşim hedefli kampanya ama set mesajlaşma dönüşümüne optimize: dönüşüm KPI'ları.
    const msg = resolveStructure({ objective: "OUTCOME_ENGAGEMENT", optimizationGoal: "CONVERSATIONS", destinationType: "WHATSAPP" });
    expect(msg).toMatchObject({ goal: "sales", destination: "messaging" });

    // LINK_CLICKS + WhatsApp → trafik sayılmaz; mesaj CPA.
    const waClick = resolveStructure({
      objective: "OUTCOME_TRAFFIC",
      optimizationGoal: "LINK_CLICKS",
      destinationType: "WHATSAPP",
    });
    expect(waClick).toMatchObject({ goal: "sales", destination: "messaging" });

    // Instagram profil yönlendirme → IG trafik (web LPV yok).
    const ig = resolveStructure({
      objective: "OUTCOME_TRAFFIC",
      optimizationGoal: "LINK_CLICKS",
      destinationType: "INSTAGRAM_PROFILE",
    });
    expect(ig).toMatchObject({ goal: "profile", destination: "profile" });
  });

  it("infers the structure when ad set fields are not synced yet", () => {
    const ig = resolveStructure({ objective: "OUTCOME_TRAFFIC", linkUrls: ["https://instagram.com/marka", null] });
    expect(ig).toMatchObject({ goal: "profile", destination: "profile", inferred: true });

    const web = resolveStructure({ objective: "OUTCOME_TRAFFIC", lpv: 120 });
    expect(web).toMatchObject({ goal: "traffic", destination: "website", inferred: true });

    // Etkileşim hedefi + markanın dönüşümünü üretiyor → dönüşüm hedefli okunur.
    expect(resolveStructure({ objective: "OUTCOME_ENGAGEMENT", conversions: 12 }).goal).toBe("sales");
    expect(resolveStructure({ objective: "OUTCOME_ENGAGEMENT", conversions: 0 }).goal).toBe("other");
  });

  it("separates form lead vs messaging when destination_type is missing", () => {
    expect(
      resolveStructure({
        objective: "OUTCOME_LEADS",
        optimizationGoal: "LEAD_GENERATION",
      }),
    ).toMatchObject({ goal: "sales", destination: "form" });

    expect(
      resolveStructure({
        objective: "OUTCOME_ENGAGEMENT",
        optimizationGoal: "CONVERSATIONS",
      }),
    ).toMatchObject({ goal: "sales", destination: "messaging" });

    expect(
      resolveStructure({
        objective: "MESSAGES",
        optimizationGoal: "LINK_CLICKS",
      }),
    ).toMatchObject({ goal: "sales", destination: "messaging" });

    expect(
      destinationFromOptimization({
        optimizationGoal: "QUALITY_LEAD",
      }),
    ).toBe("form");
    expect(
      destinationFromOptimization({
        name: "TR | WP | Mesaj",
      }),
    ).toBe("messaging");
    expect(
      destinationFromOptimization({
        name: "TR | Anlık Form | Lead",
      }),
    ).toBe("form");
    // OUTCOME_LEADS tek başına form/WP ayırt etmez.
    expect(
      destinationFromOptimization({
        objective: "OUTCOME_LEADS",
      }),
    ).toBeNull();
  });
});

describe("assess by goal", () => {
  const trafficBench = t({ spend: 1000, impressions: 200_000, reach: 100_000, clicks: 6000, linkClicks: 4000, lpv: 3200 });

  it("judges a traffic row by visit (LPV) cost, not by conversions", () => {
    // Dönüşüm yok ama ziyaret ucuz: satış mantığında "kötü" olurdu.
    const cheap = t({ spend: 500, impressions: 100_000, reach: 60_000, clicks: 3200, linkClicks: 2500, lpv: 2200 });
    const a = assess({ cur: cheap, benchmark: trafficBench, kind: "ecommerce", minSpend: 100, goal: "traffic", destination: "website" });
    expect(a.verdict).toBe("good");
    expect(a.reasons[0]).toContain("Web ziyaret (LPV) maliyeti");

    const asSales = assess({ cur: cheap, benchmark: trafficBench, kind: "ecommerce", minSpend: 100 });
    expect(asSales.verdict).toBe("bad");
  });

  it("downgrades traffic when clicks do not reach the page", () => {
    const leaky = t({ spend: 500, impressions: 100_000, reach: 60_000, clicks: 4000, linkClicks: 3500, lpv: 2000 });
    const a = assess({ cur: leaky, benchmark: trafficBench, kind: "ecommerce", minSpend: 100, goal: "traffic", destination: "website" });
    expect(a.verdict).toBe("watch");
    expect(a.reasons.join(" ")).toContain("sayfaya ulaşıyor");
  });

  it("Instagram traffic ignores LPV: visit cost on link clicks", () => {
    const profileBench = t({ spend: 1000, impressions: 200_000, reach: 100_000, clicks: 5000, linkClicks: 2000 });
    const cur = t({ spend: 300, impressions: 60_000, reach: 40_000, clicks: 1500, linkClicks: 900 });
    const a = assess({ cur, benchmark: profileBench, kind: "ecommerce", minSpend: 100, goal: "profile", destination: "profile" });
    expect(a.verdict).toBe("good");
    expect(a.reasons[0]).toContain("Instagram ziyaret maliyeti");
    expect(a.reasons.join(" ")).not.toContain("sayfaya ulaşıyor");
  });

  it("keeps website and Instagram traffic in separate structure goals", () => {
    expect(goalLabel("traffic", "ecommerce")).toBe("Web sitesi trafik");
    expect(goalLabel("profile", "ecommerce")).toBe("Instagram trafik");
    const namedIg = resolveStructure({
      objective: "OUTCOME_TRAFFIC",
      name: "TR | IG Trafik | Profil",
    });
    expect(namedIg).toMatchObject({ goal: "profile", destination: "profile" });
  });

  it("trafficCost compares both sides on the same basis", () => {
    const withLpv = t({ spend: 100, clicks: 80, linkClicks: 50, lpv: 40 });
    const noLpv = t({ spend: 100, clicks: 80, linkClicks: 50 });
    expect(trafficCost(withLpv, withLpv).basis).toBe("lpv");
    expect(trafficCost(withLpv, noLpv).basis).toBe("link");
    expect(trafficCost(withLpv, withLpv, { lpv: false }).basis).toBe("link");
  });
});

describe("creativeInterest parts", () => {
  it("returns component ratios and the weakest part", () => {
    const benchC = t({ impressions: 100_000, clicks: 2000, linkClicks: 1000, videoPlay: 30_000, engagement: 5000 });
    const weakHook = t({ impressions: 10_000, clicks: 220, linkClicks: 110, videoPlay: 900, engagement: 480 });
    const r = creativeInterest({ cur: weakHook, benchmark: benchC, format: "video" });
    expect(r.weakest).toBe("hook");
    expect(r.parts.hook).toBeCloseTo(0.3, 5);
    expect(r.parts.ctr).toBeCloseTo(1.1, 5);
  });

  it("skips hook for image creatives", () => {
    const benchC = t({ impressions: 100_000, clicks: 2000, linkClicks: 1000, videoPlay: 30_000, engagement: 5000 });
    const img = t({ impressions: 10_000, clicks: 220, linkClicks: 110, videoPlay: 0, engagement: 200 });
    const r = creativeInterest({ cur: img, benchmark: benchC, format: "image" });
    expect(r.parts.hook).toBeNull();
    expect(r.parts.ctr).not.toBeNull();
    expect(r.parts.engagement).not.toBeNull();
  });
});

describe("creative format + sales destination KPI", () => {
  it("classifies video/image from object_type and play signal", () => {
    expect(resolveCreativeFormat({ objectType: "VIDEO" })).toBe("video");
    expect(resolveCreativeFormat({ objectType: "SHARE" })).toBe("image");
    expect(resolveCreativeFormat({ videoPlay: 2000, impressions: 10_000 })).toBe("video");
    expect(resolveCreativeFormat({ videoPlay: 10, impressions: 10_000 })).toBe("image");
  });

  it("uses messaging/form conversion counters and labels", () => {
    const row = t({ conversions: 1, messagingStarts: 12, formLeads: 8 });
    expect(primaryConversions(row, "messaging")).toBe(12);
    expect(primaryConversions(row, "form")).toBe(8);
    expect(primaryConversions(row, "website")).toBe(1);
    expect(salesLeadLabel("lead", "messaging")).toBe("Mesaj CPA");
    expect(salesLeadLabel("lead", "form")).toBe("Form CPA");
    expect(salesLeadLabel("ecommerce", "website")).toBe("ROAS");
  });

  it("judges WhatsApp sales by message CPA, not website ROAS", () => {
    const peer = t({ spend: 1000, impressions: 100_000, reach: 50_000, clicks: 2000, conversions: 50, messagingStarts: 50 });
    const cheap = t({ spend: 200, impressions: 20_000, reach: 10_000, clicks: 400, conversions: 0, messagingStarts: 20 });
    const a = assess({
      cur: cheap,
      benchmark: peer,
      kind: "ecommerce",
      minSpend: 100,
      goal: "sales",
      destination: "messaging",
      format: "image",
    });
    expect(a.verdict).toBe("good");
    expect(a.reasons[0]).toMatch(/Mesaj CPA/);
  });
});
