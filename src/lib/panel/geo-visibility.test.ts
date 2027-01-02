import { describe, expect, it } from "vitest";
import {
  buildGeoVisibility,
  checkInputError,
  parseCompetitors,
  type GeoCheckRow,
  type GeoState,
} from "./geo-visibility";

const check = (o: Partial<GeoCheckRow>): GeoCheckRow => ({
  questionId: "q1",
  month: "2026-12",
  platform: "chatgpt",
  runs: 3,
  mentions: 0,
  citations: 0,
  competitors: [],
  ...o,
});
const state = (checks: GeoCheckRow[]): GeoState => ({
  questions: [
    { id: "q1", text: "bir", active: true },
    { id: "q2", text: "iki", active: true },
  ],
  checks,
  actions: [],
});

describe("buildGeoVisibility", () => {
  it("ölçüm yoksa null döner", () => {
    expect(buildGeoVisibility(state([]), "Marka")).toBeNull();
  });

  it("oranı hesaplar, ilk ölçümde değişim vermez", () => {
    const v = buildGeoVisibility(state([check({ mentions: 2, citations: 1 })]), "Marka")!;
    expect(v.rate).toBe(66.7);
    expect(v.citationRate).toBe(33.3);
    expect(v.rateChange).toBeNull();
    expect(v.table[0]!.cells[0]!.change).toBeNull();
  });

  it("değişimi yalnız iki ayda da ölçülen sorulardan hesaplar", () => {
    const v = buildGeoVisibility(
      state([
        check({ month: "2026-10", mentions: 0 }),
        check({ mentions: 3 }),
        // Yeni eklenen soru: oranı etkiler, değişimi etkilemez.
        check({ questionId: "q2", mentions: 0 }),
      ]),
      "Marka",
    )!;
    expect(v.rate).toBe(50);
    expect(v.rateChange).toBe(100);
    expect(v.previousMonth).toBe("2026-10");
    expect(v.series).toEqual([
      { month: "2026-10", rate: 0, citationRate: 0 },
      { month: "2026-11", rate: null, citationRate: null },
      { month: "2026-12", rate: 100 / 2, citationRate: 0 },
    ]);
    expect(v.table[0]!.cells[0]!.change).toBe("new");
  });

  it("rakipleri harf farkını yok sayarak toplar", () => {
    const v = buildGeoVisibility(
      state([
        check({ mentions: 1, competitors: ["İpekyol", "Marka"] }),
        check({ platform: "gemini", competitors: ["ipekyol"] }),
      ]),
      "MARKA",
    )!;
    expect(v.rivals).toEqual([
      { name: "İpekyol", count: 2, self: false },
      { name: "MARKA", count: 1, self: true },
    ]);
  });
});

describe("giriş kontrolü", () => {
  it("tutarsız sayıları reddeder", () => {
    expect(checkInputError(check({ runs: 0 }))).not.toBeNull();
    expect(checkInputError(check({ mentions: 4 }))).not.toBeNull();
    expect(checkInputError(check({ mentions: 1.5 }))).not.toBeNull();
    expect(checkInputError(check({ runs: NaN }))).not.toBeNull();
    expect(checkInputError(check({ mentions: 3, citations: 3 }))).toBeNull();
  });
  it("rakip adlarını ayırır ve tekrarı atar", () => {
    expect(parseCompetitors("Vakko,  Beymen , vakko,,")).toEqual(["Vakko", "Beymen"]);
  });
});
