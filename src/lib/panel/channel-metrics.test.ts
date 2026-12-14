import { describe, expect, it } from "vitest";
import { channelHasMetrics } from "./channel-metrics";
import type { MockTenantBundle } from "./mock-data";

function emptyAccount() {
  return {
    campaign: "x",
    spend: 0,
    impr: 0,
    clicks: 0,
    conv: 0,
    convValue: 0,
  };
}

function baseBundle(): MockTenantBundle {
  return {
    tenant: {
      slug: "t",
      name: "T",
      type: "lead",
      currency: "TRY",
      metaAccountId: null,
      disabledIntegrations: [],
      mapping: null,
      timezone: "Europe/Istanbul",
    },
    health: "ok",
    current: {
      from: "2026-01-01",
      to: "2026-01-31",
      account: emptyAccount(),
      campaigns: [],
    },
    previous: {
      from: "2025-12-01",
      to: "2025-12-31",
      account: emptyAccount(),
      campaigns: [],
    },
    metaCurrent: {
      from: "2026-01-01",
      to: "2026-01-31",
      account: { ...emptyAccount(), campaign: "Meta toplam" },
      campaigns: [],
    },
    metaPrevious: {
      from: "2025-12-01",
      to: "2025-12-31",
      account: { ...emptyAccount(), campaign: "Meta toplam" },
      campaigns: [],
    },
    syncJobs: [],
    alerts: [],
    metaDaily: [],
    googleDaily: [],
  } as unknown as MockTenantBundle;
}

describe("channelHasMetrics", () => {
  it("is false when empty", () => {
    expect(channelHasMetrics(baseBundle(), "meta")).toBe(false);
    expect(channelHasMetrics(baseBundle(), "google")).toBe(false);
  });

  it("detects meta spend / campaigns / ads", () => {
    const withSpend = baseBundle();
    withSpend.metaCurrent.account.spend = 10;
    expect(channelHasMetrics(withSpend, "meta")).toBe(true);

    const withCamp = baseBundle();
    withCamp.metaCurrent.campaigns = [
      { ...emptyAccount(), campaign: "C1", campaignId: "1" },
    ];
    expect(channelHasMetrics(withCamp, "meta")).toBe(true);

    const withAds = baseBundle();
    withAds.metaAds = [{ adId: "a1", spend: 5, impr: 100 } as never];
    expect(channelHasMetrics(withAds, "meta")).toBe(true);

    const emptyAds = baseBundle();
    emptyAds.metaAds = [{ adId: "a1", spend: 0, impr: 0 } as never];
    expect(channelHasMetrics(emptyAds, "meta")).toBe(false);
  });
});
