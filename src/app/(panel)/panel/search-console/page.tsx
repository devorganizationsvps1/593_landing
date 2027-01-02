import { ChartLine } from "lucide-react";
import { headers } from "next/headers";
import { Suspense } from "react";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { MetricsCard, PageSection, BrandPage, PanelCard } from "@/components/panel/brand/BrandUi";
import ExpandableTable from "@/components/panel/brand/ExpandableTable";
import { GscTrendChart } from "@/components/panel/charts";
import { resolvePanelTenant } from "@/lib/panel/data";
import { formatNumber, formatRate } from "@/lib/panel/format";
import { resolvePanelDateRange } from "@/lib/panel/period";
import {
  fetchSearchConsoleQuery,
  type GscRow,
} from "@/lib/integrations/google/gsc";
import GeoSection from "@/components/panel/brand/GeoSection";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { extractAiCandidateQueries } from "@/lib/panel/ai-search";
import { loadAiGrowth } from "@/lib/panel/geo-growth";
import { loadGeoState } from "@/lib/panel/geo-store";
import { buildGeoVisibility } from "@/lib/panel/geo-visibility";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { gscPreviousRange, gscTotals, risingQueries } from "@/lib/panel/gsc-compare";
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
  searchParams: Promise<{ period?: string; start?: string; end?: string; compare?: string }>;
}) {
  const h = await headers();
  const slug = h.get("x-tenant-slug")!;
  const sp = await searchParams;
  const compareOn = sp.compare !== "0";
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
    prevQueries?: GscRow[];
    prevDaily?: GscRow[];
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
      const prev = compareOn ? gscPreviousRange(fromYmd, daily) : null;
      // Önceki dönem okunamazsa sayfa karşılaştırmasız açılır.
      const [prevQueries, prevDaily] = prev
        ? await Promise.all([
            fetchSearchConsoleQuery({ siteUrl, ...prev, dimensions: ["query"], rowLimit: 1000 }),
            fetchSearchConsoleQuery({ siteUrl, ...prev, dimensions: ["date"], rowLimit: 500 }),
          ]).catch((err) => {
            console.warn("[gsc önceki dönem]", slug, err instanceof Error ? err.message : err);
            return [[], []] as [GscRow[], GscRow[]];
          })
        : [[], []];
      return {
        prevQueries,
        prevDaily,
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

  const today = await getIstanbulTodayYmd();
  // Beklenmeden başlatılır; GA4 yavaşsa SEO bölümü onu beklemez. İkisi de hata fırlatmaz.
  const growth = loadAiGrowth({
    slug,
    propertyId: ga4PropertyId,
    from: fromYmd,
    to: toYmd,
    today,
    compare: compareOn,
    mock: isMock,
  });
  const visibility = tenant
    ? loadGeoState(tenant.id)
        .then((state) => buildGeoVisibility(state, tenant.name))
        .catch((err) => {
          console.error("[geo görünürlük]", slug, err instanceof Error ? err.message : err);
          return null;
        })
    : Promise.resolve(null);

  const { queryRows, dailyRows, prevQueries = [], prevDaily = [], mode } = await loadGsc();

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

  // Konum karşılaştırması iki dönemde de günlük satırlardan.
  const curTotals = gscTotals(dailyRows);
  const prevTotals = prevDaily.length > 0 && dailyRows.length > 0 ? gscTotals(prevDaily) : null;
  const rising = risingQueries(queryRows, prevQueries);

  const trendData = dailyRows.map((r) => ({
    label: formatDayLabel(r.keys[0] ?? ""),
    clicks: r.clicks,
    impressions: r.impressions,
  }));

  const hasData = queryRows.length > 0 || dailyRows.length > 0;
  const aiCandidateQueries = extractAiCandidateQueries(queryRows, 25);

  return (
    <BrandPage theme="seo" label={range.label}>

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
        <PageSection title="Google arama (SEO)">
          <MetricsCard
            main={[
              { label: "Tıklama", metricKey: "gscClicks", value: formatNumber(periodClicks), hint: `${queryRows.length} sorgu`, delta: prevTotals ? deltaPct(periodClicks, prevTotals.clicks) : null },
              { label: "Gösterim", metricKey: "gscImpressions", value: formatNumber(periodImpr), delta: prevTotals ? deltaPct(periodImpr, prevTotals.impressions) : null },
              { label: "Ort. CTR", metricKey: "gscCtr", value: formatRate(avgCtr * 100), delta: prevTotals ? deltaPct(avgCtr, prevTotals.ctr) : null },
              { label: "Ort. konum", metricKey: "gscPosition", value: formatNumber(avgPos, 1), hint: "Düşük sayı daha iyi", invert: true, delta: curTotals.position != null && prevTotals?.position != null ? deltaPct(curTotals.position, prevTotals.position) : null },
            ]}
          />
          <PanelCard title="Günlük tıklama ve gösterim" icon={ChartLine}>
            <GscTrendChart data={trendData} />
          </PanelCard>
          {rising.length > 0 ? (
            <PageSection title="Yükselen aramalar" note="Önceki döneme göre tıklaması en çok artan aramalar.">
              <ExpandableTable
                initial={5}
                headers={["Sorgu", "Tıklama", "Önceki", "Konum", "Önceki konum"]}
                numericCols={[1, 2, 3, 4]}
                rows={rising.map((r) => (
                  <tr key={r.query}>
                    <td className="font-medium text-panel-fg">{r.query}</td>
                    <td className="num">{formatNumber(r.clicks)}</td>
                    <td className="num">{formatNumber(r.prevClicks)}</td>
                    <td className="num">{formatNumber(r.position, 1)}</td>
                    <td className="num">{formatNumber(r.prevPosition, 1)}</td>
                  </tr>
                ))}
              />
            </PageSection>
          ) : null}
          {queryRows.length > 0 ? (
            <PageSection title="En çok tıklanan aramalar">
              <ExpandableTable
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
                rows={queryRows.slice(0, 40).map((r) => (
                  <tr key={r.keys.join("|")}>
                    <td className="font-medium text-panel-fg">{r.keys[0]}</td>
                    <td className="num">{formatNumber(r.clicks)}</td>
                    <td className="num">{formatNumber(r.impressions)}</td>
                    <td className="num">{formatRate(r.ctr * 100)}</td>
                    <td className="num">{formatNumber(r.position, 1)}</td>
                  </tr>
                ))}
              />
            </PageSection>
          ) : null}
        </PageSection>
      )}

      <Suspense
        fallback={
          <div role="status" className="rounded-2xl border border-panel-border bg-panel-surface p-5 text-sm text-panel-fg-secondary shadow-panel">
            Yapay zeka verileri yükleniyor…
          </div>
        }
      >
        <GeoSection growth={growth} visibility={visibility} />
      </Suspense>

      {aiCandidateQueries.length > 0 ? (
        <PageSection
          title="AI Overview adayı sorgular"
          note="Google aramalarınızdaki soru biçimli ve uzun sorgular. AI Overview'da göründüğünüz anlamına gelmez."
        >
          <ExpandableTable
            headers={[
              "Sorgu",
              "Tip",
              { key: "clicks", label: "Tıklama", metricKey: "gscClicks" },
              { key: "impr", label: "Gösterim", metricKey: "gscImpressions" },
              { key: "ctr", label: "CTR", metricKey: "gscCtr" },
              { key: "pos", label: "Konum", metricKey: "gscPosition" },
            ]}
            numericCols={[2, 3, 4, 5]}
            rows={aiCandidateQueries.map((q) => (
              <tr key={q.query}>
                <td className="font-medium text-panel-fg">{q.query}</td>
                <td>
                  <span className="inline-flex rounded-full bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-700">
                    {q.kind}
                  </span>
                </td>
                <td className="num">{formatNumber(q.clicks)}</td>
                <td className="num">{formatNumber(q.impressions)}</td>
                <td className="num">{formatRate(q.ctr * 100)}</td>
                <td className="num">{formatNumber(q.position, 1)}</td>
              </tr>
            ))}
          />
        </PageSection>
      ) : null}
    </BrandPage>
  );
}
