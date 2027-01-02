import { describe, expect, it } from "vitest";
import {
  aggregateAiPlatforms,
  aiDeltaPct,
  buildAiMonths,
  extractAiCandidateQueries,
  matchAiPlatform,
  mergeLandings,
  monthsBack,
} from "./ai-search";

describe("matchAiPlatform", () => {
  it("matches known generative AI referral sources", () => {
    expect(matchAiPlatform("chatgpt.com")?.label).toBe("ChatGPT");
    expect(matchAiPlatform("chat.openai.com")?.label).toBe("ChatGPT");
    expect(matchAiPlatform("perplexity.ai")?.label).toBe("Perplexity");
    expect(matchAiPlatform("gemini.google.com")?.label).toBe("Gemini");
    expect(matchAiPlatform("claude.ai")?.label).toBe("Claude");
    expect(matchAiPlatform("copilot.microsoft.com")?.label).toBe("Copilot");
    expect(matchAiPlatform("grok.com")?.label).toBe("Grok");
    expect(matchAiPlatform("chat.deepseek.com")?.label).toBe("DeepSeek");
  });

  it("ignores non-AI sources", () => {
    expect(matchAiPlatform("google")).toBeNull();
    expect(matchAiPlatform("instagram.com")).toBeNull();
    expect(matchAiPlatform("(direct)")).toBeNull();
  });
});

describe("aggregateAiPlatforms", () => {
  it("merges subdomains under the same AI platform and sorts by sessions", () => {
    const res = aggregateAiPlatforms([
      { source: "chatgpt.com", sessions: 20, users: 18, conversions: 2 },
      { source: "chat.openai.com", sessions: 5, users: 4, conversions: 1 },
      { source: "perplexity.ai", sessions: 30, users: 25, conversions: 3 },
      { source: "google", sessions: 500, users: 400, conversions: 10 },
    ]);
    expect(res).toEqual([
      { id: "perplexity", label: "Perplexity", sessions: 30, users: 25, conversions: 3 },
      { id: "chatgpt", label: "ChatGPT", sessions: 25, users: 22, conversions: 3 },
    ]);
  });
});

describe("extractAiCandidateQueries", () => {
  it("extracts question and 4+ word long-tail queries sorted by impressions", () => {
    const rows = [
      { keys: ["şal"], clicks: 400, impressions: 9000, ctr: 0.04, position: 5 },
      {
        keys: ["ipek şal nasıl bağlanır"],
        clicks: 40,
        impressions: 1200,
        ctr: 0.03,
        position: 4.2,
      },
      {
        keys: ["yazlık ince pamuklu şal modelleri"],
        clicks: 25,
        impressions: 1800,
        ctr: 0.014,
        position: 6.8,
      },
      {
        keys: ["en iyi ipek şal"],
        clicks: 30,
        impressions: 900,
        ctr: 0.033,
        position: 3.1,
      },
    ];

    const out = extractAiCandidateQueries(rows);
    expect(out.map((q) => [q.query, q.kind])).toEqual([
      ["yazlık ince pamuklu şal modelleri", "Uzun kuyruk"],
      ["ipek şal nasıl bağlanır", "Soru"],
      ["en iyi ipek şal", "Soru"],
    ]);
  });
});

describe("GEO gelişimi", () => {
  it("küçük tabanda yüzde vermez", () => {
    expect(aiDeltaPct(6, 2)).toBeNull();
    expect(aiDeltaPct(30, 20)).toBe(50);
  });

  it("izleme parametresi farklı aynı sayfayı birleştirir", () => {
    const row = { sessions: 2, users: 1, conversions: 0 };
    expect(
      mergeLandings([
        { path: "/a?utm_source=chatgpt.com", ...row },
        { path: "/a", ...row },
        { path: "/a?id=5&gclid=x", ...row },
      ]).map((r) => [r.path, r.sessions]),
    ).toEqual([["/a", 4], ["/a?id=5", 2]]);
  });

  it("yıl geçişinde ayları doğru dizer", () => {
    expect(monthsBack("2027-01", 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });

  it("ölçümden önceki ayları atar, sonraki boş ayı sıfır bırakır", () => {
    const rows = buildAiMonths(
      ["2026-10", "2026-11", "2026-12"],
      [
        { month: "2026-12", source: "chatgpt.com", sessions: 3 },
        { month: "2026-12", source: "chat.openai.com", sessions: 2 },
      ],
      [{ month: "2026-11", sessions: 50 }, { month: "2026-12", sessions: 100 }],
    );
    expect(rows).toEqual([
      { month: "2026-11", siteSessions: 50, platforms: {} },
      { month: "2026-12", siteSessions: 100, platforms: { chatgpt: 5 } },
    ]);
  });
});
