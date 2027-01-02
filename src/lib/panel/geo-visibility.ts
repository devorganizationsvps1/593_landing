/** Yapay zeka cevaplarında marka görünürlüğü (saf hesap; istemcide de kullanılır). */

export const GEO_PLATFORMS = [
  { id: "chatgpt", label: "ChatGPT" },
  { id: "gemini", label: "Gemini" },
  { id: "perplexity", label: "Perplexity" },
  { id: "google_ai", label: "Google AI Overview" },
  { id: "claude", label: "Claude" },
  { id: "copilot", label: "Copilot" },
] as const;

export type GeoPlatformId = (typeof GEO_PLATFORMS)[number]["id"];

export const GEO_MAX_RUNS = 20;
export const GEO_MAX_QUESTIONS = 30;

export type GeoQuestionRow = { id: string; text: string; active: boolean };
export type GeoCheckRow = {
  questionId: string;
  /** YYYY-MM */
  month: string;
  platform: GeoPlatformId;
  runs: number;
  mentions: number;
  citations: number;
  competitors: string[];
};
export type GeoActionRow = { id: string; date: string; title: string };
export type GeoState = { questions: GeoQuestionRow[]; checks: GeoCheckRow[]; actions: GeoActionRow[] };

export function isGeoPlatform(v: unknown): v is GeoPlatformId {
  return GEO_PLATFORMS.some((p) => p.id === v);
}

