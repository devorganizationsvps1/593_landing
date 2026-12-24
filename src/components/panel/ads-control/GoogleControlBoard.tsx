"use client";

import { Suspense, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Gavel,
  Info,
  KeyRound,
  Layers,
  ListChecks,
  MapPin,
  Search,
  Store,
  TriangleAlert,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { GoogleAdsMark } from "@/components/panel/ds/BrandMarks";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { deltaPct, shortDay } from "@/components/panel/ds/chart-theme";
import {
  CompareBarChart,
  CompareTrendChart,
  type ComparePoint,
  type VizFormat,
} from "@/components/panel/ds/viz";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { toolChip, toolPrimary } from "@/components/panel/ds/buttons";
import SyncButton from "@/components/panel/SyncButton";
import {
  ADS_LINE,
  ADS_THEME,
  Card,
  dash,
  Delta,
  FindingsRow,
  GOAL_COLOR,
  GoalTag,
  pct,
  Pills,
  SegmentedBar,
  SERIES_A,
  SERIES_B,
  SEVERITY_RANK,
  ShareMeter,
  Stat,
  Td,
  Th,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import {
  AdsHeader,
  BrandSelect,
  CountTabs,
  DecisionFilter,
  KpiPanel,
  SeverityLabel,
  comparePeriodNote,
  type KpiItem,
} from "@/components/panel/ads-control/ControlUi";
import {
  GoogleControlHierarchy,
  type CampaignColumn,
} from "@/components/panel/ads-control/GoogleControlHierarchy";
import { countCreatives, GoogleCreativesView } from "@/components/panel/ads-control/GoogleCreatives";
import { WinnersMemory } from "@/components/panel/ads-control/WinnersMemory";
import { goalLabel, type AdGoal, type TenantKind } from "@/lib/panel/ads-control/core";
import { formatAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import {
  type GAuctionRow,
  type GDay,
  type GGeoRow,
  type GGoalSummary,
  type GKeywordRow,
  type GoogleControlSnapshot,
  type GRow,
} from "@/lib/panel/ads-control/google-load";
import type { Finding } from "@/lib/panel/ads-control/rules";
import type { WinnerItem } from "@/lib/panel/ads-control/winners-memory";
import {
  channelLabel,
  EBM_LABEL,
  G_DECISION_LABEL,
  TBM_LABEL,
  type GDecision,
  type GMetrics,
  type GTotals,
} from "@/lib/panel/ads-control/google-rules";
import type { GoogleAnalyzeSnapshot } from "@/lib/panel/ads-publish/google-analyze";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

/** Kararlar aciliyet sırasıyla. */
const DECISION_ORDER: GDecision[] = ["close", "fix", "scale", "keep", "wait"];

type TabId = "campaigns" | "ads" | "terms" | "keywords" | "geo" | "auction" | "winners";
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

function goalKpis(g: GGoalSummary, kind: TenantKind, cur: string): KpiItem[] {
  const { cur: t, prev: p, metrics: m, prevMetrics: pm } = g;
  const money = (n: number) => formatTry(n, cur);
  const cost: KpiItem = {
    label: "Maliyet",
    value: money(t.cost),
    delta: <Delta cur={t.cost} prev={p.cost} tone="spend" />,
  };
  const cpc: KpiItem = { label: TBM_LABEL, value: dash(m.cpc, (n) => unitMoney(n, cur)), delta: <Delta cur={m.cpc} prev={pm.cpc} inverse /> };
  const ctr: KpiItem = { label: "CTR", value: pct(m.ctr), delta: <Delta cur={m.ctr} prev={pm.ctr} /> };
  if (g.goal === "traffic") {
    return [cost, cpc, { label: "Tıklama", value: formatNumber(t.clicks), delta: <Delta cur={t.clicks} prev={p.clicks} /> }, ctr, { label: "Gösterim", value: formatNumber(t.impr), delta: <Delta cur={t.impr} prev={p.impr} /> }];
  }
  if (g.goal === "other") {
    return [cost, { label: "Gösterim", value: formatNumber(t.impr), delta: <Delta cur={t.impr} prev={p.impr} /> }, ctr, cpc];
  }
  const cpa: KpiItem = { label: EBM_LABEL, value: dash(m.cpa, (n) => unitMoney(n, cur)), delta: <Delta cur={m.cpa} prev={pm.cpa} inverse /> };
  const conv: KpiItem = { label: "Dönüşüm", value: formatConv(t.conv), delta: <Delta cur={t.conv} prev={p.conv} /> };
  const cvr: KpiItem = { label: "CVR", value: pct(m.cvr), delta: <Delta cur={m.cvr} prev={pm.cvr} /> };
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

function campaignColumns(goal: AdGoal, kind: TenantKind, cur: string): CampaignColumn[] {
  const money = (n: number) => unitMoney(n, cur);
  const cpc: CampaignColumn = { head: TBM_LABEL, cell: (r) => <>{dash(r.metrics.cpc, money)}<Delta cur={r.metrics.cpc} prev={r.prevMetrics?.cpc ?? null} inverse /></> };
  const ctr: CampaignColumn = { head: "CTR", cell: (r) => <>{pct(r.metrics.ctr)}<Delta cur={r.metrics.ctr} prev={r.prevMetrics?.ctr ?? null} /></> };
  const impr: CampaignColumn = { head: "Gösterim", cell: (r) => formatNumber(r.totals.impr) };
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

const hasWarning = (r: { findings: Finding[] }) =>
  r.findings.some((f) => f.severity === "critical" || f.severity === "warning");

const warnLabel = (n: number) => (n > 0 ? `${n} kampanyada uyarı` : null);

/** Teşhisin dayandığı satırların sekmesi; karşılığı olmayan teşhiste düğme çıkmaz. */
function findingTab(code: string): TabId | null {
  if (code.startsWith("g-kw-")) return "keywords";
  if (code === "g-irrelevant-share") return "terms";
  if (code.startsWith("g-auction-")) return "auction";
  return null;
}

/** Hesap geneli teşhisler: önem sırasıyla, ilgili sekmeye geçiş düğmesiyle. */
function AccountFindings({ items, onOpen }: { items: Finding[]; onOpen: (tab: TabId) => void }) {
  const sorted = [...items].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  return (
    <ul className="divide-y divide-zinc-100">
      {sorted.map((f) => {
        const target = findingTab(f.code);
        const [Icon, tone] =
          f.severity === "critical"
            ? [TriangleAlert, "bg-red-50 text-red-600"]
            : f.severity === "warning"
              ? [TriangleAlert, "bg-orange-50 text-orange-600"]
              : f.severity === "positive"
                ? [CircleCheck, "bg-emerald-50 text-emerald-600"]
                : [Info, "bg-[var(--ads-soft)] text-[var(--ads-accent)]"];
        return (
          <li key={f.code} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 last:pb-0 sm:flex-nowrap">
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tone}`} aria-hidden>
              <Icon className="size-5" strokeWidth={2} />
            </span>
            <div className="flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-zinc-900">
                {f.title}
                <SeverityLabel severity={f.severity} />
              </p>
              <p className="mt-0.5 text-[13px] text-zinc-600">{f.action}</p>
            </div>
            {target ? (
              <button
                type="button"
                onClick={() => onOpen(target)}
                aria-label={`İncele: ${f.title}`}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-zinc-100 px-3 text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-200/70"
              >
                İncele
                <ChevronRight className="size-4" aria-hidden />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Uzun listeler ilk bu kadar satırla açılır. */
const PAGE_ROWS = 25;

function ShowMore({ shown, total, onClick }: { shown: number; total: number; onClick: () => void }) {
  if (shown >= total) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 border-t border-zinc-100 px-5 py-3">
      <span className="text-xs tabular-nums text-zinc-500">{shown} / {total} satır</span>
      <button type="button" onClick={onClick} className={toolChip()}>
        Tümünü göster
      </button>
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
  extra = [],
}: {
  rows: GRow[];
  nameLabel: string;
  kind: TenantKind;
  currency: string;
  emptyText: string;
  subLine?: (r: GRow) => ReactNode;
  extra?: Array<{ head: string; cell: (r: GRow) => ReactNode }>;
}) {
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">{emptyText}</p>;
  const total = rows.reduce((s, r) => s + r.totals.cost, 0);
  const shown = showAll ? rows : rows.slice(0, PAGE_ROWS);
  return (
    <>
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
              {extra.map((c) => (
                <Th key={c.head} right>{c.head}</Th>
              ))}
            </tr>
          </thead>
          {shown.map((r) => {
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
                    <ShareMeter share={total > 0 ? (r.totals.cost / total) * 100 : 0} color={GOAL_COLOR[r.goal]} />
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
                  {extra.map((c) => (
                    <Td key={c.head} right>{c.cell(r)}</Td>
                  ))}
                </tr>
                <FindingsRow colSpan={8 + extra.length} items={r.findings} />
              </tbody>
            );
          })}
        </table>
      </div>
      <ShowMore shown={shown.length} total={rows.length} onClick={() => setShowAll(true)} />
    </>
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

/** Karar kıyasının tabanı: hedef grubunun marka dışı ortalaması. */
function benchmarkNote(g: GGoalSummary, kind: TenantKind, cur: string): string | null {
  const m = g.nonBrandMetrics;
  const [label, value] =
    g.goal !== "sales"
      ? [TBM_LABEL, m.cpc == null ? null : unitMoney(m.cpc, cur)]
      : kind === "ecommerce"
        ? ["ROAS", m.roas == null ? null : `${formatNumber(m.roas, 2)}x`]
        : [EBM_LABEL, m.cpa == null ? null : unitMoney(m.cpa, cur)];
  return value == null ? null : `Marka dışı ortalama ${label} ${value}`;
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
        {overview.conversionColumn}. Lead hesapta sayfa ziyareti dönüşüme dahil değildir, ayrıca yazılır.
      </p>
      {[...byCurrency.entries()].map(([currency, list]) => {
        const sorted = [...list].sort((a, b) => b.cost - a.cost);
        const spenders = list.filter((b) => b.cost > 0).length;
        const total = list.reduce((s, b) => s + b.cost, 0);
        const conv = list.reduce((s, b) => s + b.conversions, 0);
        return (
          <Card
            key={currency}
            title={`Markalar · ${currency}`}
            icon={Store}
            note={`${spenders} marka harcadı · toplam ${formatTry(total, currency)} · ${formatConv(conv)} dönüşüm`}
            flush
          >
            <div className="divide-y divide-zinc-100">
              {sorted.map((brand) => (
                <details key={brand.id} className="group">
                  <summary className="grid cursor-pointer list-none gap-3 px-4 py-4 hover:bg-zinc-50 sm:grid-cols-[minmax(0,1fr)_9rem_8rem_1.25rem] sm:items-center sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-zinc-900">{brand.name}</span>
                      <span className="block text-xs text-zinc-500">
                        Hesap {brand.adsCustomerId ? formatAdsCustomerId(brand.adsCustomerId) : "eşleşmedi"}
                        {brand.sharedWith.length > 0 ? ` · aynı hesap: ${brand.sharedWith.join(", ")}` : ""}
                        {` · ${brand.campaigns.length} kampanya`}
                      </span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-zinc-900 sm:text-right">
                      {formatTry(brand.cost, brand.currency)}
                      <span className="flex sm:justify-end">
                        <ShareMeter share={total > 0 ? (brand.cost / total) * 100 : 0} color={SERIES_B} />
                      </span>
                    </span>
                    <span className="text-sm tabular-nums text-zinc-900 sm:text-right">
                      <span className="font-semibold">{formatConv(brand.conversions)}</span> dönüşüm
                      {brand.pageVisits > 0 ? (
                        <span className="block text-[11px] text-zinc-500">{formatConv(brand.pageVisits)} sayfa ziyareti hariç</span>
                      ) : null}
                    </span>
                    <ChevronDown aria-hidden className="hidden size-5 text-zinc-400 transition-transform group-open:rotate-180 motion-reduce:transition-none sm:block" />
                  </summary>
                  <div className="border-t border-zinc-100 bg-zinc-50/70">
                    <p className="px-5 pt-3 text-[11px] text-zinc-500">
                      {brand.timezone} · {brand.currency} · {brand.conversionColumn}
                    </p>
                    {brand.pageVisits > 0 ? (
                      <p className="px-5 pt-3 text-[11px] text-amber-800">
                        Üst sayıya sayfa ziyareti dahil değildir. Kampanya satırı kayıtlı toplamdır; {formatConv(brand.pageVisits)} sayfa ziyareti satırlara dağılmış olabilir.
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
                        <button type="button" onClick={() => onPickBrand(brand.slug)} className={toolPrimary}>
                          Marka analizini aç
                        </button>
                      </div>
                    ) : null}
                  </div>
                </details>
              ))}
            </div>
          </Card>
        );
      })}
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
    <div className="space-y-6" style={ADS_THEME.google}>
      <header className="space-y-4">
        <AdsHeader
          mark={<GoogleAdsMark className="size-12 shrink-0" />}
          title="Google Ads"
          right={
          <Pills
            ariaLabel="Görünüm"
            active={view}
            onChange={(v) => go({ view: v })}
            options={[
              { id: "brand" as GoogleView, label: "Marka analizi" },
              { id: "all" as GoogleView, label: "Tüm markalar" },
            ]}
          />
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {view === "brand" && snapshot && brand ? (
              <BrandSelect
                value={brand.slug}
                options={snapshot.brands}
                onChange={(slug) => go({ brand: slug })}
              />
            ) : null}
            {/* Bu ekran her zaman önceki dönemle kıyaslar; kıyas seçici burada etkisizdir. */}
            <Suspense fallback={null}>
              <PeriodFilterBar label={rangeLabel} showCompare={false} boxed />
            </Suspense>
          </div>
          {view === "brand" && brand ? (
            <SyncButton provider="google" tenantSlug={brand.slug} compact label="Veriyi çek" />
          ) : null}
        </div>
      </header>

      {view === "all" ? (
        overview ? (
          <Overview overview={overview} onPickBrand={(slug) => go({ view: "brand", brand: slug })} />
        ) : null
      ) : !snapshot || !brand || !summary ? (
        <EmptyState title="Google Ads verisi yok" description="Bağlı Google Ads hesabı olan marka bulunamadı." />
      ) : (
        // Marka değişince filtreler sıfırlanır; sekme korunur.
        <BrandView key={brand.slug} snapshot={snapshot} tab={tab} setTab={setTab} winners={winners} />
      )}
    </div>
  );
}

/** Hesap bağlamı: kıyas dönemi, hesap ve veri uyarıları. */
function AccountContext({ snapshot }: { snapshot: GoogleControlSnapshot }) {
  const brand = snapshot.brand;
  if (!brand) return null;
  const c = snapshot.coverage;
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-600">
        {snapshot.startDate} → {snapshot.endDate} · {comparePeriodNote(snapshot.startDate, snapshot.endDate)}
        {brand.customerId ? ` · hesap ${formatAdsCustomerId(brand.customerId)}` : " · hesap eşleşmedi"}
        {brand.sharedWith.length > 0 ? ` · aynı hesap: ${brand.sharedWith.join(", ")}` : ""}
        {brand.targetCpa != null ? ` · hedef ${EBM_LABEL} ${formatTry(brand.targetCpa, brand.currency)}` : ""}
        {snapshot.daysOfData < 14 ? " · kısa dönem" : ""}
        {` · ${c.adGroups} grup, ${c.keywords} kelime, ${c.terms} terim okundu`}
      </p>
      {snapshot.liveErrors.length > 0 ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          Eksik canlı veri: {snapshot.liveErrors.slice(0, 2).join(" · ")}
          {snapshot.liveErrors.length > 2 ? ` · +${snapshot.liveErrors.length - 2}` : ""}
        </p>
      ) : null}
      {snapshot.endClamped || snapshot.liveNotes.length > 0 ? (
        <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-600">
          {[
            snapshot.endClamped ? `Son ${snapshot.lagDays} günün dönüşümü gecikmeli yazılabilir` : null,
            ...snapshot.liveNotes.slice(0, 2),
          ]
            .filter(Boolean)
            .join(" · ")}
          {snapshot.liveNotes.length > 2 ? ` · +${snapshot.liveNotes.length - 2}` : ""}
        </p>
      ) : null}
    </div>
  );
}

function BrandView({
  snapshot,
  tab,
  setTab,
  winners,
}: {
  snapshot: GoogleControlSnapshot;
  tab: TabId;
  setTab: (t: TabId) => void;
  winners: WinnerItem[];
}) {
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [decisionFilter, setDecisionFilter] = useState<GDecision | "all">("all");
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);

  const kind: TenantKind = snapshot.brand?.kind ?? "ecommerce";
  const present = snapshot.goals.map((g) => g.goal);
  const active: GoalFilter = goalFilter !== "all" && !present.includes(goalFilter) ? "all" : goalFilter;
  const brand = snapshot.brand;
  const summary = snapshot.summary;
  if (!brand || !summary) return null;
  const cur = brand.currency;
  const label = (g: AdGoal) => gLabel(g, kind);
  const visibleGoals = snapshot.goals.filter((g) => active === "all" || g.goal === active);
  const visibleKeys = visibleGoals.map((g) => g.goal);
  const inGoal = <R extends { goal: AdGoal }>(rows: R[]) => rows.filter((r) => active === "all" || r.goal === active);
  const inWarnings = <R extends { findings: Finding[] }>(rows: R[]) => (onlyWarnings ? rows.filter(hasWarning) : rows);

  const channels = [...new Set(snapshot.campaigns.map((c) => channelOf(c.channelType)))];
  const channel: ChannelFilter = channels.includes(channelFilter) ? channelFilter : "all";
  const inChannel = <R extends { channelType: string | null }>(rows: R[]) =>
    rows.filter((r) => channel === "all" || channelOf(r.channelType) === channel);

  // Karar sayıları karar filtresinden önce hesaplanır: seçim diğer düğmeleri silmesin.
  const scopedCampaigns = inWarnings(inChannel(inGoal(snapshot.campaigns)));
  const decisions = DECISION_ORDER.map((d) => {
    const rows = scopedCampaigns.filter((c) => c.decision === d);
    return { id: d, count: rows.length, cost: rows.reduce((s, r) => s + r.totals.cost, 0) };
  }).filter((d) => d.count > 0);
  const decision = decisions.some((d) => d.id === decisionFilter) ? decisionFilter : "all";
  const campaigns = scopedCampaigns.filter((c) => decision === "all" || c.decision === decision);

  const cost = series(snapshot.daily, snapshot.prevDaily, visibleKeys, (t) => t.cost);
  const outcomes = visibleGoals
    .filter((g) => g.goal !== "other")
    .map((g) => {
      const useValue = g.goal === "sales" && kind === "ecommerce";
      const pick = (t: GTotals) => (g.goal === "sales" ? (useValue ? t.convValue : t.conv) : t.clicks);
      const title = g.goal === "sales" ? (useValue ? "Günlük ciro (dönüşüm değeri)" : "Günlük dönüşüm") : "Günlük tıklama";
      const format: VizFormat = useValue ? "money" : g.goal === "sales" ? "count1" : "count";
      return { goal: g.goal, title: `${label(g.goal)}: ${title}`, format, ...series(snapshot.daily, snapshot.prevDaily, [g.goal], pick) };
    });
  const eff = (m: GMetrics) =>
    kind === "ecommerce" ? dash(m.roas, (n) => `${formatNumber(n, 2)}x`) : dash(m.cpa, (n) => unitMoney(n, cur));
  const effLabel = kind === "ecommerce" ? "ROAS" : EBM_LABEL;
  const quality = snapshot.conversionQuality;

  const tabs: Array<{ id: TabId; label: string; count: number }> = [
    { id: "campaigns", label: "Kampanyalar", count: inGoal(snapshot.campaigns).length },
    { id: "ads", label: "Reklam içerikleri", count: countCreatives(snapshot.creatives, active) },
    { id: "terms", label: "Arama terimleri", count: inGoal(snapshot.terms).length },
    { id: "keywords", label: "Anahtar kelimeler", count: inGoal(snapshot.keywords).length },
    { id: "geo", label: "Bölgeler", count: inGoal(snapshot.geos).length },
    { id: "auction", label: "Açık artırma", count: snapshot.auctions.length },
    { id: "winners", label: "Kazananlar", count: winners.length },
  ];
  const emptyRows = (text: string) => (onlyWarnings ? "Bu filtrede uyarılı satır yok." : text);

  return (
    <>
      <AccountContext snapshot={snapshot} />

      {snapshot.goals.length === 0 ? (
        <EmptyState title="Bu dönemde harcama yok" description="Seçilen dönemde bu markanın Google Ads harcaması bulunmuyor." />
      ) : (
        <>
          <section aria-label="Dönem özeti" className="space-y-6">
            {snapshot.goals.length > 1 ? (
              <Card
                title={`Toplam harcama ${formatTry(snapshot.goals.reduce((s, g) => s + g.cur.cost, 0), cur)}`}
                icon={Layers}
                right={
                  <Pills
                    ariaLabel="Hedef filtresi"
                    active={active}
                    onChange={setGoalFilter}
                    options={[
                      { id: "all" as GoalFilter, label: "Tüm hedefler" },
                      ...snapshot.goals.map((g) => ({ id: g.goal as GoalFilter, label: label(g.goal), color: GOAL_COLOR[g.goal] })),
                    ]}
                  />
                }
              >
                <SegmentedBar
                  ariaLabel="Maliyetin hedeflere dağılımı"
                  format={(v) => formatTry(v, cur)}
                  activeKey={active}
                  showLegend
                  segments={snapshot.goals.map((g) => ({
                    key: g.goal,
                    label: label(g.goal),
                    value: g.cur.cost,
                    color: GOAL_COLOR[g.goal],
                  }))}
                />
              </Card>
            ) : null}
            <div className="space-y-6">
              {visibleGoals.map((g) => (
                <KpiPanel
                  key={g.goal}
                  label={label(g.goal)}
                  sub={`${g.campaigns} kampanya · harcamanın %${formatNumber(g.spendShare, 0)}`}
                  color={GOAL_COLOR[g.goal]}
                  items={goalKpis(g, kind, cur)}
                  warnLabel={warnLabel(snapshot.campaigns.filter((c) => c.goal === g.goal && hasWarning(c)).length)}
                  emptyLabel="Kampanya uyarısı yok"
                  onWarnClick={() => {
                    setTab("campaigns");
                    setGoalFilter(g.goal);
                    setChannelFilter("all");
                    setDecisionFilter("all");
                    setOnlyWarnings(true);
                  }}
                />
              ))}
            </div>
          </section>

          {snapshot.generalFindings.length > 0 ? (
            <Card title="Hesap teşhisleri" note="Hesap geneli bulgular ve öneriler" icon={Activity}>
              <AccountFindings
                items={snapshot.generalFindings}
                onOpen={(t) => {
                  setTab(t);
                  setGoalFilter("all");
                  setOnlyWarnings(false);
                  tabsRef.current?.scrollIntoView({ block: "start" });
                }}
              />
            </Card>
          ) : null}

          <div ref={tabsRef} className="scroll-mt-20">
            <CountTabs idPrefix="google" tabs={tabs} active={tab} onChange={setTab} />
          </div>

          <div role="tabpanel" id="google-panel" aria-labelledby={`google-tab-${tab}`} className="space-y-4">
            {tab !== "winners" && tab !== "auction" ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  aria-pressed={onlyWarnings}
                  onClick={() => setOnlyWarnings((v) => !v)}
                  className={toolChip(onlyWarnings, "amber")}
                >
                  Yalnızca uyarılı
                </button>
                {channels.length > 1 && (tab === "campaigns" || tab === "geo") ? (
                  <Pills
                    ariaLabel="Kanal filtresi"
                    active={channel}
                    onChange={setChannelFilter}
                    options={(
                      [
                        { id: "all", label: "Tüm kanallar" },
                        { id: "SEARCH", label: "Search" },
                        { id: "PERFORMANCE_MAX", label: "PMax" },
                        { id: "other", label: "Diğer" },
                      ] as Array<{ id: ChannelFilter; label: string }>
                    ).filter((o) => o.id === "all" || channels.includes(o.id))}
                  />
                ) : null}
              </div>
            ) : null}

            {tab === "campaigns" ? (
              <>
                <DecisionFilter
                  items={decisions}
                  labels={G_DECISION_LABEL}
                  active={decision}
                  onChange={setDecisionFilter}
                  format={(n) => formatTry(n, cur)}
                />
                {campaigns.length === 0 ? (
                  <p className="rounded-2xl border border-zinc-200 bg-white px-5 py-4 text-sm text-zinc-500">
                    {emptyRows("Bu filtrede kampanya yok.")}
                  </p>
                ) : null}
                {visibleGoals.map((g) => {
                  const list = campaigns.filter((c) => c.goal === g.goal);
                  if (list.length === 0) return null;
                  return (
                    <Card
                      key={g.goal}
                      icon={ChartNoAxesColumn}
                      title={`${label(g.goal)} · ${list.length} kampanya`}
                      note={benchmarkNote(g, kind, cur)}
                      flush
                    >
                      <GoogleControlHierarchy
                        campaigns={list}
                        adGroups={snapshot.adGroups}
                        ads={snapshot.ads}
                        assetGroups={snapshot.creatives.assetGroups}
                        goal={g.goal}
                        kind={kind}
                        currency={cur}
                        columns={campaignColumns(g.goal, kind, cur)}
                        spendTotal={g.cur.cost}
                      />
                    </Card>
                  );
                })}
              </>
            ) : null}
            {tab === "ads" ? (
              <GoogleCreativesView
                creatives={snapshot.creatives}
                goal={active}
                onlyWarnings={onlyWarnings}
                kind={kind}
                currency={cur}
              />
            ) : null}
            {tab === "geo" ? (
              <Card title="Bölgeler" icon={MapPin} flush>
                <RowsTable
                  key="geo"
                  rows={inWarnings(inChannel(inGoal(snapshot.geos)))}
                  nameLabel="Bölge"
                  kind={kind}
                  currency={cur}
                  emptyText={emptyRows("Bölge verisi yok.")}
                  subLine={(r) => channelLabel((r as GGeoRow).channelType)}
                />
              </Card>
            ) : null}
            {tab === "auction" ? (
              <Card title="Açık artırma (Search)" icon={Gavel} flush>
                <AuctionTable
                  rows={snapshot.auctions}
                  emptyText={
                    snapshot.liveNotes.some((n) => /açık artırma/i.test(n))
                      ? "Açık artırma metrikleri bu API erişiminde kapalı. Kampanya satırını açınca görünen gösterim payı kaybını (bütçe / sıralama) kullanın."
                      : "Bu dönemde açık artırma satırı yok (yalnızca Search)."
                  }
                />
              </Card>
            ) : null}
            {tab === "terms" ? (
              <Card title="Arama terimleri" icon={Search} note="Duraklatılmış kampanyalar dönem harcamasıyla dahil" flush>
                <RowsTable
                  key="terms"
                  rows={inWarnings(inGoal(snapshot.terms))}
                  nameLabel="Arama terimi"
                  kind={kind}
                  currency={cur}
                  emptyText={emptyRows("Arama terimi yok.")}
                />
              </Card>
            ) : null}
            {tab === "keywords" ? (
              <Card title="Anahtar kelimeler" icon={KeyRound} note="Kalite puanı 1–10 · duraklatılmış kampanyalar dönem harcamasıyla dahil" flush>
                <RowsTable
                  key="keywords"
                  rows={inWarnings(inGoal(snapshot.keywords))}
                  nameLabel="Anahtar kelime"
                  kind={kind}
                  currency={cur}
                  emptyText={emptyRows("Anahtar kelime yok.")}
                  extra={[
                    {
                      head: "Kalite",
                      cell: (r) => {
                        const q = (r as GKeywordRow).qualityScore;
                        return q == null ? "–" : `${q}/10`;
                      },
                    },
                  ]}
                />
              </Card>
            ) : null}
            {tab === "winners" ? <WinnersMemory items={winners} currency={cur} platform="google" /> : null}
          </div>

          <div className="grid gap-4 xl:grid-cols-2 xl:[&>*:last-child:nth-child(odd)]:col-span-2">
            <CompareTrendChart
              color={ADS_LINE.google}
              title={active === "all" ? "Günlük maliyet (tüm hedefler)" : `${label(active)}: günlük maliyet`}
              data={cost.points}
              format="money"
              currency={cur}
              total={cost.total}
              delta={deltaPct(cost.total, cost.prevTotal)}
              neutral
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

          <div className="grid items-start gap-4 xl:grid-cols-2">
            <Card title="Marka ve marka dışı arama" icon={Layers}>
              <SegmentedBar
                ariaLabel="Maliyetin marka ve marka dışı dağılımı"
                format={(v) => formatTry(v, cur)}
                showLegend
                segments={[
                  { key: "brand", label: "Marka", value: summary.brand.totals.cost, color: SERIES_A },
                  { key: "nonbrand", label: "Marka dışı", value: summary.nonBrand.totals.cost, color: SERIES_B },
                ]}
              />
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Stat label={`Marka ${effLabel}`} value={eff(summary.brand.metrics)} />
                <Stat label={`Marka dışı ${effLabel}`} value={eff(summary.nonBrand.metrics)} />
              </div>
            </Card>
            {quality && quality.actions.length > 0 ? (
              <Card
                title="Dönüşüm işlemleri"
                icon={ListChecks}
                note={
                  quality.pageVisits > 0
                    ? `${formatConv(quality.qualified)} dönüşüm · ${formatConv(quality.pageVisits)} sayfa ziyareti dahil edilmedi`
                    : `${formatConv(quality.qualified)} dönüşüm · sayfa ziyareti yok`
                }
              >
                <ul className="divide-y divide-zinc-100 text-sm">
                  {quality.actions.slice(0, 8).map((action) => (
                    <li key={action.name} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className={action.pageVisit ? "text-amber-800" : "text-zinc-800"}>
                        {action.name}
                        {action.pageVisit ? " · sayfa ziyareti" : ""}
                      </span>
                      <span className="tabular-nums text-zinc-600">{formatConv(action.count)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-zinc-500">
                  Kampanya satırı kayıtlı toplamı gösterir; işlem kırılımı hesap düzeyindedir.
                </p>
              </Card>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}
