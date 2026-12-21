import type { GscRow } from "@/lib/integrations/google/gsc";

export type AiPlatformId =
  | "chatgpt"
  | "perplexity"
  | "gemini"
  | "claude"
  | "copilot"
  | "grok"
  | "deepseek"
  | "meta_ai"
  | "poe"
  | "you";

export type AiPlatformRule = {
  id: AiPlatformId;
  label: string;
  patterns: RegExp[];
};

export const AI_PLATFORM_RULES: AiPlatformRule[] = [
  {
    id: "chatgpt",
    label: "ChatGPT",
    patterns: [/chatgpt\.com/i, /chat\.openai\.com/i, /(^|\.)openai\.com/i],
  },
  {
    id: "perplexity",
    label: "Perplexity",
    patterns: [/perplexity\.ai/i],
  },
  {
    id: "gemini",
    label: "Gemini",
    patterns: [/gemini\.google\.com/i, /bard\.google\.com/i],
  },
  {
    id: "claude",
    label: "Claude",
    patterns: [/claude\.ai/i],
  },
  {
    id: "copilot",
    label: "Copilot",
    patterns: [/copilot\.microsoft\.com/i, /edgeservices\.bing\.com/i],
  },
  {
    id: "grok",
    label: "Grok",
    patterns: [/grok\.com/i, /(^|\.)x\.ai/i],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    patterns: [/deepseek\.com/i],
  },
  {
    id: "meta_ai",
    label: "Meta AI",
    patterns: [/meta\.ai/i],
  },
  {
    id: "poe",
    label: "Poe",
    patterns: [/poe\.com/i],
  },
  {
    id: "you",
    label: "You.com",
    patterns: [/(^|\.)you\.com/i],
  },
];

/** GA4 dimensionFilter FULL_REGEXP / PARTIAL_REGEXP için AI kaynak deseni. */
export const GA4_AI_SOURCE_REGEX =
  "(chatgpt\\.com|chat\\.openai\\.com|openai\\.com|perplexity\\.ai|gemini\\.google\\.com|bard\\.google\\.com|claude\\.ai|copilot\\.microsoft\\.com|edgeservices\\.bing\\.com|grok\\.com|x\\.ai|deepseek\\.com|meta\\.ai|poe\\.com|you\\.com)";

export function matchAiPlatform(
  source: string,
): { id: AiPlatformId; label: string } | null {
  const s = source.trim().toLowerCase();
  if (!s) return null;
  for (const rule of AI_PLATFORM_RULES) {
    if (rule.patterns.some((re) => re.test(s))) {
      return { id: rule.id, label: rule.label };
    }
  }
  return null;
}

export type AiPlatformRow = {
  id: AiPlatformId;
  label: string;
  sessions: number;
  users: number;
  conversions: number;
};

export type AiLandingRow = {
  path: string;
  sessions: number;
  users: number;
  conversions: number;
};

export type AiDailyRow = {
  date: string;
  sessions: number;
  users: number;
};

export type AiTrafficSummary = {
  totalSessions: number;
  totalUsers: number;
  totalConversions: number;
  platforms: AiPlatformRow[];
  landings: AiLandingRow[];
  daily: AiDailyRow[];
};

/** Ham GA4 source satırlarını platform bazında birleştirir. */
export function aggregateAiPlatforms(
  rows: Array<{
    source: string;
    sessions: number;
    users: number;
    conversions: number;
  }>,
): AiPlatformRow[] {
  const map = new Map<AiPlatformId, AiPlatformRow>();
  for (const row of rows) {
    const matched = matchAiPlatform(row.source);
    if (!matched) continue;
    const prev = map.get(matched.id);
    if (prev) {
      prev.sessions += row.sessions;
      prev.users += row.users;
      prev.conversions += row.conversions;
    } else {
      map.set(matched.id, {
        id: matched.id,
        label: matched.label,
        sessions: row.sessions,
        users: row.users,
        conversions: row.conversions,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.sessions - a.sessions);
}

const QUESTION_PATTERN =
  /(\?|\b(nasıl|nasil|nedir|neden|niçin|nicin|hangi|hangisi|ne zaman|nerede|nereden|kim|kaç|kac|ne kadar|en iyi|tavsiye|öneri|oneri|karşılaştırma|karsilastirma|farkı|farki|fiyatı|fiyati|fiyatları|fiyatlari|mı|mi|mu|mü|how|what|why|when|where|which|who|best|vs|versus|compare|guide|review)\b)/i;

export type AiCandidateQuery = {
  query: string;
  kind: "Soru" | "Uzun kuyruk";
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

/**
 * GSC sorgularından üretken yapay zeka / AI Overview aramalarına en yatkın
 * soru ve uzun kuyruk (4+ kelime) sorgularını çıkarır.
 */
export function extractAiCandidateQueries(
  rows: GscRow[],
  limit = 20,
): AiCandidateQuery[] {
  const out: AiCandidateQuery[] = [];
  for (const r of rows) {
    const query = (r.keys[0] ?? "").trim();
    if (!query) continue;
    const isQuestion = QUESTION_PATTERN.test(query);
    const wordCount = query.split(/\s+/).filter(Boolean).length;
    if (!isQuestion && wordCount < 4) continue;
    out.push({
      query,
      kind: isQuestion ? "Soru" : "Uzun kuyruk",
      clicks: r.clicks,
      impressions: r.impressions,
      ctr: r.ctr,
      position: r.position,
    });
  }
  return out
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
    .slice(0, limit);
}

export function buildMockAiTraffic(): AiTrafficSummary {
  const platforms: AiPlatformRow[] = [
    { id: "chatgpt", label: "ChatGPT", sessions: 142, users: 118, conversions: 9 },
    { id: "perplexity", label: "Perplexity", sessions: 46, users: 39, conversions: 3 },
    { id: "gemini", label: "Gemini", sessions: 28, users: 24, conversions: 2 },
    { id: "claude", label: "Claude", sessions: 14, users: 12, conversions: 1 },
    { id: "copilot", label: "Copilot", sessions: 9, users: 8, conversions: 0 },
  ];
  const landings: AiLandingRow[] = [
    { path: "/ipek-sal-modelleri", sessions: 74, users: 61, conversions: 6 },
    { path: "/sal-nasil-baglanir-rehberi", sessions: 52, users: 46, conversions: 3 },
    { path: "/koleksiyon/yeni-sezon", sessions: 41, users: 35, conversions: 4 },
    { path: "/hakkimizda", sessions: 24, users: 21, conversions: 1 },
  ];
  return {
    totalSessions: platforms.reduce((s, p) => s + p.sessions, 0),
    totalUsers: platforms.reduce((s, p) => s + p.users, 0),
    totalConversions: platforms.reduce((s, p) => s + p.conversions, 0),
    platforms,
    landings,
    daily: [],
  };
}
