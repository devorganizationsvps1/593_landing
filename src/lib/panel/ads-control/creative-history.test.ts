import { describe, expect, it } from "vitest";
import { buildCreativeHistory, daysSinceChange } from "./creative-history";

const day = (date: string, spend: number, clicks = 20) => ({
  date,
  raw: { spend, impressions: 1000, reach: 800, clicks, conversions: 2, convValue: 0 },
});
const base = { destination: "website", format: "image" } as const;

describe("buildCreativeHistory", () => {
  const rows = [
    day("2026-08-01", 999),
    day("2026-12-01", 100), day("2026-12-02", 100),
    day("2026-12-03", 50, 40), day("2026-12-04", 50, 40), day("2026-12-05", 50, 40),
    day("2026-12-06", 70),
  ];
  const starts = ["2026-12-06", "2000-01-01", "2026-12-03"];

  it("her günü tek sürüme yazar, değişiklik günü yeni sürümündür", () => {
    const v = buildCreativeHistory({ ...base, starts, rows, endDate: "2026-12-06" });
    expect(v.map((x) => [x.no, x.from, x.to, x.totals.spend, x.activeDays])).toEqual([
      [3, "2026-12-06", null, 70, 1],
      [2, "2026-12-03", "2026-12-05", 150, 3],
      [1, null, "2026-12-02", 200, 2],
    ]);
    expect(v.map((x) => x.early)).toEqual([true, false, true]);
    expect(v[1].metrics.ctrEff).toBe(4);
  });

  it("dönem sonundan sonraki değişikliği saymaz", () => {
    const v = buildCreativeHistory({ ...base, starts, rows, endDate: "2026-12-04" });
    expect(v.map((x) => [x.from, x.totals.spend])).toEqual([["2026-12-03", 100], [null, 200]]);
    expect(daysSinceChange(v[0], "2026-12-04")).toBe(2);
  });

  it("değişiklik yoksa boş döner", () => {
    expect(buildCreativeHistory({ ...base, starts: ["2000-01-01"], rows, endDate: "2026-12-06" })).toEqual([]);
  });
});
