"use client";

import { Suspense, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { deltaPct, shortDay } from "@/components/panel/ds/chart-theme";
import {
  CompareBarChart,
  CompareTrendChart,
  type ComparePoint,
  type VizFormat,
} from "@/components/panel/ds/viz";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import SyncButton from "@/components/panel/SyncButton";
import {
  Card,
  dash,
  Delta,
  Findings,
  FindingsRow,
  GOAL_COLOR,
  GoalTag,
  pct,
  Pills,
  RankedBars,
  SegmentedBar,
  SERIES_A,
  SERIES_B,
  ShareMeter,
  Stat,
  Tabs,
  Td,
  Th,
  ThinSegments,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import {
  BeforeAfter,
  BrandSelect,
  GoalSummaryCard,
  ReadOnlyBadge,
  comparePeriodNote,
} from "@/components/panel/ads-control/ControlUi";
import { CreativeAnalysis } from "@/components/panel/ads-control/CreativeAnalysis";
import { GoogleControlHierarchy } from "@/components/panel/ads-control/GoogleControlHierarchy";
import { goalLabel, type AdGoal, type TenantKind } from "@/lib/panel/ads-control/core";
import { formatAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { googleTotalsAsCreative } from "@/lib/panel/ads-control/creative-scores";
import {
  G_DECISION_LABEL,
  type GAdRow,
  type GAuctionRow,
  type GCampaignRow,
  type GDay,
  type GGeoRow,
  type GGoalSummary,
  type GKeywordRow,
  type GoogleControlSnapshot,
  type GRow,
} from "@/lib/panel/ads-control/google-load";
import type { WinnerItem } from "@/lib/panel/ads-control/winners-memory";
import {
  biddingLabel,
  channelLabel,
  EBM_LABEL,
  TBM_LABEL,
  type GDecision,
  type GMetrics,
  type GTotals,
} from "@/lib/panel/ads-control/google-rules";
import type { GoogleAnalyzeSnapshot } from "@/lib/panel/ads-publish/google-analyze";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

const DECISION_CLASS: Record<GDecision, string> = {
  scale: "bg-emerald-600 text-white ring-emerald-700",
  keep: "bg-sky-600 text-white ring-sky-700",
  fix: "bg-amber-500 text-white ring-amber-600",
  close: "bg-red-600 text-white ring-red-700",
  wait: "bg-zinc-500 text-white ring-zinc-600",
};
const VERDICT_CLASS = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  watch: "bg-amber-50 text-amber-700 ring-amber-200",
  bad: "bg-red-50 text-red-700 ring-red-200",
} as const;

const CAPTURED = "#d4d4d8";

const TABS = [
  { id: "campaigns", label: "Kampanyalar" },
  { id: "ads", label: "Reklamlar" },
  { id: "geo", label: "Bölgeler" },
  { id: "auction", label: "Açık artırma" },
  { id: "terms", label: "Arama terimleri" },
  { id: "keywords", label: "Anahtar kelimeler" },
] as const;
type TabId = (typeof TABS)[number]["id"];
type GoalFilter = "all" | AdGoal;
type ChannelFilter = "all" | "SEARCH" | "PERFORMANCE_MAX" | "other";
export type GoogleView = "brand" | "all";

/** Google'da hedef adı: tıklama odaklı teklif "trafik", dönüşüm odaklı "satış". */
const gLabel = (goal: AdGoal, kind: TenantKind) =>
  goal === "traffic" ? "Trafik (tıklama)" : goal === "other" ? "Bilinirlik" : goalLabel("sales", kind);

const channelOf = (raw: string | null | undefined): ChannelFilter => {
  const c = (raw ?? "").toUpperCase();
  if (c === "SEARCH") return "SEARCH";
  if (c === "PERFORMANCE_MAX") return "PERFORMANCE_MAX";
  return "other";
};

type Kpi = { label: string; value: string; delta?: ReactNode };

function goalKpis(g: GGoalSummary, kind: TenantKind, cur: string): Kpi[] {
  const { cur: t, prev: p, metrics: m, prevMetrics: pm } = g;
  const money = (n: number) => formatTry(n, cur);
  const cost: Kpi = {
    label: "Maliyet",
    value: money(t.cost),
    delta: <Delta cur={t.cost} prev={p.cost} tone="spend" />,
  };
  const cpc: Kpi = { label: TBM_LABEL, value: dash(m.cpc, (n) => unitMoney(n, cur)), delta: <Delta cur={m.cpc} prev={pm.cpc} inverse /> };
  const ctr: Kpi = { label: "CTR", value: pct(m.ctr), delta: <Delta cur={m.ctr} prev={pm.ctr} /> };
  if (g.goal === "traffic") {
    return [cost, cpc, { label: "Tıklama", value: formatNumber(t.clicks), delta: <Delta cur={t.clicks} prev={p.clicks} /> }, ctr, { label: "Gösterim", value: formatNumber(t.impr), delta: <Delta cur={t.impr} prev={p.impr} /> }];
  }
  if (g.goal === "other") {
    return [cost, { label: "Gösterim", value: formatNumber(t.impr), delta: <Delta cur={t.impr} prev={p.impr} /> }, ctr, cpc];
  }
  const cpa: Kpi = { label: EBM_LABEL, value: dash(m.cpa, (n) => unitMoney(n, cur)), delta: <Delta cur={m.cpa} prev={pm.cpa} inverse /> };
  const conv: Kpi = { label: "Dönüşüm", value: formatConv(t.conv), delta: <Delta cur={t.conv} prev={p.conv} /> };
  const cvr: Kpi = { label: "CVR", value: pct(m.cvr), delta: <Delta cur={m.cvr} prev={pm.cvr} /> };
  return kind === "ecommerce"
    ? [
        cost,
        { label: "ROAS", value: dash(m.roas, (n) => `${formatNumber(n, 2)}x`), delta: <Delta cur={m.roas} prev={pm.roas} /> },
        { label: "Ciro", value: money(t.convValue), delta: <Delta cur={t.convValue} prev={p.convValue} /> },
        conv,
        cpa,
        cvr,
        cpc,
      ]
    : [cost, cpa, conv, cvr, cpc];
}

type Col<R> = { head: string; cell: (r: R) => ReactNode };

function campaignColumns(goal: AdGoal, kind: TenantKind, cur: string): Col<GCampaignRow>[] {
  const money = (n: number) => unitMoney(n, cur);
  const cpc: Col<GCampaignRow> = { head: TBM_LABEL, cell: (r) => <>{dash(r.metrics.cpc, money)}<Delta cur={r.metrics.cpc} prev={r.prevMetrics?.cpc ?? null} inverse /></> };
  const ctr: Col<GCampaignRow> = { head: "CTR", cell: (r) => <>{pct(r.metrics.ctr)}<Delta cur={r.metrics.ctr} prev={r.prevMetrics?.ctr ?? null} /></> };
  const impr: Col<GCampaignRow> = { head: "Gösterim", cell: (r) => formatNumber(r.totals.impr) };
  if (goal === "traffic") return [cpc, { head: "Tıklama", cell: (r) => formatNumber(r.totals.clicks) }, ctr, impr];
  if (goal === "other") return [impr, ctr, cpc];
  return [
    kind === "ecommerce"
      ? { head: "ROAS", cell: (r) => <>{dash(r.metrics.roas, (n) => `${formatNumber(n, 2)}x`)}<Delta cur={r.metrics.roas} prev={r.prevMetrics?.roas ?? null} /></> }
      : { head: EBM_LABEL, cell: (r) => <>{dash(r.metrics.cpa, money)}<Delta cur={r.metrics.cpa} prev={r.prevMetrics?.cpa ?? null} inverse /></> },
    { head: "Dönüşüm", cell: (r) => formatConv(r.totals.conv) },
    { head: "CVR", cell: (r) => <>{pct(r.metrics.cvr)}<Delta cur={r.metrics.cvr} prev={r.prevMetrics?.cvr ?? null} /></> },
    cpc,
    ctr,
  ];
}

/** Arama gösterim payı: kazanılan + bütçeden kayıp + sıralamadan kayıp = %100. */
function LostShare({ budget, rank }: { budget: number | null; rank: number | null }) {
  if (budget == null && rank == null) return <span className="text-zinc-300">–</span>;
  const b = Math.max(0, (budget ?? 0) * 100);
  const r = Math.max(0, (rank ?? 0) * 100);
  const won = Math.max(0, 100 - b - r);
  return (
    <div className="w-[10rem]">
      <ThinSegments
        ariaLabel="Arama gösterim payı"
        segments={[
          { key: "won", label: "Kazanılan", share: won, color: CAPTURED },
          { key: "budget", label: "Bütçeden kayıp", share: b, color: SERIES_B },
          { key: "rank", label: "Sıralamadan kayıp", share: r, color: SERIES_A },
        ]}
      />
      <p className="mt-1 text-[11px] text-zinc-500">
        bütçe %{formatNumber(b, 0)} · sıralama %{formatNumber(r, 0)}
      </p>
    </div>
  );
}

function CampaignsTable({
  rows,
  goal,
  kind,
  currency,
}: {
  rows: GCampaignRow[];
  goal: AdGoal;
  kind: TenantKind;
  currency: string;
}) {
  const cols = campaignColumns(goal, kind, currency);
  const total = rows.reduce((s, r) => s + r.totals.cost, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>Karar</Th>
            <Th>Kampanya</Th>
            <Th right>Maliyet</Th>
            {cols.map((c) => (
              <Th key={c.head} right>{c.head}</Th>
            ))}
            <Th>Gösterim payı</Th>
          </tr>
        </thead>
        {rows.map((r) => (
          <tbody key={r.id} className="border-t border-zinc-100">
            <tr>
              <Td>
                <div className="w-[10.5rem]">
                  <span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ring-1 ${DECISION_CLASS[r.decision]}`}>
                    {G_DECISION_LABEL[r.decision]}
                  </span>
                  <p className="mt-1 text-[11px] text-zinc-500">{r.decisionReason}</p>
                </div>
              </Td>
              <Td>
                <p className="max-w-[240px] truncate font-medium" title={r.name}>{r.name}</p>
                <p className="text-[11px] text-zinc-400">{r.brand ? "Marka" : "Marka dışı / diğer"}</p>
                <p className="max-w-[240px] text-[11px] text-zinc-500">
                  {r.channelType || r.biddingStrategyType
                    ? `${channelLabel(r.channelType)} → ${biddingLabel(r.biddingStrategyType)}`
                    : "Yapı okunamadı (hedef addan tahmin)"}
                </p>
              </Td>
              <Td right>
                {formatTry(r.totals.cost, currency)}
                <ShareMeter share={total > 0 ? (r.totals.cost / total) * 100 : 0} color={GOAL_COLOR[goal]} />
              </Td>
              {cols.map((c) => (
                <Td key={c.head} right>{c.cell(r)}</Td>
              ))}
              <Td><LostShare budget={r.budgetLost} rank={r.rankLost} /></Td>
            </tr>
            <FindingsRow colSpan={cols.length + 4} items={r.findings} />
          </tbody>
        ))}
      </table>
    </div>
  );
}

function RowsTable({
  rows,
  nameLabel,
  kind,
  currency,
  emptyText,
  subLine,
}: {
  rows: GRow[];
  nameLabel: string;
  kind: TenantKind;
  currency: string;
  emptyText: string;
  subLine?: (r: GRow) => ReactNode;
}) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">{emptyText}</p>;
  const max = Math.max(...rows.map((r) => r.totals.cost), 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>{nameLabel}</Th>
            <Th right>Maliyet</Th>
            <Th right>Tıklama</Th>
            <Th right>CTR</Th>
            <Th right>{TBM_LABEL}</Th>
            <Th right>Dönüşüm</Th>
            <Th right>CVR</Th>
            <Th right>{kind === "ecommerce" ? "ROAS" : EBM_LABEL}</Th>
          </tr>
        </thead>
        {rows.map((r) => {
          // Trafik kampanyasının terimi dönüşümle yargılanmaz: dönüşüm sütunları soluk.
          const muted = r.goal !== "sales" ? "text-zinc-400" : "";
          return (
            <tbody key={r.id} className="border-t border-zinc-100">
              <tr>
                <Td>
                  <p className="max-w-[260px] truncate font-medium" title={r.name}>{r.name}</p>
                  <p className="max-w-[260px] truncate text-[11px] text-zinc-400" title={r.parent}>{r.parent}</p>
                  {subLine ? <p className="text-[11px] text-zinc-500">{subLine(r)}</p> : null}
                  {r.goal !== "sales" ? <GoalTag goal={r.goal} label={gLabel(r.goal, kind)} /> : null}
                </Td>
                <Td right>
                  {formatTry(r.totals.cost, currency)}
                  <ShareMeter share={max > 0 ? (r.totals.cost / max) * 100 : 0} color={GOAL_COLOR[r.goal]} />
                </Td>
                <Td right>{formatNumber(r.totals.clicks)}</Td>
                <Td right>{pct(r.metrics.ctr)}</Td>
                <Td right>{dash(r.metrics.cpc, (n) => unitMoney(n, currency))}</Td>
                <Td right><span className={muted}>{formatConv(r.totals.conv)}</span></Td>
                <Td right><span className={muted}>{pct(r.metrics.cvr)}</span></Td>
                <Td right>
                  <span className={muted}>
                    {kind === "ecommerce"
                      ? dash(r.metrics.roas, (n) => `${formatNumber(n, 2)}x`)
                      : dash(r.metrics.cpa, (n) => unitMoney(n, currency))}
                  </span>
                </Td>
              </tr>
              <FindingsRow colSpan={8} items={r.findings} />
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function AuctionTable({ rows, emptyText }: { rows: GAuctionRow[]; emptyText: string }) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">{emptyText}</p>;
  const sharePct = (n: number | null) => (n == null ? "–" : `%${formatNumber(n * 100, 0)}`);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>Rakip / kampanya</Th>
            <Th right>Gösterim payı</Th>
            <Th right>Örtüşme</Th>
            <Th right>Üst sıra</Th>
            <Th right>Outrank</Th>
            <Th right>Üst IS</Th>
            <Th right>Mutlak üst</Th>
          </tr>
        </thead>
        {rows.map((r) => (
          <tbody key={r.id} className="border-t border-zinc-100">
            <tr>
              <Td>
                <p className="max-w-[240px] truncate font-medium" title={r.domain}>{r.domain}</p>
                <p className="max-w-[240px] truncate text-[11px] text-zinc-400" title={r.campaign}>{r.campaign}</p>
              </Td>
              <Td right>{sharePct(r.searchImpressionShare)}</Td>
              <Td right>{sharePct(r.overlapRate)}</Td>
              <Td right>{sharePct(r.positionAboveRate)}</Td>
              <Td right>{sharePct(r.outrankingShare)}</Td>
              <Td right>{sharePct(r.topImpressionPercentage)}</Td>
              <Td right>{sharePct(r.absoluteTopImpressionPercentage)}</Td>
            </tr>
            <FindingsRow colSpan={7} items={r.findings} />
          </tbody>
        ))}
      </table>
    </div>
  );
}

function series(
  daily: GDay[],
  prevDaily: GDay[],
  goals: AdGoal[],
  pick: (t: GTotals) => number,
): { points: ComparePoint[]; total: number; prevTotal: number } {
  const sum = (d: GDay | undefined) => (d ? goals.reduce((s, g) => s + pick(d.goals[g]), 0) : null);
  const points = daily.map((d, i) => ({
    label: shortDay(d.date),
    current: sum(d) ?? 0,
    previous: sum(prevDaily[i]),
  }));
  return {
    points,
    total: points.reduce((s, p) => s + p.current, 0),
    prevTotal: points.reduce((s, p) => s + (p.previous ?? 0), 0),
  };
}

function primaryKpi(goal: AdGoal, kind: TenantKind, cur: string, bench: GGoalSummary) {
  const money = (n: number) => unitMoney(n, cur);
  if (goal === "sales" && kind === "ecommerce")
    return { title: "ROAS", pick: (m: GMetrics) => m.roas, ref: bench.nonBrandMetrics.roas, format: (n: number) => `${formatNumber(n, 2)}x`, better: "Yüksek daha iyi." };
  if (goal === "sales")
    return { title: EBM_LABEL, pick: (m: GMetrics) => m.cpa, ref: bench.nonBrandMetrics.cpa, format: money, better: "Düşük daha iyi." };
  return { title: TBM_LABEL, pick: (m: GMetrics) => m.cpc, ref: bench.nonBrandMetrics.cpc, format: money, better: "Düşük daha iyi." };
}

/** Tüm markalar — eski "Google analiz" ekranı: marka bazında kampanya metrikleri. */
function Overview({
  overview,
  onPickBrand,
}: {
  overview: GoogleAnalyzeSnapshot;
  onPickBrand: (slug: string) => void;
}) {
  const brands = overview.brands;
  if (brands.length === 0) {
    return <EmptyState title="Google Ads verisi yok" description="Bu dönemde harcama kaydı veya bağlı hesap bulunmuyor." />;
  }
  const byCurrency = new Map<string, typeof brands>();
  for (const b of brands) {
    const c = (b.currency || "TRY").toUpperCase();
    byCurrency.set(c, [...(byCurrency.get(c) ?? []), b]);
  }
  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-500">
        Dönem {overview.startDate} → {overview.endDate} · marka analiziyle aynı aralık ·{" "}
        {overview.conversionColumn}. Lead hesapta üst sayı nitelikli dönüşümdür; sayfa ziyareti ayrıca yazılır.
      </p>
      {[...byCurrency.entries()].map(([currency, list]) => {
        const spenders = list.filter((b) => b.cost > 0).sort((a, b) => b.cost - a.cost);
        const total = list.reduce((s, b) => s + b.cost, 0);
        const conv = list.reduce((s, b) => s + b.conversions, 0);
        return (
          <Card
            key={currency}
            title={`Markalara göre maliyet · ${currency}`}
            note={`${spenders.length} marka harcadı · toplam ${formatTry(total, currency)} · ${formatConv(conv)} nitelikli`}
          >
            <RankedBars
              items={spenders.slice(0, 15).map((b) => ({ key: b.id, label: b.name, value: b.cost, sub: `· ${formatConv(b.conversions)} nitelikli${b.pageVisits > 0 ? ` · ${formatConv(b.pageVisits)} sayfa ziyareti` : ""}` }))}
              format={(n) => formatTry(n, currency)}
              color={SERIES_B}
              emptyText="Bu dönemde harcama yok."
            />
          </Card>
        );
      })}

      {brands.map((brand) => (
        <details key={brand.id} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2 px-5 py-4">
            <span>
              <span className="text-sm font-semibold">{brand.name}</span>
              <span className="ml-2 text-[11px] text-zinc-500">
                Hesap {brand.adsCustomerId ? formatAdsCustomerId(brand.adsCustomerId) : "eşleşmedi"}
                {brand.sharedWith.length > 0 ? ` · aynı hesap: ${brand.sharedWith.join(", ")}` : ""}
                {" · "}
                {brand.timezone} · {brand.currency} · {brand.conversionColumn}
              </span>
            </span>
            <span className="text-xs text-zinc-600">
              {formatTry(brand.cost, brand.currency)} · {formatConv(brand.conversions)} nitelikli
              {brand.pageVisits > 0 ? ` · ${formatConv(brand.pageVisits)} sayfa ziyareti hariç` : ""}
              {" · "}
              <span className="font-medium underline underline-offset-2">{brand.campaigns.length} kampanyayı göster</span>
            </span>
          </summary>
          <div className="border-t border-zinc-100">
            {brand.pageVisits > 0 ? (
              <p className="px-5 pt-3 text-[11px] text-amber-800">
                Üst sayı nitelikli dönüşüm. Kampanya satırı kayıtlı toplamdır; {formatConv(brand.pageVisits)} sayfa ziyareti satırlara dağılmış olabilir.
              </p>
            ) : null}
            {brand.campaigns.length === 0 ? (
              <p className="px-5 py-4 text-sm text-zinc-400">Bu dönemde kampanya harcaması yok.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="border-b border-zinc-100">
                    <tr>
                      <Th>Kampanya</Th>
                      <Th right>Maliyet</Th>
                      <Th right>Gösterim</Th>
                      <Th right>Tıklama</Th>
                      <Th right>Dönüşüm</Th>
                      <Th right>CPA</Th>
                      <Th right>ROAS</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-50">
                    {brand.campaigns.map((c) => (
                      <tr key={c.campaignId}>
                        <Td><span className="font-medium">{c.campaignName}</span></Td>
                        <Td right>
                          {formatTry(c.cost, brand.currency)}
                          <ShareMeter share={brand.cost > 0 ? (c.cost / brand.cost) * 100 : 0} color={SERIES_B} />
                        </Td>
                        <Td right>{formatNumber(c.impressions)}</Td>
                        <Td right>{formatNumber(c.clicks)}</Td>
                        <Td right>{formatConv(c.conversions)}</Td>
                        <Td right>{dash(c.cpa, (n) => formatTry(n, brand.currency))}</Td>
                        <Td right>{dash(c.roas, (n) => `${formatNumber(n, 2)}x`)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {brand.adsCustomerId ? (
              <div className="border-t border-zinc-100 px-5 py-3">
                <button type="button" onClick={() => onPickBrand(brand.slug)} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:border-zinc-400">
                  Bu markayı kural kitabıyla incele →
                </button>
              </div>
            ) : null}
          </div>
        </details>
      ))}
    </div>
  );
}

export default function GoogleControlBoard({
  view,
  snapshot,
  overview,
  rangeLabel,
  winners = [],
}: {
  view: GoogleView;
  /** Marka analizi (view = "brand"). */
  snapshot: GoogleControlSnapshot | null;
  /** Tüm markalar (view = "all"). */
  overview: GoogleAnalyzeSnapshot | null;
  rangeLabel: string;
  winners?: WinnerItem[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [tab, setTab] = useState<TabId>("campaigns");
  const [panelTab, setPanelTab] = useState<"creatives" | "hierarchy">("creatives");
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");

  function go(patch: { view?: GoogleView; brand?: string }) {
    const next = new URLSearchParams(sp.toString());
    if (patch.view === "all") next.set("view", "all");
    if (patch.view === "brand") next.delete("view");
    if (patch.brand) next.set("brand", patch.brand);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const brand = snapshot?.brand ?? null;
  const summary = snapshot?.summary ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-zinc-900">
              Google Ads kontrol
            </h2>
            <ReadOnlyBadge />
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Search / PMax · {TBM_LABEL} / {EBM_LABEL} · {rangeLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view === "brand" && snapshot && brand ? (
            <BrandSelect
              value={brand.slug}
              options={snapshot.brands}
              onChange={(slug) => go({ brand: slug })}
            />
          ) : null}
          {view === "brand" && brand ? (
            <SyncButton
              provider="google"
              tenantSlug={brand.slug}
              compact
              label="Veriyi çek"
            />
          ) : null}
        </div>
      </div>

      <Pills
        ariaLabel="Görünüm"
        active={view}
        onChange={(v) => go({ view: v })}
        options={[
          { id: "brand" as GoogleView, label: "Marka analizi" },
          { id: "all" as GoogleView, label: "Tüm markalar" },
        ]}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Suspense fallback={null}>
          <PeriodFilterBar label={rangeLabel} />
        </Suspense>
        {view === "brand" && snapshot && snapshot.goals.length > 1 && brand ? (
          <Pills
            ariaLabel="Hedef filtresi"
            active={goalFilter}
            onChange={setGoalFilter}
            options={[
              { id: "all" as GoalFilter, label: "Tüm hedefler" },
              ...snapshot.goals.map((g) => ({
                id: g.goal as GoalFilter,
                label: gLabel(g.goal, brand.kind),
                color: GOAL_COLOR[g.goal],
              })),
            ]}
          />
        ) : null}
      </div>

      {view === "all" ? (
        overview ? (
          <Overview overview={overview} onPickBrand={(slug) => go({ view: "brand", brand: slug })} />
        ) : null
      ) : !snapshot || !brand || !summary ? (
        <EmptyState title="Google Ads verisi yok" description="Bağlı Google Ads hesabı olan marka bulunamadı." />
      ) : (
        <BrandView
          snapshot={snapshot}
          goalFilter={goalFilter}
          setGoalFilter={setGoalFilter}
          tab={tab}
          setTab={setTab}
          panelTab={panelTab}
          setPanelTab={setPanelTab}
          winners={winners}
        />
      )}
    </div>
  );
}

function BrandView({
  snapshot,
  goalFilter,
  setGoalFilter,
  tab,
  setTab,
  panelTab,
  setPanelTab,
  winners,
}: {
  snapshot: GoogleControlSnapshot;
  goalFilter: GoalFilter;
  setGoalFilter: (g: GoalFilter) => void;
  tab: TabId;
  setTab: (t: TabId) => void;
  panelTab: "creatives" | "hierarchy";
  setPanelTab: (t: "creatives" | "hierarchy") => void;
  winners: WinnerItem[];
}) {
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const brand = snapshot.brand;
  const summary = snapshot.summary;
  if (!brand || !summary) return null;
  const kind = brand.kind;
  const cur = brand.currency;
  const label = (g: AdGoal) => gLabel(g, kind);
  const present = snapshot.goals.map((g) => g.goal);
  const active: GoalFilter = goalFilter !== "all" && !present.includes(goalFilter) ? "all" : goalFilter;
  const visibleGoals = snapshot.goals.filter((g) => active === "all" || g.goal === active);
  const visibleKeys = visibleGoals.map((g) => g.goal);
  const actions = snapshot.actions.filter((a) => active === "all" || a.goal === active);
  const inGoal = <R extends { goal: AdGoal }>(rows: R[]) => rows.filter((r) => active === "all" || r.goal === active);
  const inChannel = <R extends { channelType?: string | null }>(rows: R[]) =>
    rows.filter((r) => {
      if (channelFilter === "all") return true;
      const ch = channelOf(r.channelType);
      return channelFilter === "other" ? ch === "other" : ch === channelFilter;
    });

  const cost = series(snapshot.daily, snapshot.prevDaily, visibleKeys, (t) => t.cost);
  const outcomes = visibleGoals
    .filter((g) => g.goal !== "other")
    .map((g) => {
      const useValue = g.goal === "sales" && kind === "ecommerce";
      const pick = (t: GTotals) => (g.goal === "sales" ? (useValue ? t.convValue : t.conv) : t.clicks);
      const title = g.goal === "sales" ? (useValue ? "Günlük ciro (dönüşüm değeri)" : "Günlük dönüşüm") : "Günlük tıklama";
      const format: VizFormat = useValue ? "money" : g.goal === "sales" ? "count1" : "count";
      return { goal: g.goal, title: `${label(g.goal)} — ${title}`, format, ...series(snapshot.daily, snapshot.prevDaily, [g.goal], pick) };
    });
  const eff = (m: GMetrics) =>
    kind === "ecommerce" ? dash(m.roas, (n) => `${formatNumber(n, 2)}x`) : dash(m.cpa, (n) => unitMoney(n, cur));
  const brandCost = summary.brand.totals.cost;
  const nonBrandCost = summary.nonBrand.totals.cost;
  const compareNote = comparePeriodNote(snapshot.startDate, snapshot.endDate);
  const spendTotal = snapshot.goals.reduce((s, g) => s + g.cur.cost, 0);
  const money = (n: number) => unitMoney(n, cur);

  return (
    <>
      <p className="text-xs text-zinc-500">
        {snapshot.startDate} → {snapshot.endDate} · {compareNote}
        {brand.customerId ? ` · hesap ${formatAdsCustomerId(brand.customerId)}` : " · hesap eşleşmedi"}
        {brand.sharedWith.length > 0 ? ` · aynı hesap: ${brand.sharedWith.join(", ")}` : ""}
        {brand.targetCpa != null ? ` · hedef ${EBM_LABEL} ${formatTry(brand.targetCpa, cur)}` : ""}
        {snapshot.endClamped ? ` · son ${snapshot.lagDays} günün dönüşümü gecikmeli yazılabilir` : ""}
        {snapshot.daysOfData < 14 ? " · kısa dönem" : ""}
        {` · veri ${snapshot.coverage.campaigns} kampanya · ${snapshot.coverage.adGroups} grup · ${snapshot.coverage.keywords} kelime · ${snapshot.coverage.terms} terim · ${snapshot.coverage.ads} reklam`}
      </p>
      {snapshot.liveErrors.length > 0 ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          Eksik canlı veri: {snapshot.liveErrors.slice(0, 2).join(" · ")}
          {snapshot.liveErrors.length > 2 ? "…" : ""}
        </p>
      ) : null}
      {snapshot.liveNotes.length > 0 ? (
        <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-600">
          {snapshot.liveNotes.slice(0, 2).join(" · ")}
          {snapshot.liveNotes.length > 2 ? "…" : ""}
        </p>
      ) : null}

      {snapshot.conversionQuality && snapshot.conversionQuality.actions.length > 0 ? (
        <Card
          title="Dönüşüm işlemleri"
          note={
            snapshot.conversionQuality.pageVisits > 0
              ? `${formatConv(snapshot.conversionQuality.pageVisits)} sayfa ziyareti nitelikli dönüşümden çıkarıldı`
              : "Sayfa ziyareti yok"
          }
        >
          <ul className="space-y-1 text-sm">
            {snapshot.conversionQuality.actions.slice(0, 8).map((action) => (
              <li key={action.name} className="flex items-baseline justify-between gap-3">
                <span className={action.pageVisit ? "text-amber-800" : "text-zinc-800"}>
                  {action.name}
                  {action.pageVisit ? " · sayfa ziyareti" : ""}
                </span>
                <span className="tabular-nums text-zinc-600">{formatConv(action.count)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-zinc-500">
            Nitelikli {formatConv(snapshot.conversionQuality.qualified)}. Kampanya satırı kayıtlı toplamı gösterir; işlem kırılımı hesap düzeyindedir.
          </p>
        </Card>
      ) : null}

      {snapshot.goals.length === 0 ? (
        <EmptyState title="Bu dönemde harcama yok" description="Seçilen dönemde bu markanın Google Ads harcaması bulunmuyor." />
      ) : (
        <>
          <section className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900">
                Harcama dağılımı · {formatTry(spendTotal, cur)}
              </h3>
              <p className="text-[11px] text-zinc-500">{compareNote}</p>
            </div>
            <div className="mt-2">
              <SegmentedBar
                ariaLabel="Maliyetin hedeflere dağılımı"
                format={(v) => formatTry(v, cur)}
                activeKey={active}
                onSelect={(key) =>
                  setGoalFilter(
                    active === key ? "all" : (key as GoalFilter),
                  )
                }
                segments={snapshot.goals.map((g) => ({
                  key: g.goal,
                  label: label(g.goal),
                  value: g.cur.cost,
                  color: GOAL_COLOR[g.goal],
                }))}
              />
            </div>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {visibleGoals.map((g) => {
                const primary =
                  g.goal === "sales" && kind === "ecommerce"
                    ? {
                        label: "ROAS",
                        value: (
                          <BeforeAfter
                            prev={g.prevMetrics.roas}
                            cur={g.metrics.roas}
                            format={(n) => `${formatNumber(n, 2)}x`}
                            tone="result"
                          />
                        ),
                      }
                    : g.goal === "sales"
                      ? {
                          label: EBM_LABEL,
                          value: (
                            <BeforeAfter
                              prev={g.prevMetrics.cpa}
                              cur={g.metrics.cpa}
                              format={money}
                              tone="cost"
                            />
                          ),
                        }
                      : {
                          label: TBM_LABEL,
                          value: (
                            <BeforeAfter
                              prev={g.prevMetrics.cpc}
                              cur={g.metrics.cpc}
                              format={money}
                              tone="cost"
                            />
                          ),
                        };
                const warns = actions.filter((a) => a.goal === g.goal).length;
                const status = warns
                  ? { label: "Uyarı", className: VERDICT_CLASS.watch }
                  : { label: "İyi", className: VERDICT_CLASS.good };
                return (
                  <GoalSummaryCard
                    key={g.goal}
                    goal={g.goal}
                    label={label(g.goal)}
                    primaryLabel={primary.label}
                    primaryValue={primary.value}
                    spend={g.cur.cost}
                    currency={cur}
                    status={status}
                    warnCount={warns}
                    compareNote={compareNote}
                    onWarnClick={() => {
                      setPanelTab("hierarchy");
                      setTab("campaigns");
                    }}
                  />
                );
              })}
            </div>
          </section>

          <Card title="Marka ↔ marka dışı" note={compareNote}>
            <SegmentedBar
              ariaLabel="Maliyetin marka ve marka dışı dağılımı"
              format={(v) => formatTry(v, cur)}
              segments={[
                { key: "brand", label: "Marka", value: brandCost, color: SERIES_A },
                { key: "nonbrand", label: "Marka dışı", value: nonBrandCost, color: SERIES_B },
              ]}
            />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Stat label={`Marka — ${kind === "ecommerce" ? "ROAS" : EBM_LABEL}`} value={eff(summary.brand.metrics)} />
              <Stat label={`Marka dışı — ${kind === "ecommerce" ? "ROAS" : EBM_LABEL}`} value={eff(summary.nonBrand.metrics)} />
            </div>
          </Card>

          <Tabs
            tabs={[
              { id: "creatives" as const, label: "Kreatif analiz" },
              { id: "hierarchy" as const, label: "Kampanya → grup → reklam" },
            ]}
            active={panelTab}
            onChange={setPanelTab}
          />

          {panelTab === "creatives" ? (
            <CreativeAnalysis
              rows={inGoal(snapshot.ads).map((a) => ({
                id: a.id,
                name: a.name,
                format: "unknown" as const,
                destination: "website" as const,
                totals: googleTotalsAsCreative(a.totals),
                thumbnailUrl: null,
                parent: a.parent,
              }))}
              kind={kind}
              currency={cur}
              minSpend={250}
              platform="google"
              winners={winners}
            />
          ) : (
            <>
          <GoogleControlHierarchy
            campaigns={
              active === "all"
                ? snapshot.campaigns
                : snapshot.campaigns.filter((c) => c.goal === active)
            }
            adGroups={
              active === "all"
                ? snapshot.adGroups
                : snapshot.adGroups.filter((g) => g.goal === active)
            }
            ads={
              active === "all"
                ? snapshot.ads
                : snapshot.ads.filter((a) => a.goal === active)
            }
            kind={kind}
            currency={cur}
          />

          <div className="flex flex-wrap items-center gap-3">
            <Tabs tabs={TABS} active={tab} onChange={setTab} />
            {tab === "campaigns" || tab === "ads" || tab === "geo" ? (
              <Pills
                ariaLabel="Kanal filtresi"
                active={channelFilter}
                onChange={setChannelFilter}
                options={[
                  { id: "all" as ChannelFilter, label: "Tüm kanallar" },
                  { id: "SEARCH" as ChannelFilter, label: "Search" },
                  { id: "PERFORMANCE_MAX" as ChannelFilter, label: "PMax" },
                  { id: "other" as ChannelFilter, label: "Diğer" },
                ]}
              />
            ) : null}
          </div>

          {tab === "campaigns" && (
            <div className="space-y-4">
              {visibleGoals.map((g) => {
                const list = inChannel(snapshot.campaigns.filter((c) => c.goal === g.goal));
                if (list.length === 0) return null;
                const kpi = primaryKpi(g.goal, kind, cur, g);
                return (
                  <Card
                    key={g.goal}
                    title={`${label(g.goal)} · ${list.length} kampanya`}
                    right={<GoalTag goal={g.goal} label={formatTry(g.cur.cost, cur)} />}
                    flush
                  >
                    {list.length > 1 ? (
                      <div className="border-b border-zinc-100 px-5 py-4">
                        <p className="mb-3 text-xs text-zinc-500">{kpi.title}</p>
                        <RankedBars
                          items={list.slice(0, 8).map((r) => ({
                            key: r.id,
                            label: r.name,
                            value: kpi.pick(r.metrics),
                            sub: r.brand
                              ? "· marka"
                              : r.channelType
                                ? `· ${channelLabel(r.channelType)}`
                                : undefined,
                          }))}
                          format={kpi.format}
                          color={GOAL_COLOR[g.goal]}
                          reference={kpi.ref}
                          referenceLabel="Ortalama"
                          emptyText="Bu KPI için yeterli veri yok."
                        />
                      </div>
                    ) : null}
                    <CampaignsTable rows={list} goal={g.goal} kind={kind} currency={cur} />
                  </Card>
                );
              })}
            </div>
          )}
          {tab === "ads" && (
            <Card title="Reklamlar" flush>
              <RowsTable
                rows={inChannel(inGoal(snapshot.ads as GAdRow[]))}
                nameLabel="Reklam"
                kind={kind}
                currency={cur}
                emptyText="Reklam verisi yok."
                subLine={(r) => {
                  const ad = r as GAdRow;
                  return `${channelLabel(ad.channelType)}${ad.adType ? ` · ${ad.adType}` : ""}`;
                }}
              />
            </Card>
          )}
          {tab === "geo" && (
            <Card title="Bölgeler" flush>
              <RowsTable
                rows={inChannel(inGoal(snapshot.geos as GGeoRow[]))}
                nameLabel="Bölge"
                kind={kind}
                currency={cur}
                emptyText="Bölge verisi yok."
                subLine={(r) => channelLabel((r as GGeoRow).channelType)}
              />
            </Card>
          )}
          {tab === "auction" && (
            <Card title="Açık artırma (Search)" flush>
              <AuctionTable
                rows={snapshot.auctions}
                emptyText={
                  snapshot.liveNotes.some((n) => /açık artırma/i.test(n))
                    ? "Açık artırma metrikleri bu API erişiminde kapalı. Kampanya sekmesindeki kayıp gösterim payı (bütçe / sıralama) kullanılır."
                    : "Bu dönemde açık artırma satırı yok (yalnızca Search)."
                }
              />
            </Card>
          )}
          {tab === "terms" && (
            <Card
              title={`Arama terimleri · ${snapshot.coverage.terms}`}
              note="PAUSED kampanyalar dönem harcamasıyla dahil"
              flush
            >
              <RowsTable
                rows={inGoal(snapshot.terms)}
                nameLabel="Arama terimi"
                kind={kind}
                currency={cur}
                emptyText="Arama terimi yok."
              />
            </Card>
          )}
          {tab === "keywords" && (
            <Card
              title={`Anahtar kelimeler · ${snapshot.coverage.keywords}`}
              note="Kalite puanı (1–10) · PAUSED kampanyalar dönem harcamasıyla dahil"
              flush
            >
              <RowsTable
                rows={inGoal(snapshot.keywords)}
                nameLabel="Anahtar kelime"
                kind={kind}
                currency={cur}
                emptyText="Anahtar kelime yok."
                subLine={(r) => {
                  const k = r as GKeywordRow;
                  const qs =
                    k.qualityScore != null
                      ? `Kalite ${k.qualityScore}/10`
                      : "Kalite —";
                  return `${qs}${k.matchType ? ` · ${k.matchType}` : ""}`;
                }}
              />
            </Card>
          )}
            </>
          )}

          {snapshot.generalFindings.length > 0 ? (
            <Card title="Genel teşhisler">
              <Findings items={snapshot.generalFindings} fluid />
            </Card>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-2">
            <CompareTrendChart
              title={active === "all" ? "Günlük maliyet (tüm hedefler)" : `${label(active)} — günlük maliyet`}
              data={cost.points}
              format="money"
              currency={cur}
              total={cost.total}
              delta={deltaPct(cost.total, cost.prevTotal)}
              variant="light"
            />
            {outcomes.map((o) => (
              <CompareBarChart
                key={o.goal}
                title={o.title}
                data={o.points}
                format={o.format}
                currency={cur}
                total={o.total}
                delta={deltaPct(o.total, o.prevTotal)}
                variant="light"
                color={GOAL_COLOR[o.goal]}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
