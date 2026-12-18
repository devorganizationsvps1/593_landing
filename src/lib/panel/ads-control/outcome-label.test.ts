import { describe, expect, it } from "vitest";
import { emptyTotals, type Totals } from "./core";
import { outcomeLabel } from "./outcome-label";

const t = (p: Partial<Totals>): Totals => ({ ...emptyTotals(), ...p });

describe("outcomeLabel", () => {
  it("never shows sales on a traffic ad, even for an e-commerce brand", () => {
    const web = outcomeLabel("ecommerce", "website", t({ spend: 664, clicks: 223, linkClicks: 200, lpv: 160 }), "TRY", "traffic");
    expect(web.resultLabel).toBe("Web ziyareti (LPV)");
    expect(web.resultCount).toBe(160);
    expect(web.yieldLabel).toBe("Ziyaret maliyeti");

    const ig = outcomeLabel("ecommerce", "profile", t({ spend: 1919, clicks: 713, linkClicks: 600 }), "TRY", "profile");
    expect(ig.resultLabel).toBe("IG ziyareti");
    expect(ig.resultCount).toBe(600);
    expect(ig.yieldLabel).toBe("IG ziyaret maliyeti");

    for (const o of [web, ig]) {
      expect(`${o.resultLabel} ${o.yieldLabel}`).not.toMatch(/Satış|Getiri|ROAS/);
    }
  });

  it("falls back to link clicks when the website has no LPV", () => {
    const o = outcomeLabel("ecommerce", "website", t({ spend: 100, clicks: 60, linkClicks: 50 }), "TRY", "traffic");
    expect(o.resultLabel).toBe("Bağlantı tıklaması");
    expect(o.resultCount).toBe(50);
  });

  it("uses clicks as the shared base for a campaign mixing web and Instagram sets", () => {
    const o = outcomeLabel("ecommerce", "profile", t({ spend: 2583, clicks: 936, linkClicks: 800, lpv: 160 }), "TRY", "profile", true);
    expect(o.resultLabel).toBe("Ziyaret (tıklama)");
    expect(o.resultCount).toBe(800);
  });

  it("reads awareness by impressions and CPM", () => {
    const o = outcomeLabel("ecommerce", "unknown", t({ spend: 50, impressions: 10_000 }), "TRY", "other");
    expect(o.resultLabel).toBe("Gösterim");
    expect(o.yieldLabel).toBe("CPM");
  });

  it("keeps the sales labels for sales goals", () => {
    expect(outcomeLabel("ecommerce", "website", t({ spend: 100, conversions: 2, convValue: 400 })).resultLabel).toBe("Satış");
    expect(outcomeLabel("lead", "form", t({ spend: 100, formLeads: 4 }), "TRY", "sales").resultLabel).toBe("Form lead");
  });
});
