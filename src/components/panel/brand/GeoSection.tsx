/** Marka paneli GEO bölümü: yapay zekadan gelen ziyaretler ve cevaplarda görünürlük. */
import { ChartColumnStacked, Eye, ListChecks, Percent } from "lucide-react";
import { MetricsCard, PageSection, PanelCard } from "@/components/panel/brand/BrandUi";
import ExpandableTable from "@/components/panel/brand/ExpandableTable";
import { AiMonthsChart, RateLineChart, type StackSeries } from "@/components/panel/brand/GeoCharts";
import { DataTable } from "@/components/panel/ds";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { CATEGORICAL, OTHER_COLOR } from "@/components/panel/ds/chart-theme";
import { BarList, ShareChart } from "@/components/panel/ds/viz";
import { formatYmdTr } from "@/lib/date/tr";
import {
  AI_PLATFORM_RULES,
  aiDeltaPct,
  aiSharePct,
  MIN_PCT_BASE,
  monthAiSessions,
  type AiMonthRow,
  type AiPlatformId,
} from "@/lib/panel/ai-search";
import { formatNumber, formatRate } from "@/lib/panel/format";
import type { AiGrowth } from "@/lib/panel/geo-growth";
import { monthLabel, type GeoCell, type GeoVisibility } from "@/lib/panel/geo-visibility";

const signed = (n: number, digits = 0) => `${n > 0 ? "+" : ""}${formatNumber(n, digits)}`;

/** Ekranda farkı gösteren metin: "Önceki: 2 (+4)". */
function previousHint(current: number, previous: number | undefined): string | undefined {
  return previous == null ? undefined : `Önceki: ${formatNumber(previous)} (${signed(current - previous)})`;
}

