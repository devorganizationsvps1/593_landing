/** GEO sekmesinin Search Console ve GA4 verisi; sekme açılınca istenir. */
import { addDaysYmd } from "@/lib/date/tr";
import { fetchSearchConsoleQuery, type GscRow } from "@/lib/integrations/google/gsc";
import { aiSharePct } from "@/lib/panel/ai-search";
import { loadAiGrowth } from "@/lib/panel/geo-growth";
import { genAiMonths, genAiTotals, type GenAiSummary, type GeoSource as Source, type GeoTraffic } from "@/lib/panel/geo-queries";

/** Google'ın yapay zeka verisini yayınladığı ilk gün. */
export const GEN_AI_START = "2026-05-18";

const WINDOW = 28;
const TTL_MS = 6 * 60 * 60 * 1000;

export type GeoDiscovery = {
  /** Son 90 günün sorguları; `pages` satırları [sorgu, sayfa]. */
  search: Source<{ from: string; to: string; queries: GscRow[]; pages: GscRow[] }>;
  genAi: Source<GenAiSummary | null>;
  traffic: Source<GeoTraffic>;
};

const cache = new Map<string, { at: number; value: GeoDiscovery }>();

async function loadSearch(siteUrl: string, today: string) {
  const range = { from: addDaysYmd(today, -89), to: today };
  const [queries, pages] = await Promise.all([
    fetchSearchConsoleQuery({ siteUrl, ...range, dimensions: ["query"], rowLimit: 5000 }),
    fetchSearchConsoleQuery({ siteUrl, ...range, dimensions: ["query", "page"], rowLimit: 10000 }),
  ]);
  return { ...range, queries, pages };
}

/** Veri birkaç gün geriden gelir; dönem, verisi olan son günde biter. */
async function loadGenAi(siteUrl: string, today: string): Promise<GenAiSummary | null> {
  const daily = await fetchSearchConsoleQuery({
    siteUrl,
    from: GEN_AI_START,
    to: today,
    dimensions: ["date"],
    rowLimit: 5000,
    scope: "generativeAi",
  });
  const to = daily.map((r) => r.keys[0] ?? "").sort().at(-1);
  if (!to) return null;
  const from = addDaysYmd(to, -(WINDOW - 1));
  const prevFrom = addDaysYmd(from, -WINDOW);
  const between = (a: string, b: string) => daily.filter((r) => (r.keys[0] ?? "") >= a && (r.keys[0] ?? "") <= b);
  const pages = await fetchSearchConsoleQuery({
    siteUrl,
    from,
    to,
    dimensions: ["page"],
    rowLimit: 50,
    scope: "generativeAi",
  });
  return {
    from,
    to,
    current: genAiTotals(between(from, to)),
    previous: prevFrom >= GEN_AI_START ? genAiTotals(between(prevFrom, addDaysYmd(from, -1))) : null,
    months: genAiMonths(daily).slice(-12),
    pages: pages
      .map((r) => ({ page: r.keys[0] ?? "", clicks: r.clicks, impressions: r.impressions, ctr: r.ctr }))
      .sort((a, b) => b.impressions - a.impressions),
  };
}

async function source<T>(label: string, slug: string, on: boolean, load: () => Promise<T>): Promise<Source<T>> {
  if (!on) return { status: "not_connected", data: null };
  try {
    return { status: "ok", data: await load() };
  } catch (err) {
    console.error(`[geo ${label}]`, slug, err instanceof Error ? err.message : err);
    return { status: "error", data: null };
  }
}

