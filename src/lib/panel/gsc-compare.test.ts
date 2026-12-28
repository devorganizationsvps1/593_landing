import { describe, expect, it } from "vitest";
import { gscPreviousRange, gscTotals, risingQueries } from "./gsc-compare";

const row = (key: string, clicks: number, impressions = 100, position = 5) => ({ keys: [key], clicks, impressions, ctr: 0, position });

describe("arama karşılaştırması", () => {
  it("önceki dönem yalnız verisi olan gün kadar uzundur", () => {
    expect(gscPreviousRange("2026-12-08", [row("2026-12-08", 1), row("2026-12-12", 1)])).toEqual({ from: "2026-12-03", to: "2026-12-07" });
    expect(gscPreviousRange("2026-12-08", [])).toBeNull();
  });

  it("konum gösterime göre ağırlıklanır", () => {
    expect(gscTotals([row("a", 5, 300, 2), row("b", 5, 100, 6)])).toEqual({ clicks: 10, impressions: 400, ctr: 0.025, position: 3 });
    expect(gscTotals([]).position).toBeNull();
  });

  it("yükselen arama iki dönemde de görünmüş olmalı", () => {
    const r = risingQueries([row("a", 10), row("b", 30), row("yeni", 50), row("c", 6)], [row("a", 4), row("b", 5), row("c", 5)]);
    expect(r.map((x) => x.query)).toEqual(["b", "a"]);
  });
});