function Badge({ tone, children }: { tone: "good" | "bad" | "plain"; children: string }) {
  const color = {
    good: "bg-emerald-50 text-emerald-700",
    bad: "bg-red-50 text-red-700",
    plain: "bg-zinc-100 text-zinc-600",
  }[tone];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${color}`}>{children}</span>;
}

function Change({ current, previous }: { current: number; previous: number | undefined }) {
  if (!previous) return <Badge tone="good">Yeni</Badge>;
  const diff = current - previous;
  return (
    <Badge tone={diff > 0 ? "good" : diff < 0 ? "bad" : "plain"}>{diff === 0 ? "Aynı" : signed(diff)}</Badge>
  );
}

/** Son 12 ayda en çok oturum getiren 4 platform; kalanı "Diğer". */
function monthsChart(months: AiMonthRow[], lastLabel: string) {
  const totals = new Map<AiPlatformId, number>();
  for (const m of months) {
    for (const [id, n] of Object.entries(m.platforms) as Array<[AiPlatformId, number]>) {
      totals.set(id, (totals.get(id) ?? 0) + n);
    }
  }
  const ranked = [...totals].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const top = ranked.slice(0, 4);
  const series: StackSeries[] = top.map((id, i) => ({
    key: id,
    name: AI_PLATFORM_RULES.find((r) => r.id === id)?.label ?? id,
    color: CATEGORICAL[i]!,
  }));
  if (ranked.length > top.length) series.push({ key: "other", name: "Diğer", color: OTHER_COLOR });
  const data = months.map((m, i) => {
    const row: Record<string, number | string> = {
      label: i === months.length - 1 ? lastLabel : monthLabel(m.month),
    };
    for (const id of top) row[id] = m.platforms[id] ?? 0;
    row.other = ranked.slice(4).reduce((s, id) => s + (m.platforms[id] ?? 0), 0);
    return row;
  });
  return { series, data };
}

export default async function GeoSection({
  growth: growthPromise,
  visibility: visibilityPromise,
}: {
  growth: Promise<AiGrowth>;
  visibility: Promise<GeoVisibility | null>;
}) {
  const [growth, visibility] = await Promise.all([growthPromise, visibilityPromise]);
  return (
    <>
      <TrafficSection growth={growth} />
      {visibility ? <VisibilitySection v={visibility} /> : null}
    </>
  );
}

function TrafficSection({ growth }: { growth: AiGrowth }) {
  const { current: cur, previous: prev, months, status } = growth;
  const share = cur ? aiSharePct(cur.totalSessions, cur.siteSessions) : null;
  const prevShare = prev ? aiSharePct(prev.totalSessions, prev.siteSessions) : null;
  const delta = (k: "totalSessions" | "totalUsers" | "totalConversions") =>
    cur && prev ? aiDeltaPct(cur[k], prev[k]) : null;
  const hasMonths = months.some((m) => monthAiSessions(m) > 0);
  const chart = monthsChart(months, "Bu ay");
  const colorOf = new Map(chart.series.map((s) => [s.key, s.color]));
  const prevPlatforms = new Map(prev?.platforms.map((p) => [p.id, p.sessions]));
  const prevLandings = new Map(prev?.landings.map((l) => [l.path, l.sessions]));
  const gone = prev?.platforms.filter((p) => !cur?.platforms.some((c) => c.id === p.id)) ?? [];

  return (
    <PageSection
      title="Yapay zeka aramaları (GEO)"
      note="ChatGPT, Perplexity, Gemini, Claude ve diğer yapay zeka kaynaklarından gelen ziyaretler."
    >
      {status === "no_ga4" ? (
        <EmptyState
          title="Yapay zeka trafiği için GA4 bağlantısı gerekli"
          description="ChatGPT, Perplexity, Gemini ve Claude gibi üretken yapay zeka kaynaklarından gelen oturumları görmek için markanın GA4 mülkünü bağlayın."
        />
      ) : !cur ? (
        <EmptyState
          title="Yapay zeka trafiği alınamadı"
          description="GA4 bağlantısından üretken yapay zeka oturumları çekilirken bir hata oluştu."
        />
      ) : (
        <>
          <MetricsCard
            main={[
              {
                label: "Yapay zeka oturumu",
                metricKey: "aiSessions",
                value: formatNumber(cur.totalSessions),
                delta: delta("totalSessions"),
                hint: previousHint(cur.totalSessions, prev?.totalSessions),
              },
              {
                label: "Kullanıcı",
                metricKey: "aiUsers",
                value: formatNumber(cur.totalUsers),
                delta: delta("totalUsers"),
                hint: previousHint(cur.totalUsers, prev?.totalUsers),
              },
              {
                label: "Dönüşüm",
                metricKey: "aiConversions",
                value: formatNumber(cur.totalConversions),
                delta: delta("totalConversions"),
                hint: previousHint(cur.totalConversions, prev?.totalConversions),
              },
              {
                label: "Trafik payı",
                metricKey: "aiShare",
                value: share == null ? null : formatRate(share),
                hint: prevShare == null ? "Tüm site oturumları içinde" : `Önceki: ${formatRate(prevShare)}`,
              },
            ]}
            note={
              prev && prev.totalSessions < MIN_PCT_BASE
                ? "Önceki dönemde sayı çok küçük olduğu için yüzde yerine fark gösteriliyor."
                : undefined
            }
          />

          {hasMonths ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <PanelCard
                title="Aylara göre yapay zeka oturumu"
                icon={ChartColumnStacked}
                note="Son 12 ay, seçili dönemden bağımsız. Bu ay henüz bitmedi."
              >
                <AiMonthsChart data={chart.data} series={chart.series} />
              </PanelCard>
              <PanelCard title="Aylara göre trafik payı" icon={Percent} note="Yapay zeka oturumlarının tüm site oturumlarına oranı.">
                <RateLineChart
                  data={months.map((m, i) => ({
                    label: i === months.length - 1 ? "Bu ay" : monthLabel(m.month),
                    share: aiSharePct(monthAiSessions(m), m.siteSessions),
                  }))}
                  series={[{ key: "share", name: "Trafik payı", color: "var(--ads-accent)" }]}
                />
              </PanelCard>
            </div>
          ) : null}

          {cur.platforms.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <ShareChart
                title="Platformlara göre oturum"
                data={cur.platforms.map((p) => ({
                  name: p.label,
                  value: p.sessions,
                  color: hasMonths ? (colorOf.get(p.id) ?? OTHER_COLOR) : undefined,
                }))}
                maxSlices={cur.platforms.length}
              />
              <DataTable
                headers={["Platform", "Oturum", ...(prev ? ["Önceki", "Değişim"] : []), "Kullanıcı", "Dönüşüm"]}
                numericCols={prev ? [1, 2, 3, 4, 5] : [1, 2, 3]}
              >
                {[...cur.platforms, ...gone.map((p) => ({ ...p, sessions: 0, users: 0, conversions: 0 }))].map((p) => (
                  <tr key={p.id}>
                    <td className="font-medium text-panel-fg">{p.label}</td>
                    <td className="num">{formatNumber(p.sessions)}</td>
                    {prev ? (
                      <>
                        <td className="num">{formatNumber(prevPlatforms.get(p.id) ?? 0)}</td>
                        <td className="num">
                          <Change current={p.sessions} previous={prevPlatforms.get(p.id)} />
                        </td>
                      </>
                    ) : null}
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

          {cur.landings.length > 0 ? (
            <div className="space-y-2 pt-2">
              <h3 className="text-base font-bold tracking-tight text-panel-fg">
                Yapay zekadan en çok ziyaret edilen sayfalar
              </h3>
              <ExpandableTable
                headers={["İniş sayfası", "Oturum", ...(prev ? ["Önceki", "Değişim"] : []), "Kullanıcı", "Dönüşüm"]}
                numericCols={prev ? [1, 2, 3, 4, 5] : [1, 2, 3]}
                rows={cur.landings.slice(0, 30).map((l) => (
                  <tr key={l.path}>
                    <td className="font-medium text-panel-fg [overflow-wrap:anywhere]">{l.path}</td>
                    <td className="num">{formatNumber(l.sessions)}</td>
                    {prev ? (
                      <>
                        <td className="num">{formatNumber(prevLandings.get(l.path) ?? 0)}</td>
                        <td className="num">
                          <Change current={l.sessions} previous={prevLandings.get(l.path)} />
                        </td>
                      </>
                    ) : null}
                    <td className="num">{formatNumber(l.users)}</td>
                    <td className="num">{formatNumber(l.conversions)}</td>
                  </tr>
                ))}
              />
            </div>
          ) : null}
        </>
      )}
    </PageSection>
  );
}

const CELL_CHANGE: Record<NonNullable<GeoCell["change"]>, { text: string; tone: "good" | "bad" } | null> = {
  new: { text: "Yeni", tone: "good" },
  up: { text: "Arttı", tone: "good" },
  down: { text: "Azaldı", tone: "bad" },
  lost: { text: "Kayboldu", tone: "bad" },
  same: null,
};

function VisibilitySection({ v }: { v: GeoVisibility }) {
  const pointHint = (change: number | null) =>
    change == null
      ? "İlk ölçüm"
      : change === 0
        ? `${monthLabel(v.previousMonth!)} ile aynı`
        : `${monthLabel(v.previousMonth!)} ayına göre ${signed(change, 1)} puan`;
  const self = v.rivals.find((r) => r.self)!;
  const inChart = new Set(v.series.map((s) => s.month));
  // Aynı aydaki işler tek işarette toplanır: "1, 2".
  const marks = new Map<string, number[]>();
  v.actions.forEach((a, i) => {
    const m = a.date.slice(0, 7);
    if (inChart.has(m)) marks.set(m, [...(marks.get(m) ?? []), i + 1]);
  });

  return (
    <PageSection
      title="Yapay zeka cevaplarında görünürlük"
      note={`${monthLabel(v.month, true)} ölçümü. Her ay aynı sorular yapay zekaya sorulur, markanızın cevaplarda geçip geçmediğine bakılır. Cevaplar kişiye ve zamana göre değişebilir.`}
    >
      <MetricsCard
        main={[
          { label: "Görünürlük oranı", metricKey: "geoVisibility", value: formatRate(v.rate, 1), hint: pointHint(v.rateChange) },
          { label: "Kaynak gösterilme", metricKey: "geoCitation", value: formatRate(v.citationRate, 1), hint: pointHint(v.citationChange) },
          {
            label: "Göründüğünüz sonuç",
            metricKey: "geoCells",
            value: `${formatNumber(self.count)} / ${formatNumber(v.checkCount)}`,
            hint: "Soru ve platform eşleşmesi",
          },
          { label: "Takip edilen soru", value: formatNumber(v.questionCount), hint: `${v.platforms.length} platformda` },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <PanelCard title="Görünürlük gelişimi" icon={Eye} note={marks.size > 0 ? "Numaralar aşağıdaki çalışmaları gösterir." : undefined}>
          <RateLineChart
            full
            data={v.series.map((s) => ({ label: monthLabel(s.month), rate: s.rate, citation: s.citationRate }))}
            series={[
              { key: "rate", name: "Görünürlük", color: "var(--ads-accent)" },
              { key: "citation", name: "Kaynak gösterilme", color: CATEGORICAL[1] },
            ]}
            marks={[...marks].map(([m, nums]) => ({ label: monthLabel(m), text: nums.join(", ") }))}
          />
        </PanelCard>
        <BarList
          title="Aynı sorularda öne çıkan markalar"
          data={v.rivals.map((r) => ({ name: r.self ? `${r.name} (siz)` : r.name, value: r.count }))}
          color="var(--ads-accent)"
          keepOrder
        />
      </div>
      {v.actions.length > 0 ? (
        <PanelCard title="Yapılan GEO çalışmaları" icon={ListChecks}>
          <ol className="space-y-2 text-sm">
            {v.actions.map((a, i) => (
              <li key={a.id} className="flex gap-3">
                <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-panel-fg-secondary">{i + 1}.</span>
                <span className="min-w-0 flex-1 text-panel-fg [overflow-wrap:anywhere]">{a.title}</span>
                <time dateTime={a.date} className="shrink-0 text-panel-fg-secondary">{formatYmdTr(a.date)}</time>
              </li>
            ))}
          </ol>
        </PanelCard>
      ) : null}
      <div className="space-y-2 pt-2">
        <h3 className="text-base font-bold tracking-tight text-panel-fg">Soru soru sonuçlar</h3>
        <p className="text-sm text-panel-fg-secondary">2/3: soru üç kez soruldu, markanız iki cevapta geçti.</p>
        <ExpandableTable
          headers={["Soru", ...v.platforms.map((p) => p.label)]}
          rows={v.table.map((q) => (
            <tr key={q.id}>
              <td className="min-w-52 font-medium text-panel-fg">{q.text}</td>
              {v.platforms.map((p) => {
                const c = q.cells.find((x) => x.platform === p.id);
                const change = c?.change ? CELL_CHANGE[c.change] : null;
                return (
                  <td key={p.id}>
                    {c ? (
                      <span className="flex flex-wrap items-center gap-1.5 tabular-nums">
                        <span className={c.mentions > 0 ? "font-semibold" : "text-panel-fg-secondary"}>
                          {c.mentions}/{c.runs}
                        </span>
                        {c.citations > 0 ? <Badge tone="plain">Kaynak</Badge> : null}
                        {change ? <Badge tone={change.tone}>{change.text}</Badge> : null}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        />
      </div>
    </PageSection>
  );
}
