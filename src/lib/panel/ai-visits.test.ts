import { describe, expect, it } from "vitest";
import { GA4_AI_SOURCE_REGEX, matchAiPlatform } from "./ai-search";
import { buildAiVisits, formatSeconds, mockAiVisitRows, type AiVisitRows } from "./ai-visits";

const empty: AiVisitRows = { routes: [], flows: [], events: [], visits: [] };
const route = (source: string, landing: string, sessions: number, avgSeconds = 10) => ({
  source,
  landing,
  sessions,
  engaged: 1,
  avgSeconds,
  conversions: 1,
});

describe("yapay zeka kaynağı", () => {
  it("GA4 süzgeci ile platform tanıma aynı kaynakları kabul eder", () => {
    const re = new RegExp(GA4_AI_SOURCE_REGEX, "i");
    for (const s of ["chatgpt.com", "chatgpt", "perplexity", "copilot.com", "gemini", "claude.ai"]) {
      expect([re.test(s), matchAiPlatform(s) != null], s).toEqual([true, true]);
    }
    for (const s of ["google", "gemini-kuyumcu", "claudette.com", "(direct)"]) {
      expect([re.test(s), matchAiPlatform(s)], s).toEqual([false, null]);
    }
  });
});

describe("buildAiVisits", () => {
  it("izleme parametreli aynı sayfayı birleştirir, süreyi oturumla ağırlıklar", () => {
    const r = buildAiVisits({
      ...empty,
      routes: [route("chatgpt.com", "/a?utm_source=chatgpt.com", 3, 20), route("perplexity", "/a", 1, 100)],
    });
    expect(r.routes).toHaveLength(1);
    expect(r.routes[0]).toMatchObject({ landing: "/a", sessions: 4, avgSeconds: 40, conversions: 2 });
    expect(r.routes[0]!.platforms.map((p) => p.sessions)).toEqual([3, 1]);
  });
  it("sonraki sayfalardan iniş sayfasının kendisini çıkarır", () => {
    const r = buildAiVisits({
      ...empty,
      routes: [route("chatgpt.com", "/a", 1)],
      flows: [
        { source: "chatgpt.com", landing: "/a", page: "/a/", views: 5 },
        { source: "chatgpt.com", landing: "/a", page: "/b", views: 2 },
      ],
    });
    expect(r.routes[0]!.next).toEqual([{ page: "/b", views: 2 }]);
  });
  it("platform süzgeci tüm bölümlere uygulanır, düğme listesi tam kalır", () => {
    const r = buildAiVisits(mockAiVisitRows("2027-01-02"), "perplexity");
    expect(r.sessions).toBe(14);
    expect(r.platforms).toHaveLength(3);
    expect(r.actions.map((a) => a.label)).toEqual(["Dış bağlantıya tıkladı"]);
    expect(r.visits).toEqual([
      expect.objectContaining({ at: "2027-01-02 10:17", city: "Ankara", device: "Bilgisayar", visitor: "Tekrar gelen" }),
    ]);
  });
  it("otomatik olayları ve bilinmeyen şehri göstermez", () => {
    const r = buildAiVisits(mockAiVisitRows("2027-01-02"));
    expect(r.actions.some((a) => a.label === "page_view")).toBe(false);
    expect(r.actions[0]!.label).toBe("Satın aldı");
    expect(r.visits.at(-1)!.city).toBeNull();
  });
  it("formatSeconds", () => expect([formatSeconds(22.4), formatSeconds(95)]).toEqual(["22 sn", "1 dk 35 sn"]));
});
