import { describe, expect, it } from "vitest";
import type { GscRow } from "@/lib/integrations/google/gsc";
import { isQuestionQuery } from "./ai-search";
import {
  brandTerms,
  genAiMonths,
  geoTasks,
  opportunityScore,
  potentialQueries,
  queryIntent,
  queryKey,
  questionStatuses,
} from "./geo-queries";
import type { GeoCheckRow, GeoState } from "./geo-visibility";

const row = (query: string, impressions: number, position = 8, page?: string): GscRow => ({
  keys: page ? [query, page] : [query],
  clicks: 1,
  impressions,
  ctr: 0,
  position,
});
const check = (questionId: string, over: Partial<GeoCheckRow> = {}): GeoCheckRow => ({
  questionId,
  month: "2026-12",
  platform: "chatgpt",
  runs: 3,
  mentions: 0,
  citations: 0,
  competitors: [],
  ...over,
});
const state = (ids: string[], checks: GeoCheckRow[]): GeoState => ({
  questions: ids.map((id) => ({ id, text: `Soru ${id}?`, active: true })),
  checks,
  actions: [],
});

describe("isQuestionQuery", () => {
  it("Türkçe harfle başlayan veya biten soru kelimelerini tanır", () => {
    for (const q of ["ipek pahalı mı", "şal kaç tl", "ipek saten farkı", "öneri şal", "bu iyi mi?"]) {
      expect(isQuestionQuery(q), q).toBe(true);
    }
  });
  it("kelime içindeki eşleşmeyi saymaz", () => {
    for (const q of ["kimono modelleri", "mimari çizim", "akım"]) expect(isQuestionQuery(q), q).toBe(false);
  });
});

describe("questionStatuses", () => {
  it("son ölçüme göre beş durumu ayırır", () => {
    const s = questionStatuses(
      state(["a", "b", "c", "d", "e"], [
        check("a", { mentions: 1, citations: 1 }),
        check("b", { mentions: 2 }),
        check("c", { competitors: ["Rakip"] }),
        check("d", { competitors: ["marka"] }),
      ]),
      "Marka",
    );
    expect(s.map((r) => r.status)).toEqual(["cited", "mentioned", "rival", "none", "unmeasured"]);
  });
  it("eski aydaki başarı güncel durumu değiştirmez, geçmişte kalır", () => {
    const [r] = questionStatuses(
      state(["a"], [check("a", { month: "2026-11", citations: 2, mentions: 2 }), check("a", { competitors: ["X"] })]),
      "Marka",
    );
    expect(r).toMatchObject({ status: "rival", month: "2026-12", rivals: ["X"] });
    expect(r!.history.map((h) => h.mentions)).toEqual([2, 0]);
  });
  it("Google gösterimini yalnız aynı sorguyla eşleştirir", () => {
    const [a, b] = questionStatuses(state(["a", "b"], []), "Marka", [{ query: "soru a", impressions: 40 }]);
    expect([a!.impressions, b!.impressions]).toEqual([40, null]);
  });
});

describe("potentialQueries", () => {
  const brands = brandTerms("593 eMarketing", "https://www.593emarketing.com/");
  it("marka adının bitişik ve ayrı yazımını tanır", () => {
    expect(queryIntent("593emarketing yorumları", brands)).toBe("brand");
    expect(queryIntent("593 emarketing", brands)).toBe("brand");
    expect(queryIntent("en iyi ajans hangisi", brands)).toBe("compare");
    expect(queryIntent("reklam ajansı fiyatları", brands)).toBe("buy");
    expect(queryIntent("reklam nasıl verilir", brands)).toBe("info");
  });
  it("kısa genel aramayı eler, yazım farkını tekilleştirir, en çok görünen sayfayı seçer", () => {
    const out = potentialQueries({
      queries: [row("ajans", 9000), row("reklam nasıl verilir", 100), row("Reklam nasıl verilir?", 5)],
      pages: [row("reklam nasıl verilir", 10, 8, "/a"), row("reklam nasıl verilir", 90, 8, "/b")],
      brands,
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ query: "reklam nasıl verilir", page: "/b", intent: "info" });
  });
  it("yüksek hacimli marka araması listenin başına geçmez", () => {
    const out = potentialQueries({
      queries: [row("593 emarketing nerede", 50_000), row("en iyi ajans hangisi", 200)],
      pages: [],
      brands,
    });
    expect(out.map((r) => r.intent)).toEqual(["compare", "brand"]);
  });
  it("puan 0-100 arasında kalır", () => {
    expect(opportunityScore({ impressions: 500, position: 10, intent: "buy" }, 500)).toBe(100);
    expect(opportunityScore({ impressions: 0, position: 50, intent: "other" }, 0)).toBe(16);
  });
});

describe("yardımcılar", () => {
  it("geoTasks rakipli sorguyu başa alır, kaynak gösterileni atlar", () => {
    const s = questionStatuses(
      state(["a", "b", "c"], [check("a", { citations: 1, mentions: 1 }), check("c", { competitors: ["X"] })]),
      "Marka",
    );
    expect(geoTasks(s).map((t) => t.questionId)).toEqual(["c", "b"]);
  });
  it("queryKey ve genAiMonths", () => {
    expect(queryKey("  İPEK, Şal?? ")).toBe("ipek şal");
    expect(genAiMonths([row("2026-06-01", 5), row("2026-05-30", 2), row("2026-06-02", 7)])).toEqual([
      { month: "2026-05", clicks: 1, impressions: 2 },
      { month: "2026-06", clicks: 2, impressions: 12 },
    ]);
  });
});
