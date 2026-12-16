import { describe, expect, it } from "vitest";
import { countsAsPanelConversion, isGooglePageVisit } from "@/lib/panel/classify-conversion";
import {
  costPerLead,
  displayCampaignName,
  metaLeads,
  resolveGoogleLeadDemand,
} from "./lead";

describe("metaLeads", () => {
  it("sums messages and form leads", () => {
    expect(metaLeads({ messages: 452, formLeads: 685 })).toBe(1137);
  });

  it("falls back to conv when parts missing", () => {
    expect(metaLeads({ conv: 10 })).toBe(10);
    expect(metaLeads({ messages: 0, formLeads: 0, conv: 10 })).toBe(10);
  });
});

describe("costPerLead", () => {
  it("divides spend by leads", () => {
    expect(costPerLead(63_770, 86)).toBeCloseTo(742, 0);
    expect(costPerLead(100, 0)).toBeNull();
  });
});

describe("google page visits", () => {
  it("does not count appointment URL as a lead", () => {
    expect(isGooglePageVisit("Randevu Url 593 240926")).toBe(true);
    expect(
      countsAsPanelConversion(
        "lead",
        "BOOK_APPOINTMENT",
        "Randevu Url 593 240926",
      ),
    ).toBe(false);
    expect(
      countsAsPanelConversion("lead", "PHONE_CALL_LEAD", "All Telefon Butonu"),
    ).toBe(true);
  });

  it("splits qualified conversions from page visits", () => {
    const demand = resolveGoogleLeadDemand(
      [
        { name: "Randevu Url 593 240926", count: 235, source: "Google Ads" },
        { name: "All Telefon Butonu 593", count: 30, source: "Google Ads" },
        { name: "İletişim formu", count: 18, source: "Google Ads" },
      ],
      283,
    );
    expect(demand.qualified).toBe(48);
    expect(demand.pageVisits).toBe(235);
    expect(demand.comparable).toBe(false);
  });
});

describe("displayCampaignName", () => {
  it("strips 593 / LEAD / date codes", () => {
    expect(
      displayCampaignName("593 / Bulgaristan / Obezite LEAD 15102026"),
    ).toBe("Bulgaristan · Obezite");
  });
});