/** Hata fırlatmaz; her kaynak kendi durumunu taşır. Hatalı sonuç saklanmaz. */
export async function loadGeoDiscovery(opts: {
  slug: string;
  siteUrl: string | null | undefined;
  propertyId: string | null | undefined;
  today: string;
  mock: boolean;
}): Promise<GeoDiscovery> {
  const { slug, siteUrl, propertyId, today, mock } = opts;
  if (mock) return mockDiscovery(today, Boolean(siteUrl), Boolean(propertyId));

  const key = `${siteUrl}|${propertyId}|${today}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const [search, genAi, traffic] = await Promise.all([
    source("sorgular", slug, Boolean(siteUrl), () => loadSearch(siteUrl!, today)),
    source("google yapay zeka", slug, Boolean(siteUrl), () => loadGenAi(siteUrl!, today)),
    source("trafik", slug, Boolean(propertyId), async () => {
      const to = addDaysYmd(today, -1);
      const g = await loadAiGrowth({
        slug,
        propertyId,
        from: addDaysYmd(to, -(WINDOW - 1)),
        to,
        today,
        compare: true,
        mock: false,
      });
      if (!g.current) throw new Error("GA4 okunamadı");
      return {
        sessions: g.current.totalSessions,
        previous: g.previous?.totalSessions ?? null,
        share: aiSharePct(g.current.totalSessions, g.current.siteSessions),
      };
    }),
  ]);
  const value: GeoDiscovery = { search, genAi, traffic };
  for (const [k, v] of cache) if (Date.now() - v.at >= TTL_MS) cache.delete(k);
  if ([search, genAi, traffic].every((s) => s.status !== "error")) cache.set(key, { at: Date.now(), value });
  return value;
}

/* ───────────── Örnek veri ───────────── */

function mockDiscovery(today: string, gsc: boolean, ga4: boolean): GeoDiscovery {
  const row = (keys: string[], clicks: number, impressions: number, position: number): GscRow => ({
    keys,
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    position,
  });
  const list: Array<[string, number, number, number, string]> = [
    ["ipek şal nasıl yıkanır", 64, 4200, 5.2, "/ipek-sal-bakimi"],
    ["en iyi ipek şal markası hangisi", 18, 2600, 9.4, "/ipek-sal-modelleri"],
    ["ipek şal fiyatları", 90, 5100, 7.1, "/ipek-sal-modelleri"],
    ["şal nasıl bağlanır", 210, 8800, 3.1, "/sal-nasil-baglanir-rehberi"],
    ["ipek ile saten farkı nedir", 9, 1900, 14.8, "/ipek-sal-bakimi"],
    ["anneye hediye şal önerileri", 4, 760, 24.5, "/hediye"],
  ];
  const to = addDaysYmd(today, -3);
  const from = addDaysYmd(to, -(WINDOW - 1));
  const daily: GscRow[] = [];
  for (let d = addDaysYmd(to, -150), i = 0; d <= to; d = addDaysYmd(d, 1), i++) {
    if (d >= GEN_AI_START) daily.push(row([d], 2 + (i % 5) + Math.floor(i / 40), 120 + i * 3 + (i % 7) * 11, 0));
  }
  return {
    search: gsc
      ? {
          status: "ok",
          data: {
            from: addDaysYmd(today, -89),
            to: today,
            queries: list.map(([q, c, i, p]) => row([q], c, i, p)),
            pages: list.map(([q, c, i, p, page]) => row([q, `https://ornek.com${page}`], c, i, p)),
          },
        }
      : { status: "not_connected", data: null },
    genAi: gsc
      ? {
          status: "ok",
          data: {
            from,
            to,
            current: genAiTotals(daily.slice(-WINDOW)),
            previous: genAiTotals(daily.slice(-2 * WINDOW, -WINDOW)),
            months: genAiMonths(daily),
            pages: [
              { page: "https://ornek.com/sal-nasil-baglanir-rehberi", clicks: 88, impressions: 7400, ctr: 0.0119 },
              { page: "https://ornek.com/ipek-sal-bakimi", clicks: 41, impressions: 3900, ctr: 0.0105 },
            ],
          },
        }
      : { status: "not_connected", data: null },
    traffic: ga4
      ? { status: "ok", data: { sessions: 239, previous: 171, share: 2.4 } }
      : { status: "not_connected", data: null },
  };
}
