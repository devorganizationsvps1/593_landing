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
    patterns: [/chatgpt\.com/i, /chat\.openai\.com/i, /(^|\.)openai\.com/i, /^(chatgpt|openai)$/i],
  },
  {
    id: "perplexity",
    label: "Perplexity",
    patterns: [/perplexity\.ai/i, /^perplexity$/i],
  },
  {
    id: "gemini",
    label: "Gemini",
    patterns: [/gemini\.google\.com/i, /bard\.google\.com/i, /^gemini$/i],
  },
  {
    id: "claude",
    label: "Claude",
    patterns: [/claude\.ai/i, /^claude$/i],
  },
  {
    id: "copilot",
    label: "Copilot",
    patterns: [/copilot\.microsoft\.com/i, /edgeservices\.bing\.com/i, /(^|\.)copilot\.com/i, /^copilot$/i],
  },
  {
    id: "grok",
    label: "Grok",
    patterns: [/grok\.com/i, /(^|\.)x\.ai/i, /^grok$/i],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    patterns: [/deepseek\.com/i, /^deepseek$/i],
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
  "(chatgpt\\.com|chat\\.openai\\.com|openai\\.com|perplexity\\.ai|gemini\\.google\\.com|bard\\.google\\.com|claude\\.ai|copilot\\.microsoft\\.com|edgeservices\\.bing\\.com|grok\\.com|x\\.ai|deepseek\\.com|meta\\.ai|poe\\.com|you\\.com|copilot\\.com|^(chatgpt|openai|perplexity|gemini|claude|copilot|grok|deepseek)$)";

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

export type AiTrafficSummary = {
  totalSessions: number;
  totalUsers: number;
  totalConversions: number;
  platforms: AiPlatformRow[];
  landings: AiLandingRow[];
  /** Dönemdeki tüm site oturumları (pay hesabı için). */
  siteSessions: number;
};

/** Bir ayın yapay zeka oturumları; siteSessions 0 ise o ay GA4 verisi yok. */
export type AiMonthRow = {
  /** YYYY-MM */
  month: string;
  siteSessions: number;
  platforms: Partial<Record<AiPlatformId, number>>;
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

/** `\b` Türkçe harfleri (ı, ş, ç…) kelime saymaz; sınırlar bu yüzden harf ve rakama göre aranır. */
const QUESTION_PATTERN =
  /\?|(?<![\p{L}\p{N}])(?:nasıl|nasil|nedir|neden|niçin|nicin|hangi|hangisi|ne zaman|nerede|nereden|kim|kaç|kac|ne kadar|en iyi|tavsiye|öneri|oneri|karşılaştırma|karsilastirma|farkı|farki|fiyatı|fiyati|fiyatları|fiyatlari|mı|mi|mu|mü|how|what|why|when|where|which|who|best|vs|versus|compare|guide|review)(?![\p{L}\p{N}])/iu;

export function isQuestionQuery(query: string): boolean {
  return QUESTION_PATTERN.test(query);
}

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
    const isQuestion = isQuestionQuery(query);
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
    siteSessions: 9_800,
  };
}

/* ───────────── GEO gelişimi ───────────── */

const TRACKING_PARAM = /^(utm_|gclid|gbraid|wbraid|fbclid|srsltid|msclkid|_gl)/i;

/** İzleme parametrelerini atar: aynı sayfa iki dönemde de aynı satır olsun. */
export function cleanLandingPath(raw: string): string {
  const [path = "", query = ""] = raw.split("?");
  const keep = query.split("&").filter((p) => p && !TRACKING_PARAM.test(p));
  return `${path || "/"}${keep.length > 0 ? `?${keep.join("&")}` : ""}`;
}

export function mergeLandings(rows: AiLandingRow[]): AiLandingRow[] {
  const map = new Map<string, AiLandingRow>();
  for (const row of rows) {
    if (row.sessions <= 0) continue;
    const path = cleanLandingPath(row.path);
    const prev = map.get(path);
    if (prev) {
      prev.sessions += row.sessions;
      prev.users += row.users;
      prev.conversions += row.conversions;
    } else {
      map.set(path, { ...row, path });
    }
  }
  return [...map.values()].sort((a, b) => b.sessions - a.sessions);
}

/** Bu sayının altındaki tabanda yüzde yanıltır (2 → 6 "+%200" görünür). */
export const MIN_PCT_BASE = 20;

/** Yüzde değişim; önceki dönem çok küçükse null (ekranda fark yazılır). */
export function aiDeltaPct(current: number, previous: number): number | null {
  if (previous < MIN_PCT_BASE) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function aiSharePct(aiSessions: number, siteSessions: number): number | null {
  return siteSessions > 0 ? (aiSessions / siteSessions) * 100 : null;
}

export function monthAiSessions(row: AiMonthRow): number {
  return Object.values(row.platforms).reduce((s, n) => s + (n ?? 0), 0);
}

/** `endMonth` dahil geriye doğru `count` ay (YYYY-MM, eskiden yeniye). */
export function monthsBack(endMonth: string, count: number): string[] {
  const [y, m] = endMonth.split("-").map(Number);
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(y!, m! - 1 - (count - 1 - i), 1)).toISOString().slice(0, 7),
  );
}

/** GA4 satırlarını aylara dizer; ölçüm başlamadan önceki boş aylar atılır. */
export function buildAiMonths(
  months: string[],
  ai: Array<{ month: string; source: string; sessions: number }>,
  site: Array<{ month: string; sessions: number }>,
): AiMonthRow[] {
  const rows = new Map<string, AiMonthRow>(
    months.map((month) => [month, { month, siteSessions: 0, platforms: {} }]),
  );
  for (const r of site) {
    const row = rows.get(r.month);
    if (row) row.siteSessions += r.sessions;
  }
  for (const r of ai) {
    const row = rows.get(r.month);
    const platform = matchAiPlatform(r.source);
    if (!row || !platform) continue;
    row.platforms[platform.id] = (row.platforms[platform.id] ?? 0) + r.sessions;
  }
  const list = months.map((m) => rows.get(m)!);
  const first = list.findIndex((r) => r.siteSessions > 0);
  return first < 0 ? [] : list.slice(first);
}

/** Yerel geliştirme (PANEL_DATA_MODE=mock) için örnek önceki dönem ve 12 ay. */
export function buildMockAiPrevious(): AiTrafficSummary {
  const cur = buildMockAiTraffic();
  const scale = (n: number) => Math.round(n * 0.7);
  const shrink = <T extends { sessions: number; users: number; conversions: number }>(r: T): T => ({
    ...r,
    sessions: scale(r.sessions),
    users: scale(r.users),
    conversions: scale(r.conversions),
  });
  const platforms = cur.platforms.map(shrink);
  return {
    totalSessions: platforms.reduce((s, p) => s + p.sessions, 0),
    totalUsers: platforms.reduce((s, p) => s + p.users, 0),
    totalConversions: platforms.reduce((s, p) => s + p.conversions, 0),
    platforms,
    landings: cur.landings.slice(0, 3).map(shrink),
    siteSessions: 9_100,
  };
}

export function buildMockAiMonths(endMonth: string): AiMonthRow[] {
  return monthsBack(endMonth, 12).map((month, i) => ({
    month,
    siteSessions: 8_200 + ((i * 370) % 1_900),
    platforms: {
      chatgpt: 14 + i * 11,
      perplexity: 4 + i * 4,
      gemini: i * 2 + 2,
      claude: i > 3 ? i : 0,
      copilot: i > 5 ? i - 3 : 0,
    },
  }));
}
