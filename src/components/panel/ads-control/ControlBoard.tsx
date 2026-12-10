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
  DESTINATION_LABEL,
  destinationTypeLabel,
  goalKpiNote,
  goalLabel,
  objectiveLabel,
  optimizationLabel,
  THRESHOLDS,
  VERDICT_LABEL,
  type AdGoal,
  type Assessment,
  type Metrics,
  type TenantKind,
  type Totals,
  type Verdict,
} from "@/lib/panel/ads-control/core";
import {
  DECISION_LABEL,
  RULE_THRESHOLDS,
  type CampaignDecision,
} from "@/lib/panel/ads-control/rules";
import type {
  AdsetBreakdownKind,
  BreakdownKind,
  ControlAdsetBreakdown,
  ControlBreakdownRow,
  ControlDay,
  ControlGoalSummary,
  ControlRow,
  ControlSnapshot,
  DayTotals,
} from "@/lib/panel/ads-control/load";
import { ShareCompareChart, type SharePoint } from "@/components/panel/ads-control/ControlCharts";
import {
  Card,
  CreativeCell,
  dash,
  Delta,
  FindingsRow,
  Funnel,
  GOAL_COLOR,
  GoalTag,
  NEUTRAL,
  pct,
  Pills,
  RankedBars,
  SegmentedBar,
  SERIES_A,
  SERIES_B,
  SEVERITY_DOT,
  ShareMeter,
  Stat,
  Tabs,
  Td,
  Th,
  ThinSegments,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

const VERDICT_CLASS: Record<Verdict, string> = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  watch: "bg-amber-50 text-amber-700 ring-amber-200",
  bad: "bg-red-50 text-red-700 ring-red-200",
  insufficient: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

const DECISION_CLASS: Record<CampaignDecision, string> = {
  scale: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  keep: "bg-sky-50 text-sky-700 ring-sky-200",
  fix: "bg-amber-50 text-amber-700 ring-amber-200",
  close: "bg-red-50 text-red-700 ring-red-200",
  wait: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

const BREAKDOWN_TITLE: Record<BreakdownKind, string> = {
  age: "Yaş",
  gender: "Cinsiyet",
  region: "Bölge (ilk 20)",
  hour: "Saat (hesap saat dilimi)",
  placement: "Yerleşim",
  device: "Cihaz",
};
const ADSET_KINDS: AdsetBreakdownKind[] = ["age", "gender", "placement", "device"];
const GENDER_COLOR: Record<string, string> = { female: SERIES_A, male: SERIES_B };

type GoalFilter = "all" | AdGoal;
type Row = ControlRow & {
  decision?: CampaignDecision;
  decisionReason?: string;
  thumbnailUrl?: string | null;
};

function Badge({ a }: { a: Assessment }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${VERDICT_CLASS[a.verdict]}`}>
      {VERDICT_LABEL[a.verdict]}
    </span>
  );
}

/** Kampanya hedefi · set optimizasyonu · yönlendirme. */
function structureText(r: ControlRow): string {
  const parts = [
    objectiveLabel(r.structure.objective),
    optimizationLabel(r.structure.optimizationGoal),
    r.structure.destinationType
      ? destinationTypeLabel(r.structure.destinationType)
      : r.destination !== "unknown"
        ? DESTINATION_LABEL[r.destination]
        : "–",
  ].filter((p) => p !== "–");
  const tail = `${r.structure.inferred ? " (tahmin)" : ""}${r.structure.mixed ? " · karma yapı" : ""}`;
  return parts.length ? `${parts.join(" → ")}${tail}` : `Yapı bilinmiyor${tail}`;
}

/** Trafikte ziyaret maliyeti: LPV varsa LPV, yoksa bağlantı tıklaması. */
const visitCost = (m: Metrics) => m.cpLpv ?? m.linkCpc;

type Kpi = { label: string; value: string; delta?: ReactNode; hint?: string };

/** Hedef grubunun KPI kutuları — her hedef kendi metrikleriyle. */
function goalKpis(g: ControlGoalSummary, kind: TenantKind, cur: string): Kpi[] {
  const { cur: t, prev: p, metrics: m, prevMetrics: pm } = g;
  const money = (n: number) => formatTry(n, cur);
  const unit = (n: number) => unitMoney(n, cur);
  const spend: Kpi = { label: "Harcama", value: money(t.spend), delta: <Delta cur={t.spend} prev={p.spend} /> };
  if (g.goal === "sales") {
    const cpa: Kpi = { label: "CPA", value: dash(m.cpa, unit), delta: <Delta cur={m.cpa} prev={pm.cpa} inverse /> };
    const conv: Kpi = { label: "Dönüşüm", value: formatConv(t.conversions), delta: <Delta cur={t.conversions} prev={p.conversions} /> };
    const cvr: Kpi = { label: "Dönüşüm oranı", value: pct(m.cvr), delta: <Delta cur={m.cvr} prev={pm.cvr} />, hint: "dönüşüm / bağlantı tıklaması" };
    return kind === "ecommerce"
      ? [
          spend,
          { label: "ROAS", value: dash(m.roas, (n) => `${formatNumber(n, 2)}x`), delta: <Delta cur={m.roas} prev={pm.roas} /> },
          { label: "Ciro", value: money(t.convValue), delta: <Delta cur={t.convValue} prev={p.convValue} /> },
          conv,
          cpa,
          cvr,
        ]
      : [spend, cpa, conv, cvr, { label: "Bağlantı CTR", value: pct(m.ctrEff), delta: <Delta cur={m.ctrEff} prev={pm.ctrEff} /> }];
  }
  if (g.goal === "traffic") {
    return [
      spend,
      { label: "Ziyaret maliyeti", value: dash(visitCost(m), unit), delta: <Delta cur={visitCost(m)} prev={visitCost(pm)} inverse />, hint: m.cpLpv != null ? "harcama / LPV" : "harcama / bağlantı tıklaması" },
      { label: "Sayfa ziyareti (LPV)", value: formatNumber(t.lpv), delta: <Delta cur={t.lpv} prev={p.lpv} /> },
      { label: "Sayfaya ulaşma", value: pct(m.lpvRate, 0), delta: <Delta cur={m.lpvRate} prev={pm.lpvRate} />, hint: `LPV / tıklama · eşik %${THRESHOLDS.lpvRateWeak}` },
      { label: "Bağlantı CTR", value: pct(m.ctrEff), delta: <Delta cur={m.ctrEff} prev={pm.ctrEff} /> },
    ];
  }
  if (g.goal === "profile") {
    return [
      spend,
      { label: "Profil ziyareti maliyeti", value: dash(m.linkCpc, unit), delta: <Delta cur={m.linkCpc} prev={pm.linkCpc} inverse /> },
      { label: "Profil ziyareti", value: formatNumber(t.linkClicks), delta: <Delta cur={t.linkClicks} prev={p.linkClicks} />, hint: "bağlantı tıklaması" },
      { label: "Bağlantı CTR", value: pct(m.ctrEff), delta: <Delta cur={m.ctrEff} prev={pm.ctrEff} /> },
      { label: "Etkileşim oranı", value: pct(m.engagementRate), delta: <Delta cur={m.engagementRate} prev={pm.engagementRate} /> },
    ];
  }
  return [
    spend,
    { label: "CPM", value: dash(m.cpm, unit), delta: <Delta cur={m.cpm} prev={pm.cpm} inverse /> },
    { label: "Gösterim", value: formatNumber(t.impressions), delta: <Delta cur={t.impressions} prev={p.impressions} /> },
    { label: "Sıklık", value: dash(m.frequency, (n) => formatNumber(n, 2)), delta: <Delta cur={m.frequency} prev={pm.frequency} inverse /> },
    { label: "Etkileşim oranı", value: pct(m.engagementRate), delta: <Delta cur={m.engagementRate} prev={pm.engagementRate} /> },
  ];
}

type Col = { head: string; cell: (r: Row) => ReactNode };

/** Tablo sütunları hedefe göre: satış satırına ROAS/CPA, trafik satırına ziyaret maliyeti. */
function goalColumns(goal: AdGoal, kind: TenantKind, cur: string): Col[] {
  const money = (n: number) => unitMoney(n, cur);
  const freq: Col = {
    head: "Sıklık",
    cell: (r) => (
      <>
        {dash(r.metrics.frequency, (n) => formatNumber(n, 2))}
        <Delta cur={r.metrics.frequency} prev={r.prevMetrics?.frequency ?? null} inverse />
      </>
    ),
  };
  if (goal === "sales") {
    const cpa: Col = { head: "CPA", cell: (r) => <>{dash(r.metrics.cpa, money)}<Delta cur={r.metrics.cpa} prev={r.prevMetrics?.cpa ?? null} inverse /></> };
    const conv: Col = { head: "Dönüşüm", cell: (r) => formatConv(r.totals.conversions) };
    const cvr: Col = { head: "Dönüşüm oranı", cell: (r) => pct(r.metrics.cvr) };
    return kind === "ecommerce"
      ? [
          { head: "ROAS", cell: (r) => <>{dash(r.metrics.roas, (n) => `${formatNumber(n, 2)}x`)}<Delta cur={r.metrics.roas} prev={r.prevMetrics?.roas ?? null} /></> },
          conv,
          cpa,
          cvr,
          freq,
        ]
      : [cpa, conv, cvr, freq];
  }
  if (goal === "traffic") {
    return [
      { head: "Ziyaret maliyeti", cell: (r) => <>{dash(visitCost(r.metrics), money)}<Delta cur={visitCost(r.metrics)} prev={r.prevMetrics ? visitCost(r.prevMetrics) : null} inverse /></> },
      { head: "Ziyaret (LPV)", cell: (r) => formatNumber(r.totals.lpv) },
      { head: "Sayfaya ulaşma", cell: (r) => pct(r.metrics.lpvRate, 0) },
      { head: "Bağl. tıklama mal.", cell: (r) => dash(r.metrics.linkCpc, money) },
      freq,
    ];
  }
  if (goal === "profile") {
    return [
      { head: "Profil ziyareti mal.", cell: (r) => <>{dash(r.metrics.linkCpc, money)}<Delta cur={r.metrics.linkCpc} prev={r.prevMetrics?.linkCpc ?? null} inverse /></> },
      { head: "Profil ziyareti", cell: (r) => formatNumber(r.totals.linkClicks) },
      { head: "Bağlantı CTR", cell: (r) => pct(r.metrics.linkCtr) },
      freq,
    ];
  }
  return [
    { head: "CPM", cell: (r) => <>{dash(r.metrics.cpm, money)}<Delta cur={r.metrics.cpm} prev={r.prevMetrics?.cpm ?? null} inverse /></> },
    { head: "Gösterim", cell: (r) => formatNumber(r.totals.impressions) },
    freq,
  ];
}

function EntityTable({
  rows,
  goal,
  level,
  kind,
  currency,
}: {
  rows: Row[];
  goal: AdGoal;
  level: "campaign" | "adset" | "ad";
  kind: TenantKind;
  currency: string;
}) {
  const cols = goalColumns(goal, kind, currency);
  const total = rows.reduce((s, r) => s + r.totals.spend, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>{level === "campaign" ? "Karar" : "Durum"}</Th>
            <Th>{level === "campaign" ? "Kampanya" : level === "adset" ? "Reklam seti" : "Reklam"}</Th>
            <Th right>Harcama</Th>
            {cols.map((c) => (
              <Th key={c.head} right>{c.head}</Th>
            ))}
            <Th>Kreatif</Th>
          </tr>
        </thead>
        {rows.map((r) => (
          <tbody key={r.id} className="border-t border-zinc-100">
            <tr>
              <Td>
                {r.decision ? (
                  <div className="w-[10.5rem]">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${DECISION_CLASS[r.decision]}`}>
                      {DECISION_LABEL[r.decision]}
                    </span>
                    <p className="mt-1 text-[11px] text-zinc-500">{r.decisionReason}</p>
                  </div>
                ) : (
                  <Badge a={r.assessment} />
                )}
              </Td>
              <Td>
                <div className="flex items-start gap-2">
                  {level === "ad" ? (
                    r.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.thumbnailUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="h-10 w-10 shrink-0 rounded bg-zinc-100" />
                    )
                  ) : null}
                  <div className="min-w-0">
                    <p className="max-w-[210px] truncate font-medium" title={r.name}>{r.name}</p>
                    {r.parent ? (
                      <p className="max-w-[210px] truncate text-[11px] text-zinc-400" title={r.parent}>{r.parent}</p>
                    ) : null}
                    <p className="max-w-[210px] text-[11px] text-zinc-500">{structureText(r)}</p>
                  </div>
                </div>
              </Td>
              <Td right>
                {formatTry(r.totals.spend, currency)}
                <ShareMeter share={total > 0 ? (r.totals.spend / total) * 100 : 0} color={GOAL_COLOR[goal]} />
              </Td>
              {cols.map((c) => (
                <Td key={c.head} right>{c.cell(r)}</Td>
              ))}
              <Td>
                <CreativeCell
                  level={r.creative.level}
                  score={r.creative.score}
                  parts={r.creative.parts}
                  values={{
                    ctr: r.metrics.ctrEff,
                    hook: r.metrics.hookRate,
                    hold: r.metrics.holdRate,
                    engagement: r.metrics.engagementRate,
                  }}
                />
              </Td>
            </tr>
            <FindingsRow colSpan={cols.length + 4} items={r.findings} fallback={r.assessment} />
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** Kampanya sekmesindeki sıralı çubuk: hedefin ana KPI'sı. */
function primaryKpi(goal: AdGoal, kind: TenantKind, cur: string, bench: ControlGoalSummary) {
  const money = (n: number) => unitMoney(n, cur);
  if (goal === "sales" && kind === "ecommerce")
    return { title: "ROAS", pick: (m: Metrics) => m.roas, ref: bench.metrics.roas, format: (n: number) => `${formatNumber(n, 2)}x`, better: "Yüksek daha iyi." };
  if (goal === "sales")
    return { title: "CPA", pick: (m: Metrics) => m.cpa, ref: bench.metrics.cpa, format: money, better: "Düşük daha iyi." };
  if (goal === "traffic") {
    const lpv = bench.cur.lpv > 0;
    return {
      title: lpv ? "ziyaret (LPV) maliyeti" : "bağlantı tıklama maliyeti",
      pick: (m: Metrics) => (lpv ? m.cpLpv : m.linkCpc),
      ref: lpv ? bench.metrics.cpLpv : bench.metrics.linkCpc,
      format: money,
      better: "Düşük daha iyi.",
    };
  }
  if (goal === "profile")
    return { title: "profil ziyareti maliyeti", pick: (m: Metrics) => m.linkCpc, ref: bench.metrics.linkCpc, format: money, better: "Düşük daha iyi." };
  return { title: "CPM", pick: (m: Metrics) => m.cpm, ref: bench.metrics.cpm, format: money, better: "Düşük daha iyi." };
}

