import { Suspense } from "react";
import { headers } from "next/headers";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import {
  AiPlatformBarChart,
  GscQueryBarChart,
  GscTrendChart,
} from "@/components/panel/charts";
import { KPICard, DataTable } from "@/components/panel/ds";
import { resolvePanelTenant } from "@/lib/panel/data";
import { formatNumber } from "@/lib/panel/format";
import { resolvePanelDateRange } from "@/lib/panel/period";
import {
  fetchSearchConsoleQuery,
  type GscRow,
} from "@/lib/integrations/google/gsc";
import { fetchGa4AiTraffic } from "@/lib/integrations/google/ga4";
import {
  buildMockAiTraffic,
  extractAiCandidateQueries,
  type AiTrafficSummary,
} from "@/lib/panel/ai-search";
import { useMockPanelData as isMockPanelData } from "@/lib/integrations/tokens";

const MOCK_QUERIES: GscRow[] = [
  { keys: ["şal"], clicks: 420, impressions: 8900, ctr: 0.047, position: 8.2 },
  { keys: ["eşarp"], clicks: 310, impressions: 7200, ctr: 0.043, position: 9.1 },
  {
    keys: ["ipek şal"],
    clicks: 180,
    impressions: 4100,
    ctr: 0.044,
    position: 6.4,
  },
  { keys: ["mareen"], clicks: 150, impressions: 2200, ctr: 0.068, position: 4.1 },
  {
    keys: ["omuz şalı"],
    clicks: 95,
    impressions: 3100,
    ctr: 0.031,
    position: 7.8,
  },
  {
    keys: ["ipek şal nasıl bağlanır"],
    clicks: 64,
    impressions: 1950,
    ctr: 0.033,
    position: 4.6,
  },
  {
    keys: ["en iyi yazlık pamuklu şal modelleri"],
    clicks: 48,
    impressions: 1620,
    ctr: 0.03,
    position: 5.9,
  },
];

function mockDailyForRange(fromYmd: string, toYmd: string): GscRow[] {
  const rows: GscRow[] = [];
  const start = new Date(`${fromYmd}T12:00:00Z`);
  const end = new Date(`${toYmd}T12:00:00Z`);
  let i = 0;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const ymd = d.toISOString().slice(0, 10);
    rows.push({
      keys: [ymd],
      clicks: 40 + ((i * 17) % 55),
      impressions: 900 + ((i * 83) % 400),
      ctr: 0.04,
      position: 6.5,
    });
    i++;
  }
  return rows;
}

function shortQuery(q: string, max = 18): string {
  return q.length > max ? `${q.slice(0, max - 1)}…` : q;
}

function formatDayLabel(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  return `${Number(m[3])}.${Number(m[2])}`;
}

function weightedAvg(
  rows: GscRow[],
  pick: (r: GscRow) => number,
  weight: (r: GscRow) => number,
): number | null {
  let wSum = 0;
  let vSum = 0;
  for (const r of rows) {
    const w = weight(r);
    if (w <= 0) continue;
    wSum += w;
    vSum += pick(r) * w;
  }
  return wSum > 0 ? vSum / wSum : null;
}

