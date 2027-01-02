"use client";

import { ChartColumnStacked, FileText, ListChecks, Target } from "lucide-react";
import { MetricsCard, PanelCard } from "@/components/panel/brand/BrandUi";
import ExpandableTable from "@/components/panel/brand/ExpandableTable";
import { AiMonthsChart } from "@/components/panel/brand/GeoCharts";
import { btnSecondary } from "@/components/panel/ds/buttons";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { BarList } from "@/components/panel/ds/viz";
import { LoadError, StatusTag, pagePath, type DiscoveryState } from "@/components/panel/geo/shared";
import { formatYmdTr } from "@/lib/date/tr";
import { formatNumber, formatRate } from "@/lib/panel/format";
import { GEO_STATUS, type GeoQuestionStatus, type GeoStatus, type GeoTask } from "@/lib/panel/geo-queries";
import { monthLabel, type GeoVisibility } from "@/lib/panel/geo-visibility";

const SOURCE_HINT = {
  not_connected: (name: string) => `${name} bağlı değil`,
  error: (name: string) => `${name} okunamadı`,
};

export default function GeoOverview({
  visibility: v,
  statuses,
  tasks,
  discovery,
  onRetry,
  onOpenQueries,
}: {
  visibility: GeoVisibility | null;
  statuses: GeoQuestionStatus[];
  tasks: GeoTask[];
  discovery: DiscoveryState;
  onRetry: () => void;
  onOpenQueries: () => void;
}) {
  const ready = typeof discovery === "object" ? discovery : null;
  const wait = discovery === "loading" ? "Yükleniyor…" : "Okunamadı";
  const genAi = ready?.genAi ?? null;
  const g = genAi?.data ?? null;
  const traffic = ready?.traffic ?? null;
  const failed =
    discovery === "error" ||
    (ready != null && [ready.search, ready.genAi, ready.traffic].some((s) => s.status === "error"));
  const measured = v
    ? `${monthLabel(v.month, true)}: ${v.questionCount} sorgu, ${v.platforms.length} platform ölçüldü`
    : "Henüz ölçüm girilmedi";

  return (
    <div className="space-y-5">
      {failed ? <LoadError text="Google verilerinin bir kısmı okunamadı." onRetry={onRetry} /> : null}
      <MetricsCard
        main={[
          { label: "Görünürlük oranı", metricKey: "geoVisibility", value: v ? formatRate(v.rate, 1) : null, hint: measured },
          { label: "Kaynak gösterilme", metricKey: "geoCitation", value: v ? formatRate(v.citationRate, 1) : null, hint: measured },
          {
            label: "Google yapay zeka gösterimi",
            metricKey: "genAiImpressions",
            value: g ? formatNumber(g.current.impressions) : null,
            delta: g?.previous ? deltaPct(g.current.impressions, g.previous.impressions) : null,
            hint: !genAi
              ? wait
              : genAi.status !== "ok"
                ? SOURCE_HINT[genAi.status]("Search Console")
                : g
                  ? `${formatNumber(g.current.clicks)} tıklama, ${formatYmdTr(g.from)} - ${formatYmdTr(g.to)}`
                  : "Google henüz gösterim bildirmedi",
          },
          {
            label: "Yapay zeka oturumu",
            metricKey: "aiSessions",
            value: traffic?.data ? formatNumber(traffic.data.sessions) : null,
            delta: traffic?.data?.previous != null ? deltaPct(traffic.data.sessions, traffic.data.previous) : null,
            hint: !traffic
              ? wait
              : traffic.status !== "ok"
                ? SOURCE_HINT[traffic.status]("GA4")
                : `Son 28 gün${traffic.data.share != null ? `, trafik payı ${formatRate(traffic.data.share)}` : ""}`,
          },
        ]}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <PanelCard title="Takip edilen sorguların durumu" icon={Target} note="Her sorgunun son ölçümüne göre.">
          {statuses.length === 0 ? (
            <p className="text-sm text-panel-fg-secondary">Henüz takip edilen sorgu yok.</p>
          ) : (
            <ul className="divide-y divide-panel-border">
              {(Object.keys(GEO_STATUS) as GeoStatus[]).map((s) => (
                <li key={s} className="flex items-center justify-between gap-3 py-2">
                  <StatusTag status={s} />
                  <span className="text-sm font-semibold tabular-nums text-panel-fg">
                    {formatNumber(statuses.filter((r) => r.status === s).length)} / {formatNumber(statuses.length)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={`${btnSecondary} mt-3`} onClick={onOpenQueries}>
            Sorguları aç
          </button>
        </PanelCard>

        <PanelCard title="Yapılacaklar" icon={ListChecks} note="Rakibin olup markanın olmadığı sorgular önce gelir.">
          {tasks.length === 0 ? (
            <p className="text-sm text-panel-fg-secondary">
              {statuses.length === 0 ? "Sorgu eklendikçe öneriler burada görünür." : "Takip edilen tüm sorgularda kaynak gösteriliyorsunuz."}
            </p>
          ) : (
            <ol className="divide-y divide-panel-border text-sm">
              {tasks.slice(0, 5).map((t) => (
                <li key={t.questionId} className="space-y-1 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 font-medium text-panel-fg [overflow-wrap:anywhere]">{t.text}</span>
                    <StatusTag status={t.status} />
                  </div>
                  <p className="text-panel-fg-secondary">{t.advice}</p>
                </li>
              ))}
            </ol>
          )}
        </PanelCard>
      </div>

      {v ? (
        <BarList
          title="Aynı sorularda öne çıkan markalar"
          data={v.rivals.map((r) => ({ name: r.self ? `${r.name} (marka)` : r.name, value: r.count }))}
          color="var(--ads-accent)"
          keepOrder
        />
      ) : null}

      {g ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <PanelCard
            title="Google yapay zeka sonuçlarında gösterim"
            icon={ChartColumnStacked}
            note="AI Overviews ve AI Mode birlikte. Google veriyi 18 Mayıs 2026'dan itibaren veriyor; ilk ve son ay eksik olabilir."
          >
            <AiMonthsChart
              unit="gösterim"
              data={g.months.map((m) => ({ label: monthLabel(m.month), impressions: m.impressions }))}
              series={[{ key: "impressions", name: "Gösterim", color: "var(--ads-accent)" }]}
            />
          </PanelCard>
          <PanelCard title="Yapay zeka sonuçlarında çıkan sayfalar" icon={FileText} note="Google hangi sorguda çıktığını paylaşmıyor.">
            {g.pages.length === 0 ? (
              <p className="text-sm text-panel-fg-secondary">Bu dönemde sayfa verisi yok.</p>
            ) : (
              <ExpandableTable
                initial={6}
                headers={["Sayfa", "Gösterim", "Tıklama", "CTR"]}
                numericCols={[1, 2, 3]}
                rows={g.pages.map((p) => (
                  <tr key={p.page}>
                    <td className="min-w-44 font-medium text-panel-fg [overflow-wrap:anywhere]">{pagePath(p.page)}</td>
                    <td className="num">{formatNumber(p.impressions)}</td>
                    <td className="num">{formatNumber(p.clicks)}</td>
                    <td className="num">{formatRate(p.ctr * 100)}</td>
                  </tr>
                ))}
              />
            )}
          </PanelCard>
        </div>
      ) : null}
    </div>
  );
}