export function isMonth(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

/** "2026-12" → "Ara 26" */
export function monthLabel(month: string, long = false): string {
  return new Intl.DateTimeFormat("tr-TR", {
    month: long ? "long" : "short",
    year: long ? "numeric" : "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

const fold = (s: string) => s.trim().toLocaleLowerCase("tr-TR");

/** Virgül veya satırla ayrılmış adlar; tekrarlar atılır. */
export function parseCompetitors(raw: string): string[] {
  const seen = new Map<string, string>();
  for (const part of raw.split(/[,\n;]/)) {
    const name = part.trim().replace(/\s+/g, " ").slice(0, 60);
    if (name && !seen.has(fold(name))) seen.set(fold(name), name);
  }
  return [...seen.values()].slice(0, 15);
}

export type GeoCheckInput = Omit<GeoCheckRow, "month" | "platform">;

/** Hatalıysa mesaj, geçerliyse null. */
export function checkInputError(r: GeoCheckInput): string | null {
  const ints = [r.runs, r.mentions, r.citations];
  if (ints.some((n) => !Number.isInteger(n) || n < 0)) return "Sayılar 0 veya daha büyük tam sayı olmalı";
  if (r.runs < 1 || r.runs > GEO_MAX_RUNS) return `Sorma sayısı 1 ile ${GEO_MAX_RUNS} arasında olmalı`;
  if (r.mentions > r.runs || r.citations > r.runs) return "Geçen veya bağlantılı cevap sayısı, sorma sayısını aşamaz";
  return null;
}

type Totals = { runs: number; mentions: number; citations: number };

function sum(rows: GeoCheckRow[]): Totals {
  return rows.reduce(
    (t, r) => ({
      runs: t.runs + r.runs,
      mentions: t.mentions + r.mentions,
      citations: t.citations + r.citations,
    }),
    { runs: 0, mentions: 0, citations: 0 },
  );
}

const pct = (n: number, d: number): number | null => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; ) {
    out.push(m);
    const [y, mo] = m.split("-").map(Number);
    m = new Date(Date.UTC(y!, mo!, 1)).toISOString().slice(0, 7);
  }
  return out;
}

export type GeoCell = {
  platform: GeoPlatformId;
  runs: number;
  mentions: number;
  citations: number;
  /** Önceki ölçüme göre; karşılaştırılacak ölçüm yoksa null. */
  change: "new" | "lost" | "up" | "down" | "same" | null;
};

export type GeoVisibility = {
  month: string;
  previousMonth: string | null;
  questionCount: number;
  rate: number;
  citationRate: number;
  /** Puan farkı; yalnız iki ayda da ölçülen soru ve platformlardan. */
  rateChange: number | null;
  citationChange: number | null;
  /** Ölçülmeyen aylar null. */
  series: Array<{ month: string; rate: number | null; citationRate: number | null }>;
  platforms: Array<{ id: GeoPlatformId; label: string; rate: number }>;
  /** Ad geçen soru-platform sayısı; marka `self`. */
  rivals: Array<{ name: string; count: number; self: boolean }>;
  checkCount: number;
  table: Array<{ id: string; text: string; cells: GeoCell[] }>;
  actions: GeoActionRow[];
};

function cellChange(cur: GeoCheckRow, prev: GeoCheckRow | undefined): GeoCell["change"] {
  if (!prev) return null;
  if (cur.mentions > 0 && prev.mentions === 0) return "new";
  if (cur.mentions === 0 && prev.mentions > 0) return "lost";
  const diff = cur.mentions / cur.runs - prev.mentions / prev.runs;
  return Math.abs(diff) < 0.001 ? "same" : diff > 0 ? "up" : "down";
}

/** Ölçüm yoksa null. */
export function buildGeoVisibility(state: GeoState, brandName: string): GeoVisibility | null {
  const checks = state.checks.filter((c) => c.runs > 0);
  const measured = [...new Set(checks.map((c) => c.month))].sort();
  const month = measured.at(-1);
  if (!month) return null;
  const previousMonth = measured.at(-2) ?? null;

  const key = (c: GeoCheckRow) => `${c.questionId}|${c.platform}`;
  const current = checks.filter((c) => c.month === month);
  const prevBy = new Map(checks.filter((c) => c.month === previousMonth).map((c) => [key(c), c]));
  const total = sum(current);

  const common = current.filter((c) => prevBy.has(key(c)));
  const now = sum(common);
  const before = sum(common.map((c) => prevBy.get(key(c))!));
  const change = (k: "mentions" | "citations") =>
    common.length > 0 ? Math.round((now[k] / now.runs - before[k] / before.runs) * 1000) / 10 : null;

  const rivals = new Map<string, { name: string; count: number }>();
  for (const c of current) {
    for (const name of c.competitors) {
      if (fold(name) === fold(brandName)) continue;
      const row = rivals.get(fold(name));
      if (row) row.count += 1;
      else rivals.set(fold(name), { name, count: 1 });
    }
  }

  return {
    month,
    previousMonth,
    questionCount: new Set(current.map((c) => c.questionId)).size,
    rate: pct(total.mentions, total.runs) ?? 0,
    citationRate: pct(total.citations, total.runs) ?? 0,
    rateChange: change("mentions"),
    citationChange: change("citations"),
    series: monthRange(measured[0]!, month)
      .slice(-12)
      .map((m) => {
        const t = sum(checks.filter((c) => c.month === m));
        return { month: m, rate: pct(t.mentions, t.runs), citationRate: pct(t.citations, t.runs) };
      }),
    platforms: GEO_PLATFORMS.flatMap((p) => {
      const t = sum(current.filter((c) => c.platform === p.id));
      const rate = pct(t.mentions, t.runs);
      return rate == null ? [] : [{ id: p.id, label: p.label, rate }];
    }),
    rivals: [
      { name: brandName, count: current.filter((c) => c.mentions > 0).length, self: true },
      ...[...rivals.values()].map((r) => ({ ...r, self: false })),
    ].sort((a, b) => b.count - a.count || Number(b.self) - Number(a.self)),
    checkCount: current.length,
    table: state.questions.flatMap((q) => {
      const cells = current
        .filter((c) => c.questionId === q.id)
        .map((c) => ({
          platform: c.platform,
          runs: c.runs,
          mentions: c.mentions,
          citations: c.citations,
          change: cellChange(c, prevBy.get(key(c))),
        }));
      return cells.length > 0 ? [{ id: q.id, text: q.text, cells }] : [];
    }),
    actions: [...state.actions].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