/** Bir kırılımda "sonuç" (hedefin ürettiği şey) ve adı. */
function resultOf(goal: AdGoal | undefined, rows: ControlBreakdownRow[]) {
  const sum = (f: (t: Totals) => number) => rows.reduce((s, r) => s + f(r.totals), 0);
  if (goal === "traffic" && sum((t) => t.lpv) > 0)
    return { name: "Ziyaret", cost: "Ziyaret mal.", get: (t: Totals) => t.lpv };
  if ((goal === "traffic" || goal === "profile") && sum((t) => t.linkClicks) > 0)
    return { name: goal === "profile" ? "Profil ziyareti" : "Bağl. tıklama", cost: "Ziyaret mal.", get: (t: Totals) => t.linkClicks };
  if (goal === "other" || sum((t) => t.conversions) <= 0)
    return { name: "Tıklama", cost: "CPC", get: (t: Totals) => t.clicks };
  return { name: "Dönüşüm", cost: "CPA", get: (t: Totals) => t.conversions };
}

function BreakdownCard({
  kindKey,
  rows,
  goal,
  kind,
  currency,
  note,
}: {
  kindKey: BreakdownKind;
  rows: ControlBreakdownRow[];
  /** Reklam seti seçiliyse setin hedefi; hesap genelinde tanımsız. */
  goal?: AdGoal;
  kind: TenantKind;
  currency: string;
  note?: string;
}) {
  const title = BREAKDOWN_TITLE[kindKey];
  if (rows.length === 0) {
    return (
      <Card title={title} note={note}>
        <p className="text-sm text-zinc-400">
          Bu dönem için veri yok. Kırılım bir sonraki Meta veri çekiminde dolar.
        </p>
      </Card>
    );
  }
  const res = resultOf(goal, rows);
  const totalRes = rows.reduce((s, r) => s + res.get(r.totals), 0);
  const showRoas = res.name === "Dönüşüm" && kind === "ecommerce";
  const data: SharePoint[] = rows.map((r) => ({
    label: r.label,
    a: r.spendShare,
    b: totalRes > 0 ? (res.get(r.totals) / totalRes) * 100 : null,
  }));
  return (
    <Card
      title={title}
      note={note ?? `Mavi harcamanın, turuncu ${res.name.toLocaleLowerCase("tr")} sayısının segmentlere dağılımı. Turuncu mavinin altındaysa o segment pahalıdır.`}
      flush
    >
      <div className="px-5 pt-4">
        <ShareCompareChart data={data} aLabel="Harcama payı" bLabel={totalRes > 0 ? `${res.name} payı` : null} />
      </div>
      <div className="mt-3 overflow-x-auto border-t border-zinc-100">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-100">
            <tr>
              <Th>Durum</Th>
              <Th>{title.split(" ")[0]}</Th>
              <Th right>Harcama</Th>
              <Th right>CTR</Th>
              <Th right>{res.name}</Th>
              <Th right>{showRoas ? "ROAS" : res.cost}</Th>
            </tr>
          </thead>
          {rows.map((r) => {
            const n = res.get(r.totals);
            return (
              <tbody key={r.key} className="border-t border-zinc-100">
                <tr>
                  <Td><Badge a={r.assessment} /></Td>
                  <Td>{r.label}</Td>
                  <Td right>
                    {formatTry(r.totals.spend, currency)}
                    <ShareMeter share={r.spendShare} color={SERIES_A} />
                  </Td>
                  <Td right>{pct(r.metrics.ctrEff)}</Td>
                  <Td right>{res.name === "Dönüşüm" ? formatConv(n) : formatNumber(n)}</Td>
                  <Td right>
                    {showRoas
                      ? dash(r.metrics.roas, (v) => `${formatNumber(v, 2)}x`)
                      : n > 0
                        ? unitMoney(r.totals.spend / n, currency)
                        : "–"}
                  </Td>
                </tr>
                <FindingsRow colSpan={6} items={r.findings} />
              </tbody>
            );
          })}
        </table>
      </div>
    </Card>
  );
}