export default async function SearchConsolePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; start?: string; end?: string }>;
}) {
  const h = await headers();
  const slug = h.get("x-tenant-slug")!;
  const sp = await searchParams;
  const range = await resolvePanelDateRange(sp);
  const tenant = await resolvePanelTenant(slug);
  const siteUrl = tenant?.mapping.gscSiteUrl;
  const ga4PropertyId = tenant?.mapping.ga4PropertyId;

  const fromYmd = range.startDate;
  const toYmd = range.endDate;
  const isMock = isMockPanelData();

  async function loadGsc(): Promise<{
    queryRows: GscRow[];
    dailyRows: GscRow[];
    mode: "mock" | "live" | "empty";
  }> {
    if (!siteUrl) {
      return { queryRows: [], dailyRows: [], mode: "empty" };
    }
    if (isMock) {
      return {
        queryRows: MOCK_QUERIES,
        dailyRows: mockDailyForRange(fromYmd, toYmd),
        mode: "mock",
      };
    }
    try {
      const [queries, daily] = await Promise.all([
        fetchSearchConsoleQuery({
          siteUrl,
          from: fromYmd,
          to: toYmd,
          dimensions: ["query"],
          rowLimit: 100,
        }),
        fetchSearchConsoleQuery({
          siteUrl,
          from: fromYmd,
          to: toYmd,
          dimensions: ["date"],
          rowLimit: 500,
        }),
      ]);
      return {
        queryRows: queries,
        dailyRows: daily.sort((a, b) =>
          (a.keys[0] ?? "").localeCompare(b.keys[0] ?? ""),
        ),
        mode: "live",
      };
    } catch (err) {
      const liveError = err instanceof Error ? err.message : String(err);
      console.error("[gsc]", slug, liveError);
      return { queryRows: [], dailyRows: [], mode: "empty" };
    }
  }

  async function loadAi(): Promise<{
    aiTraffic: AiTrafficSummary | null;
    aiMode: "mock" | "live" | "no_ga4" | "error";
  }> {
    if (!ga4PropertyId) {
      return { aiTraffic: null, aiMode: "no_ga4" };
    }
    if (isMock) {
      return { aiTraffic: buildMockAiTraffic(), aiMode: "mock" };
    }
    try {
      const data = await fetchGa4AiTraffic({
        propertyId: ga4PropertyId,
        from: fromYmd,
        to: toYmd,
      });
      return { aiTraffic: data, aiMode: "live" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[ga4-ai]", slug, msg);
      return { aiTraffic: null, aiMode: "error" };
    }
  }

  const [{ queryRows, dailyRows, mode }, { aiTraffic, aiMode }] =
    await Promise.all([loadGsc(), loadAi()]);

  const ready = mode === "live" || mode === "mock";
  const totalClicks = queryRows.reduce((s, r) => s + r.clicks, 0);
  const totalImpr = queryRows.reduce((s, r) => s + r.impressions, 0);
  const periodClicks = dailyRows.length
    ? dailyRows.reduce((s, r) => s + r.clicks, 0)
    : totalClicks;
  const periodImpr = dailyRows.length
    ? dailyRows.reduce((s, r) => s + r.impressions, 0)
    : totalImpr;
  const avgCtr =
    periodImpr > 0
      ? periodClicks / periodImpr
      : (weightedAvg(queryRows, (r) => r.ctr, (r) => r.impressions) ?? 0);
  const avgPos =
    weightedAvg(queryRows, (r) => r.position, (r) => r.impressions) ?? 0;

  const trendData = dailyRows.map((r) => ({
    label: formatDayLabel(r.keys[0] ?? ""),
    clicks: r.clicks,
    impressions: r.impressions,
  }));

  const topQueries = [...queryRows]
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 10)
    .map((r) => ({
      name: shortQuery(r.keys[0] ?? "(boş)"),
      clicks: r.clicks,
      impressions: r.impressions,
    }));

  const hasData = queryRows.length > 0 || dailyRows.length > 0;
  const aiCandidateQueries = extractAiCandidateQueries(queryRows, 25);

  const aiPlatformChartData = (aiTraffic?.platforms ?? []).map((p) => ({
    name: p.label,
    sessions: p.sessions,
    conversions: p.conversions,
  }));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-panel-fg">
          SEO - GEO
        </h1>
        <p className="mt-1 text-sm text-panel-fg-secondary">
          {range.label} · Google arama (SEO) ve üretken yapay zeka aramaları (GEO)
        </p>
      </header>

      <Suspense fallback={null}>
        <PeriodFilterBar label={range.label} />
      </Suspense>

      {!ready ? (
        <EmptyState
          title="Google arama verileri hazırlanıyor"
          description="Bu bölüm, sitenizin Google arama görünürlüğünü gösterecek. Bağlantı tamamlanınca burada görünecek."
        />
      ) : !hasData ? (
        <EmptyState
          title="Bu dönem için sorgu yok"
          description="Seçilen tarih aralığında Google arama verisi bulunamadı."
        />
      ) : (
        <section className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <KPICard
              tier={1}
              metricKey="gscClicks"
              kind="count"
              accent="var(--panel-google)"
              value={formatNumber(periodClicks)}
              hint={
                <span className="text-xs text-panel-fg-secondary">
                  {queryRows.length} sorgu satırı
                </span>
              }
              goodDirection="up"
            />
            <KPICard
              tier={1}
              metricKey="gscImpressions"
              kind="count"
              accent="var(--panel-google)"
              value={formatNumber(periodImpr)}
              goodDirection="neutral"
            />
            <KPICard
              tier={1}
              metricKey="gscCtr"
              kind="rate"
              accent="var(--panel-google)"
              value={`${formatNumber(avgCtr * 100, 2)}%`}
              goodDirection="up"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KPICard
              tier={2}
              metricKey="gscPosition"
              kind="count"
              value={formatNumber(avgPos, 1)}
              hint={
                <span className="text-xs text-panel-fg-secondary">
                  Gösterim ağırlıklı
                </span>
              }
              goodDirection="down"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-panel-lg border border-panel-border bg-panel-surface p-4">
              <p className="mb-3 text-sm font-semibold text-panel-fg">
                Günlük tıklama · gösterim
              </p>
              <GscTrendChart data={trendData} />
            </div>
            <div className="rounded-panel-lg border border-panel-border bg-panel-surface p-4">
              <p className="mb-3 text-sm font-semibold text-panel-fg">
                En çok tıklanan sorgular
              </p>
              <GscQueryBarChart data={topQueries} />
            </div>
          </div>

          {queryRows.length > 0 ? (
            <DataTable
              headers={[
                "Sorgu",
                {
                  key: "clicks",
                  label: "Tıklama",
                  metricKey: "gscClicks",
                },
                {
                  key: "impr",
                  label: "Gösterim",
                  metricKey: "gscImpressions",
                },
                { key: "ctr", label: "CTR", metricKey: "gscCtr" },
                {
                  key: "pos",
                  label: "Konum",
                  metricKey: "gscPosition",
                },
              ]}
              numericCols={[1, 2, 3, 4]}
            >
              {queryRows.slice(0, 40).map((r) => (
                <tr key={r.keys.join("|")}>
                  <td className="font-medium text-panel-fg">{r.keys[0]}</td>
                  <td className="num">{formatNumber(r.clicks)}</td>
                  <td className="num">{formatNumber(r.impressions)}</td>
                  <td className="num">{formatNumber(r.ctr * 100, 2)}%</td>
                  <td className="num">{formatNumber(r.position, 1)}</td>
                </tr>
              ))}
            </DataTable>
          ) : null}
        </section>
      )}

      {/* Üretken Yapay Zeka Aramaları (GEO) */}
      <section className="space-y-5 border-t border-panel-border pt-6">
        <header>
          <h2 className="text-lg font-semibold tracking-tight text-panel-fg">
            Üretken yapay zeka aramaları (GEO)
          </h2>
          <p className="mt-1 text-sm text-panel-fg-secondary">
            ChatGPT, Perplexity, Gemini, Claude ve diğer yapay zeka kaynaklarından gelen trafik ile AI Overview adayı sorgular
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KPICard
            tier={1}
            metricKey="aiSessions"
            kind="count"
            accent="#7c3aed"
            value={aiTraffic ? formatNumber(aiTraffic.totalSessions) : "—"}
            hint={
              <span className="text-xs text-panel-fg-secondary">
                {aiTraffic
                  ? `${aiTraffic.platforms.length} aktif platform`
                  : aiMode === "no_ga4"
                    ? "GA4 bağlantısı bekleniyor"
                    : "Veri alınamadı"}
              </span>
            }
            goodDirection="up"
          />
          <KPICard
            tier={1}
            metricKey="aiUsers"
            kind="count"
            accent="#7c3aed"
            value={aiTraffic ? formatNumber(aiTraffic.totalUsers) : "—"}
            goodDirection="up"
          />
          <KPICard
            tier={1}
            metricKey="aiConversions"
            kind="count"
            accent="#10b981"
            value={aiTraffic ? formatNumber(aiTraffic.totalConversions) : "—"}
            goodDirection="up"
          />
          <KPICard
            tier={1}
            metricKey="aiCandidateQueries"
            kind="count"
            accent="#7c3aed"
            value={formatNumber(aiCandidateQueries.length)}
            hint={
              <span className="text-xs text-panel-fg-secondary">
                Soru &amp; uzun kuyruk sorgular
              </span>
            }
            goodDirection="up"
          />
        </div>

        {aiMode === "no_ga4" ? (
          <EmptyState
            title="Yapay zeka trafiği için GA4 bağlantısı gerekli"
            description="ChatGPT, Perplexity, Gemini ve Claude gibi üretken yapay zeka kaynaklarından gelen oturumları görmek için markanın GA4 mülkünü bağlayın."
          />
        ) : aiMode === "error" ? (
          <EmptyState
            title="Yapay zeka trafiği alınamadı"
            description="GA4 bağlantısından üretken yapay zeka oturumları çekilirken bir hata oluştu."
          />
        ) : aiTraffic && aiTraffic.platforms.length > 0 ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-panel-lg border border-panel-border bg-panel-surface p-4">
              <p className="mb-3 text-sm font-semibold text-panel-fg">
                Platform bazlı yapay zeka oturumları
              </p>
              <AiPlatformBarChart data={aiPlatformChartData} />
            </div>

            <DataTable
              headers={["Yapay zeka platformu", "Oturum", "Kullanıcı", "Dönüşüm"]}
              numericCols={[1, 2, 3]}
            >
              {aiTraffic.platforms.map((p) => (
                <tr key={p.id}>
                  <td className="font-medium text-panel-fg">{p.label}</td>
                  <td className="num">{formatNumber(p.sessions)}</td>
                  <td className="num">{formatNumber(p.users)}</td>
                  <td className="num">{formatNumber(p.conversions)}</td>
                </tr>
              ))}
            </DataTable>
          </div>
        ) : (
          <EmptyState
            title="Bu dönemde yapay zeka kaynaklı oturum yok"
            description="Seçilen tarih aralığında ChatGPT, Perplexity, Gemini veya Claude gibi kaynaklardan kaydedilen oturum bulunamadı."
          />
        )}

        {aiTraffic && aiTraffic.landings.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-panel-fg">
              Yapay zekadan en çok ziyaret edilen sayfalar
            </h3>
            <DataTable
              headers={["İniş sayfası", "Oturum", "Kullanıcı", "Dönüşüm"]}
              numericCols={[1, 2, 3]}
            >
              {aiTraffic.landings.map((l) => (
                <tr key={l.path}>
                  <td className="font-medium text-panel-fg">{l.path}</td>
                  <td className="num">{formatNumber(l.sessions)}</td>
                  <td className="num">{formatNumber(l.users)}</td>
                  <td className="num">{formatNumber(l.conversions)}</td>
                </tr>
              ))}
            </DataTable>
          </div>
        ) : null}

        {aiCandidateQueries.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-panel-fg">
              AI Overview adayı sorgular (soru &amp; uzun kuyruk)
            </h3>
            <DataTable
              headers={[
                "Sorgu",
                "Tip",
                { key: "clicks", label: "Tıklama", metricKey: "gscClicks" },
                { key: "impr", label: "Gösterim", metricKey: "gscImpressions" },
                { key: "ctr", label: "CTR", metricKey: "gscCtr" },
                { key: "pos", label: "Konum", metricKey: "gscPosition" },
              ]}
              numericCols={[2, 3, 4, 5]}
            >
              {aiCandidateQueries.map((q) => (
                <tr key={q.query}>
                  <td className="font-medium text-panel-fg">{q.query}</td>
                  <td>
                    <span className="inline-flex rounded-full bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-700 dark:text-violet-300">
                      {q.kind}
                    </span>
                  </td>
                  <td className="num">{formatNumber(q.clicks)}</td>
                  <td className="num">{formatNumber(q.impressions)}</td>
                  <td className="num">{formatNumber(q.ctr * 100, 2)}%</td>
                  <td className="num">{formatNumber(q.position, 1)}</td>
                </tr>
              ))}
            </DataTable>
          </div>
        ) : null}
      </section>
    </div>
  );
}
