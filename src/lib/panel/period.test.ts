import { describe, expect, it } from "vitest";
import { buildPeriodHref } from "@/lib/panel/period";

describe("buildPeriodHref", () => {
  it("preserves brand (and other) query params when changing period", () => {
    const href = buildPeriodHref(
      "/panel/kontrol",
      { period: "7d" },
      "brand=mareen&period=mtd",
    );
    expect(href).toBe("/panel/kontrol?brand=mareen&period=7d");
  });

  it("drops start/end when leaving custom period", () => {
    const href = buildPeriodHref(
      "/panel/kontrol",
      { period: "mtd" },
      "brand=bahex&period=custom&start=2026-01-01&end=2026-01-10",
    );
    expect(href).toBe("/panel/kontrol?brand=bahex&period=mtd");
  });

  it("sets start/end for custom and keeps brand", () => {
    const href = buildPeriodHref(
      "/panel/kontrol",
      { period: "custom", start: "2026-12-01", end: "2026-12-10" },
      "brand=bahex&period=7d",
    );
    expect(href).toBe(
      "/panel/kontrol?brand=bahex&period=custom&start=2026-12-01&end=2026-12-10",
    );
  });

  it("builds a clean period URL when no current search is given", () => {
    expect(buildPeriodHref("/panel/butce", { period: "mtd" })).toBe(
      "/panel/butce?period=mtd",
    );
  });
});
