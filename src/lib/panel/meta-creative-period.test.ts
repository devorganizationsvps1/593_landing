import { describe, expect, it } from "vitest";
import {
  adSetStructureChanged,
  creativeIdentityChanged,
  isMeaningfulChangeSince,
  planAdSetPeriodUpdate,
  planCreativePeriodUpdate,
  summarizeAdSetChange,
  summarizeCreativeChange,
} from "./meta-creative-period";

describe("creativeIdentityChanged", () => {
  it("ignores newly filled empty fields", () => {
    expect(
      creativeIdentityChanged(
        { creativeId: "c1", imageHash: "", effectiveObjectStoryId: "" },
        { creativeId: "c1", imageHash: "abc", effectiveObjectStoryId: "1_2" },
      ),
    ).toBe(false);
  });

  it("detects creativeId change", () => {
    expect(
      creativeIdentityChanged(
        { creativeId: "c1", imageHash: "a", effectiveObjectStoryId: "" },
        { creativeId: "c2", imageHash: "a", effectiveObjectStoryId: "" },
      ),
    ).toBe(true);
  });
});

describe("planCreativePeriodUpdate", () => {
  it("seeds epoch when no open period", () => {
    const plan = planCreativePeriodUpdate({
      todayYmd: "2026-12-10",
      previous: null,
      next: { creativeId: "c1", imageHash: "", effectiveObjectStoryId: "" },
      hasOpenPeriod: false,
    });
    expect(plan.openFrom).toBe("2000-01-01");
    expect(plan.closeValidTo).toBeNull();
  });

  it("closes and reopens on identity change", () => {
    const plan = planCreativePeriodUpdate({
      todayYmd: "2026-12-10",
      previous: { creativeId: "c1", imageHash: "a", effectiveObjectStoryId: "" },
      next: { creativeId: "c2", imageHash: "b", effectiveObjectStoryId: "" },
      hasOpenPeriod: true,
    });
    expect(plan.closeValidTo).toBe("2026-12-09");
    expect(plan.openFrom).toBe("2026-12-10");
    expect(plan.openIdentity?.creativeId).toBe("c2");
  });
});

describe("ad set structure periods", () => {
  it("detects optimization / destination change", () => {
    expect(
      adSetStructureChanged(
        {
          optimizationGoal: "LINK_CLICKS",
          destinationType: "WEBSITE",
          dailyBudgetMinor: "1000",
          lifetimeBudgetMinor: "",
        },
        {
          optimizationGoal: "LANDING_PAGE_VIEWS",
          destinationType: "WEBSITE",
          dailyBudgetMinor: "1000",
          lifetimeBudgetMinor: "",
        },
      ),
    ).toBe(true);
  });

  it("plans cutover for structure change", () => {
    const plan = planAdSetPeriodUpdate({
      todayYmd: "2026-12-10",
      previous: {
        optimizationGoal: "LINK_CLICKS",
        destinationType: "WEBSITE",
        dailyBudgetMinor: "1000",
        lifetimeBudgetMinor: "",
      },
      next: {
        optimizationGoal: "LINK_CLICKS",
        destinationType: "INSTAGRAM_PROFILE",
        dailyBudgetMinor: "1000",
        lifetimeBudgetMinor: "",
      },
      hasOpenPeriod: true,
    });
    expect(plan.openFrom).toBe("2026-12-10");
    expect(isMeaningfulChangeSince(plan.openFrom)).toBe(true);
  });

  it("summarizes creative and ad set diffs in Turkish", () => {
    expect(
      summarizeCreativeChange(
        { creativeId: "111122223333", imageHash: "aaa", effectiveObjectStoryId: "" },
        { creativeId: "999988887777", imageHash: "bbb", effectiveObjectStoryId: "" },
      ),
    ).toContain("kreatif");
    expect(
      summarizeAdSetChange(
        {
          optimizationGoal: "LINK_CLICKS",
          destinationType: "WEBSITE",
          dailyBudgetMinor: "1000",
          lifetimeBudgetMinor: "",
        },
        {
          optimizationGoal: "LANDING_PAGE_VIEWS",
          destinationType: "WEBSITE",
          dailyBudgetMinor: "1000",
          lifetimeBudgetMinor: "",
        },
      ),
    ).toContain("optimizasyon");
  });
});