/** Reklam seti × yaş: her setin harcamasının yaşlara dağılımı (tek renk, koyu = fazla). */
function AgeMatrix({
  sets,
  onPick,
}: {
  sets: ControlAdsetBreakdown[];
  onPick: (adsetId: string) => void;
}) {
  const ages = [...new Set(sets.flatMap((s) => s.breakdowns.age.map((r) => r.key)))].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  const labelOf = new Map(sets.flatMap((s) => s.breakdowns.age.map((r) => [r.key, r.label] as const)));
  if (ages.length === 0) return <p className="text-sm text-zinc-400">Yaş kırılımı verisi yok.</p>;
  const max = Math.max(...sets.flatMap((s) => s.breakdowns.age.map((r) => r.spendShare)), 1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr>
            <Th>Reklam seti</Th>
            {ages.map((a) => (
              <Th key={a} right>{labelOf.get(a) ?? a}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sets.map((s) => {
            const by = new Map(s.breakdowns.age.map((r) => [r.key, r.spendShare]));
            return (
              <tr key={s.adsetId}>
                <td className="max-w-[220px] px-3 py-1">
                  <button type="button" onClick={() => onPick(s.adsetId)} className="block max-w-full truncate text-left font-medium text-zinc-800 underline-offset-2 hover:underline" title={`${s.name} — ayrıntı için seç`}>
                    {s.name}
                  </button>
                </td>
                {ages.map((a) => {
                  const v = by.get(a) ?? 0;
                  const alpha = v > 0 ? 0.08 + 0.82 * (v / max) : 0;
                  return (
                    <td key={a} className="p-0.5 text-right">
                      <span
                        title={`${s.name} · ${labelOf.get(a) ?? a}: harcamanın %${formatNumber(v, 1)}'i`}
                        className="block rounded px-2 py-1 tabular-nums"
                        style={{ background: `rgba(8,102,255,${alpha})`, color: alpha > 0.5 ? "#ffffff" : "#27272a" }}
                      >
                        {v > 0 ? `%${formatNumber(v, 0)}` : "–"}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Reklam seti × cinsiyet: her set için ince parçalı çubuk + paylar. */
function GenderList({
  sets,
  onPick,
}: {
  sets: ControlAdsetBreakdown[];
  onPick: (adsetId: string) => void;
}) {
  const any = sets.some((s) => s.breakdowns.gender.length > 0);
  if (!any) return <p className="text-sm text-zinc-400">Cinsiyet kırılımı verisi yok.</p>;
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-4 text-[11px] text-zinc-600">
        <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES_A }} />Kadın</li>
        <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES_B }} />Erkek</li>
        <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: NEUTRAL }} />Bilinmiyor</li>
      </ul>
      <ul className="space-y-2.5">
        {sets.map((s) => {
          const rows = [...s.breakdowns.gender].sort((a, b) => a.key.localeCompare(b.key));
          return (
            <li key={s.adsetId} className="grid grid-cols-[minmax(0,13rem)_1fr_auto] items-center gap-3 text-xs">
              <button type="button" onClick={() => onPick(s.adsetId)} className="truncate text-left font-medium text-zinc-800 underline-offset-2 hover:underline" title={`${s.name} — ayrıntı için seç`}>
                {s.name}
              </button>
              <ThinSegments
                ariaLabel={`${s.name} cinsiyet dağılımı`}
                segments={rows.map((r) => ({ key: r.key, label: r.label, share: r.spendShare, color: GENDER_COLOR[r.key] ?? NEUTRAL }))}
              />
              <span className="min-w-[9.5rem] text-right tabular-nums text-zinc-600">
                {rows.length ? rows.map((r) => `${r.label} %${formatNumber(r.spendShare, 0)}`).join(" · ") : "–"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const TABS = [
  { id: "campaigns", label: "Kampanyalar" },
  { id: "adsets", label: "Reklam setleri" },
  { id: "creatives", label: "Reklamlar ve kreatif" },
  { id: "breakdowns", label: "Kitle ve zaman" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Günlük seriyi (bu dönem + hizalı önceki dönem) grafik noktalarına çevirir. */
function series(
  daily: ControlDay[],
  prevDaily: ControlDay[],
  goals: AdGoal[],
  pick: (d: DayTotals) => number,
): { points: ComparePoint[]; total: number; prevTotal: number } {
  const sum = (d: ControlDay | undefined) =>
    d ? goals.reduce((s, g) => s + pick(d.goals[g]), 0) : null;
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

export default function ControlBoard({
  snapshot,
  rangeLabel,
}: {
  snapshot: ControlSnapshot;
  rangeLabel: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [tab, setTab] = useState<TabId>("campaigns");
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");
  const [adsetPick, setAdsetPick] = useState<string>("");
  const { brand, summary } = snapshot;

  function pickBrand(slug: string) {
    const next = new URLSearchParams(sp.toString());
    next.set("brand", slug);
    router.push(`${pathname}?${next.toString()}`);
  }

  const header = (
    <div>
      <h2 className="text-lg font-semibold tracking-tight">Meta kontrol</h2>
      <p className="mt-1 max-w-3xl text-sm text-zinc-500">
        Meta reklamlarının salt okunur analizi. Her kampanya, reklam setinin yapısına (optimizasyon
        hedefi ve yönlendirme) göre kendi KPI&apos;larıyla okunur: satış ROAS/CPA ile, web trafiği
        ziyaret maliyetiyle, profil yönlendirmesi profil ziyaretiyle. Kreatif metrikleri her satırda
        ayrıca incelenir. Hiçbir reklam değişikliği yapılmaz.
      </p>
    </div>
  );

  if (!brand || !summary) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="Meta verisi yok" description="Bağlı Meta reklam hesabı olan marka bulunamadı." />
      </div>
    );
  }

  const kind = brand.kind;
  const cur = brand.currency;
  const label = (g: AdGoal) => goalLabel(g, kind);
  const presentGoals = snapshot.goals.map((g) => g.goal);
  const activeFilter: GoalFilter = goalFilter !== "all" && !presentGoals.includes(goalFilter) ? "all" : goalFilter;
  const visibleGoals = snapshot.goals.filter((g) => activeFilter === "all" || g.goal === activeFilter);
  const visibleKeys = visibleGoals.map((g) => g.goal);
  const actions = snapshot.actions.filter((a) => activeFilter === "all" || a.goal === activeFilter);
  const anyInferred = [...snapshot.campaigns, ...snapshot.adsets].some((r) => r.structure.inferred);

  const spend = series(snapshot.daily, snapshot.prevDaily, visibleKeys, (d) => d.spend);
  const outcomes = visibleGoals
    .filter((g) => g.goal !== "other")
    .map((g) => {
      const useValue = g.goal === "sales" && kind === "ecommerce";
      const useLpv = g.goal === "traffic" && g.cur.lpv > 0;
      const pick = (d: DayTotals) =>
        g.goal === "sales" ? (useValue ? d.convValue : d.conversions) : useLpv ? d.lpv : d.linkClicks;
      const title =
        g.goal === "sales"
          ? useValue
            ? "Günlük ciro (dönüşüm değeri)"
            : "Günlük dönüşüm"
          : g.goal === "profile"
            ? "Günlük profil ziyareti"
            : useLpv
              ? "Günlük sayfa ziyareti (LPV)"
              : "Günlük bağlantı tıklaması";
      const format: VizFormat = useValue ? "money" : g.goal === "sales" ? "count1" : "count";
      return { goal: g.goal, title: `${label(g.goal)} — ${title}`, format, ...series(snapshot.daily, snapshot.prevDaily, [g.goal], pick) };
    });

  const sales = visibleGoals.find((g) => g.goal === "sales");
  const funnelSteps =
    sales && kind === "ecommerce" && sales.cur.linkClicks > 0
      ? [
          { key: "click", label: "Bağlantı tıklaması", value: sales.cur.linkClicks, rate: null },
          { key: "lpv", label: "Sayfa ziyareti (LPV)", value: sales.cur.lpv, rate: sales.metrics.lpvRate, weak: RULE_THRESHOLDS.lpvRateWeak },
          { key: "atc", label: "Sepete ekleme", value: sales.cur.addToCart, rate: sales.metrics.atcRate, weak: RULE_THRESHOLDS.atcRateWeak },
          { key: "ic", label: "Ödeme başlatma", value: sales.cur.checkout, rate: sales.metrics.icRate, weak: RULE_THRESHOLDS.icRateWeak },
          { key: "buy", label: "Satın alma", value: sales.cur.purchases, rate: sales.metrics.buyRate, weak: RULE_THRESHOLDS.buyRateWeak },
        ]
      : null;

  /** Bir seviyenin satırları: görünür her hedef için ayrı bölüm (kendi sütunlarıyla). */
  const levelSections = (rows: Row[], level: "campaign" | "adset" | "ad") =>
    visibleGoals.map((g) => {
      const list = rows.filter((r) => r.goal === g.goal);
      if (list.length === 0) return null;
      const kpi = primaryKpi(g.goal, kind, cur, g);
      return (
        <Card
          key={g.goal}
          title={`${label(g.goal)} · ${list.length} ${level === "campaign" ? "kampanya" : level === "adset" ? "reklam seti" : "reklam"}`}
          note={goalKpiNote(g.goal, kind)}
          right={<GoalTag goal={g.goal} label={formatTry(g.cur.spend, cur)} />}
          flush
        >
          {level === "campaign" && list.length > 1 ? (
            <div className="border-b border-zinc-100 px-5 py-4">
              <p className="mb-3 text-xs font-medium text-zinc-700">
                Kampanyalara göre {kpi.title}{" "}
                <span className="font-normal text-zinc-500">· {kpi.better}</span>
              </p>
              <RankedBars
                items={list.slice(0, 8).map((r) => ({ key: r.id, label: r.name, value: kpi.pick(r.metrics) }))}
                format={kpi.format}
                color={GOAL_COLOR[g.goal]}
                reference={kpi.ref}
                referenceLabel={`${label(g.goal)} grubu ortalaması`}
                emptyText="Bu KPI için yeterli veri yok."
              />
            </div>
          ) : null}
          <EntityTable rows={list} goal={g.goal} level={level} kind={kind} currency={cur} />
        </Card>
      );
    });

  const pickedSet = snapshot.adsetBreakdowns.find((s) => s.adsetId === adsetPick) ?? null;
  const matrixSets = snapshot.adsetBreakdowns.slice(0, 12);

  return (
    <div className="space-y-6">
      {header}

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Marka"
          value={brand.slug}
          onChange={(e) => pickBrand(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
        >
          {snapshot.brands.map((b) => (
            <option key={b.slug} value={b.slug}>{b.name}</option>
          ))}
        </select>
        <Suspense fallback={null}>
          <PeriodFilterBar label={rangeLabel} />
        </Suspense>
        {snapshot.goals.length > 1 ? (
          <Pills
            ariaLabel="Hedef filtresi"
            active={activeFilter}
            onChange={setGoalFilter}
            options={[
              { id: "all" as GoalFilter, label: "Tüm hedefler" },
              ...snapshot.goals.map((g) => ({ id: g.goal as GoalFilter, label: label(g.goal), color: GOAL_COLOR[g.goal] })),
            ]}
          />
        ) : null}
        <div className="ml-auto">
          <SyncButton provider="meta" tenantSlug={brand.slug} compact label="Meta verisini çek" />
        </div>
      </div>

      <p className="text-xs text-zinc-500">
        {snapshot.startDate} → {snapshot.endDate} (önceki dönem {snapshot.prevStart} → {snapshot.prevEnd}) ·{" "}
        {cur} · değerlendirme eşiği en az {formatTry(brand.minSpend, cur)} harcama · her satır kendi hedef
        grubunun ortalamasıyla kıyaslanır · sıklık günlük ortalamadır.
      </p>
      {snapshot.endClamped ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Bugünün verisi kullanılmaz (yarım gün, dönüşümler 24–72 saat gecikmeli): dönem dünle sınırlandı.
        </p>
      ) : null}
      {anyInferred ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Bazı reklam setlerinin yapısı (optimizasyon hedefi, yönlendirme) henüz senkronlanmadı; bu
          satırlarda hedef kampanya hedefi, kreatif bağlantısı ve veriden tahmin edildi ve &quot;(tahmin)&quot;
          ile işaretlendi. &quot;Meta verisini çek&quot; ile netleşir.
        </p>
      ) : null}

      {snapshot.goals.length === 0 ? (
        <EmptyState title="Bu dönemde harcama yok" description="Seçilen dönemde bu markanın Meta harcaması bulunmuyor." />
      ) : (
        <>
          <Card
            title="Harcama hangi hedefe gidiyor?"
            note="Kampanyalar reklam setinin yapısına göre gruplanır; her grup aşağıda kendi KPI'larıyla okunur."
          >
            <SegmentedBar
              ariaLabel="Harcamanın hedeflere dağılımı"
              format={(v) => formatTry(v, cur)}
              segments={snapshot.goals.map((g) => ({ key: g.goal, label: label(g.goal), value: g.cur.spend, color: GOAL_COLOR[g.goal] }))}
            />
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            {visibleGoals.map((g) => (
              <Card
                key={g.goal}
                title={label(g.goal)}
                note={goalKpiNote(g.goal, kind)}
                right={<GoalTag goal={g.goal} label={`${g.campaigns} kampanya · harcamanın %${formatNumber(g.spendShare, 0)}'i`} />}
              >
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {goalKpis(g, kind, cur).map((k) => (
                    <Stat key={k.label} label={k.label} value={k.value} delta={k.delta} hint={k.hint} />
                  ))}
                </div>
                <p className="mt-3 text-[11px] text-zinc-500">
                  <span className="font-medium text-zinc-700">Kreatif:</span> CTR {pct(g.metrics.ctrEff)}
                  <Delta cur={g.metrics.ctrEff} prev={g.prevMetrics.ctrEff} /> · kanca {pct(g.metrics.hookRate, 1)}
                  <Delta cur={g.metrics.hookRate} prev={g.prevMetrics.hookRate} /> · tutma {pct(g.metrics.holdRate, 1)}
                  <Delta cur={g.metrics.holdRate} prev={g.prevMetrics.holdRate} /> · etkileşim {pct(g.metrics.engagementRate)}
                  <Delta cur={g.metrics.engagementRate} prev={g.prevMetrics.engagementRate} /> · sıklık{" "}
                  {dash(g.metrics.frequency, (n) => formatNumber(n, 2))}
                  <Delta cur={g.metrics.frequency} prev={g.prevMetrics.frequency} inverse />
                </p>
              </Card>
            ))}
          </div>

          <Card title="Öncelikli aksiyonlar (en fazla 5)">
            {actions.length === 0 ? (
              <p className="text-sm text-zinc-400">Bu dönemde kural kitabına göre öncelikli aksiyon yok.</p>
            ) : (
              <ol className="space-y-3">
                {actions.map((a, i) => (
                  <li key={`${a.level}-${a.name}-${i}`} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[a.severity]}`} />
                    <div>
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[11px] uppercase tracking-wide text-zinc-400">
                          {a.level === "campaign" ? "Kampanya" : a.level === "adset" ? "Set" : "Reklam"}
                        </span>
                        <span className="font-medium">{a.name}</span>
                        <GoalTag goal={a.goal} label={label(a.goal)} />
                        <span className="text-xs text-zinc-400">{formatTry(a.spend, cur)}</span>
                      </p>
                      <p className="text-xs text-zinc-700">{a.title}</p>
                      <p className="text-xs text-zinc-500">→ {a.action}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <CompareTrendChart
              title={activeFilter === "all" ? "Günlük harcama (tüm hedefler)" : `${label(activeFilter)} — günlük harcama`}
              data={spend.points}
              format="money"
              currency={cur}
              total={spend.total}
              delta={deltaPct(spend.total, spend.prevTotal)}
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

          {funnelSteps ? (
            <Card
              title="Satış hunisi"
              note="Yalnızca satış hedefli kampanyalar. Her adımın yanında bir önceki adımdan geçiş oranı; ⚠ kural kitabındaki zayıf eşiğin altı."
            >
              <Funnel steps={funnelSteps} />
            </Card>
          ) : null}

          <Tabs tabs={TABS} active={tab} onChange={setTab} />

          {tab === "campaigns" && (
            <div className="space-y-4">
              {levelSections(snapshot.campaigns, "campaign")}
              <p className="text-[11px] text-zinc-500">
                Karar (Ölçekle / Koru / Düzelt / Kapat / Bekle) kampanyanın kendi hedef grubuna göredir:
                satışta {kind === "ecommerce" ? "ROAS" : brand.targetCpa == null ? "CPA (marka ortalaması)" : "hedef CPA"},
                trafikte ziyaret maliyeti, profilde profil ziyareti maliyeti. Grupta tek kampanya varsa kıyas
                kendisiyledir; önceki döneme göre değişime bakın. &quot;Karma yapı&quot;: kampanyada farklı
                hedef/yönlendirmede setler var, set sekmesinden okuyun.
              </p>
            </div>
          )}

          {tab === "adsets" && <div className="space-y-4">{levelSections(snapshot.adsets, "adset")}</div>}

          {tab === "creatives" && (
            <div className="space-y-4">
              {levelSections(snapshot.ads, "ad")}
              <p className="text-[11px] text-zinc-500">
                Kanca = video oynatma / gösterim. Tutma = ThruPlay / video oynatma. Kreatif ilgisi; CTR,
                kanca ve etkileşimin hedef grubu ortalamasına oranıdır (≥1,15 ilgi çekiyor, &lt;0,8 zayıf);
                çubuklarda orta çizgi grup ortalamasıdır. En az 1.000 gösterim gerekir.
              </p>
            </div>
          )}

          {tab === "breakdowns" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-zinc-700" htmlFor="adset-filter">Reklam seti</label>
                <select
                  id="adset-filter"
                  value={pickedSet?.adsetId ?? ""}
                  onChange={(e) => setAdsetPick(e.target.value)}
                  className="max-w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm sm:max-w-md"
                >
                  <option value="">Tüm hesap</option>
                  {snapshot.adsetBreakdowns.map((s) => (
                    <option key={s.adsetId} value={s.adsetId}>
                      {s.name} — {label(s.goal)} · {formatTry(s.spend, cur)}
                    </option>
                  ))}
                </select>
                {pickedSet ? (
                  <span className="text-xs text-zinc-500">
                    <GoalTag goal={pickedSet.goal} label={label(pickedSet.goal)} /> · {DESTINATION_LABEL[pickedSet.destination]} ·{" "}
                    {pickedSet.campaign}
                  </span>
                ) : null}
              </div>

              {snapshot.adsetBreakdowns.length === 0 ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Reklam seti düzeyinde kırılım henüz çekilmedi; filtre veri gelince dolar. &quot;Meta verisini
                  çek&quot; ile son 90 gün alınır (günlük otomatik çekim son 7 günü yeniler).
                </p>
              ) : null}

              {pickedSet ? (
                <>
                  <p className="text-[11px] text-zinc-500">
                    Bu setin segmentleri setin kendi hedefiyle okunur ({goalKpiNote(pickedSet.goal, kind)}) Bölge
                    ve saat kırılımı yalnızca hesap genelinde tutulur.
                  </p>
                  <div className="grid gap-4 xl:grid-cols-2">
                    {ADSET_KINDS.map((k) => (
                      <BreakdownCard key={k} kindKey={k} rows={pickedSet.breakdowns[k]} goal={pickedSet.goal} kind={kind} currency={cur} />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  {matrixSets.length > 0 ? (
                    <div className="grid gap-4 xl:grid-cols-2">
                      <Card
                        title="Hangi reklam seti hangi yaşa gidiyor?"
                        note="Her satır bir reklam setinin harcamasının yaş gruplarına dağılımı (satır toplamı %100). Koyu = daha fazla harcama. Ayrıntı için set adına tıklayın."
                        flush
                      >
                        <div className="px-2 py-3">
                          <AgeMatrix sets={matrixSets} onPick={setAdsetPick} />
                        </div>
                      </Card>
                      <Card
                        title="Hangi reklam seti hangi cinsiyete gidiyor?"
                        note="Her çubuk bir reklam setinin harcamasının cinsiyete dağılımı. Ayrıntı için set adına tıklayın."
                      >
                        <GenderList sets={matrixSets} onPick={setAdsetPick} />
                      </Card>
                    </div>
                  ) : null}
                  <div className="grid gap-4 xl:grid-cols-2">
                    {(Object.keys(BREAKDOWN_TITLE) as BreakdownKind[]).map((k) => (
                      <BreakdownCard
                        key={k}
                        kindKey={k}
                        rows={snapshot.breakdowns[k]}
                        kind={kind}
                        currency={cur}
                        note={
                          k === "region" || k === "hour"
                            ? "Hesap geneli. Meta bu kırılımda site dışı (piksel) dönüşümleri vermez; harcama ve tıklamayla okuyun."
                            : undefined
                        }
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Hesap geneli kırılımlar tüm hedefleri birlikte gösterir. Hedefe göre doğru okuma için
                    yukarıdan bir reklam seti seçin.
                  </p>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
