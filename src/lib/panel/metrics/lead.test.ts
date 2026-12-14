import { describe, expect, it } from "vitest";
import { costPerLead, displayCampaignName, metaLeads } from "./lead";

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

describe("displayCampaignName", () => {
  it("strips 593 / LEAD / date codes", () => {
    expect(
      displayCampaignName("593 / Bulgaristan / Obezite LEAD 15102026"),
    ).toBe("Bulgaristan · Obezite");
  });
});
