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
  CREATIVE_FORMAT_LABEL,
  DESTINATION_LABEL,
  destinationTypeLabel,
  goalLabel,
  metricsOf,
  objectiveLabel,
  optimizationLabel,
  readsAsPurchase,
  salesLeadLabel,
  sumTotals,
  THRESHOLDS,
  VERDICT_LABEL,
  type AdDestination,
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
  ControlDay,
  ControlGoalSummary,
  ControlRow,
  ControlSnapshot,
  ControlTopAudience,
  DayTotals,
} from "@/lib/panel/ads-control/load";
import { formatYmdTr } from "@/lib/date/tr";
import {
  Card,
  dash,
  Delta,
  Findings,
  Funnel,
  GOAL_COLOR,
  pct,
  Pills,
  RankedBars,
  SegmentedBar,
  Tabs,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import {
  BeforeAfter,
  BrandSelect,
  FindingBlock,
  GoalSummaryCard,
  ReadOnlyBadge,
  comparePeriodNote,
  dashOr,
  metaAdsUrl,
} from "@/components/panel/ads-control/ControlUi";
import { ControlHierarchy } from "@/components/panel/ads-control/ControlHierarchy";
import { CreativeAnalysis } from "@/components/panel/ads-control/CreativeAnalysis";
import type { WinnerItem } from "@/lib/panel/ads-control/winners-memory";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

const VERDICT_CLASS: Record<Verdict, string> = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  watch: "bg-amber-50 text-amber-700 ring-amber-200",
  bad: "bg-red-50 text-red-700 ring-red-200",
  insufficient: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

const DECISION_CLASS: Record<CampaignDecision, string> = {
  scale: "bg-emerald-600 text-white ring-emerald-700",
  keep: "bg-sky-600 text-white ring-sky-700",
  fix: "bg-amber-500 text-white ring-amber-600",
  close: "bg-red-600 text-white ring-red-700",
  wait: "bg-zinc-500 text-white ring-zinc-600",
};

type GoalFilter = "all" | AdGoal;
type Row = ControlRow & {
  decision?: CampaignDecision;
  decisionReason?: string;
  thumbnailUrl?: string | null;
};

function Badge({ a }: { a: Assessment }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${VERDICT_CLASS[a.verdict]}`}>
      {VERDICT_LABEL[a.verdict]}
    </span>
  );
}

/** Kampanya hedefi · set optimizasyonu · yönlendirme. */
const SALES_LEAD_COLOR = "#4F46E5";

function asPurchaseRow(r: ControlRow) {
  return {
    id: r.id,
    campaignId: r.campaignId,
    name: r.name,
    objective: r.structure.objective,
    optimizationGoal: r.structure.optimizationGoal,
    destination: r.destination,
    purchases: r.totals.purchases,
    formLeads: r.totals.formLeads,
    messagingStarts: r.totals.messagingStarts,
  };
}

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
  const spend: Kpi = {
    label: "Harcama",
    value: money(t.spend),
    delta: <Delta cur={t.spend} prev={p.spend} tone="spend" />,
  };
  if (g.goal === "sales") {
    const cpa: Kpi = { label: "CPA", value: dash(m.cpa, unit), delta: <Delta cur={m.cpa} prev={pm.cpa} inverse /> };
    const conv: Kpi = { label: "Dönüşüm", value: formatConv(t.conversions), delta: <Delta cur={t.conversions} prev={p.conversions} /> };
    const cvr: Kpi = { label: "Dönüşüm oranı", value: pct(m.cvr), delta: <Delta cur={m.cvr} prev={pm.cvr} />, hint: "dönüşüm / bağlantı tıklaması" };
    if (kind === "ecommerce") {
      return [
        spend,
        { label: "ROAS", value: dash(m.roas, (n) => `${formatNumber(n, 2)}x`), delta: <Delta cur={m.roas} prev={pm.roas} /> },
        { label: "Ciro", value: money(t.convValue), delta: <Delta cur={t.convValue} prev={p.convValue} /> },
        conv,
        cpa,
        cvr,
      ];
    }
    // Lead: mesaj ve form ayrı sayılır (tek “dönüşüm” kovası karıştırmaz).
    // CPA satırda yönlendirmeye göre (Mesaj CPA / Form CPA); özetten karıştırılmaz.
    return [
      spend,
      {
        label: "Mesaj",
        value: formatConv(t.messagingStarts),
        delta: <Delta cur={t.messagingStarts} prev={p.messagingStarts} />,
        hint: "WhatsApp / DM konuşma başlangıcı",
      },
      {
        label: "Form lead",
        value: formatConv(t.formLeads),
        delta: <Delta cur={t.formLeads} prev={p.formLeads} />,
        hint: "anlık form gönderimi",
      },
      cpa,
      { label: "Bağlantı CTR", value: pct(m.ctrEff), delta: <Delta cur={m.ctrEff} prev={pm.ctrEff} /> },
    ];
  }
  if (g.goal === "traffic") {
    return [
      spend,
      { label: "Web ziyaret maliyeti", value: dash(visitCost(m), unit), delta: <Delta cur={visitCost(m)} prev={visitCost(pm)} inverse />, hint: m.cpLpv != null ? "harcama / LPV" : "harcama / bağlantı tıklaması" },
      { label: "Sayfa ziyareti (LPV)", value: formatNumber(t.lpv), delta: <Delta cur={t.lpv} prev={p.lpv} /> },
      { label: "Sayfaya ulaşma", value: pct(m.lpvRate, 0), delta: <Delta cur={m.lpvRate} prev={pm.lpvRate} />, hint: `LPV / tıklama · eşik %${THRESHOLDS.lpvRateWeak}` },
      { label: "Bağlantı CTR", value: pct(m.ctrEff), delta: <Delta cur={m.ctrEff} prev={pm.ctrEff} /> },
    ];
  }
  if (g.goal === "profile") {
    return [
      spend,
      { label: "Instagram ziyaret maliyeti", value: dash(m.linkCpc, unit), delta: <Delta cur={m.linkCpc} prev={pm.linkCpc} inverse />, hint: "harcama / profil bağlantı tıklaması" },
      { label: "Instagram ziyareti", value: formatNumber(t.linkClicks), delta: <Delta cur={t.linkClicks} prev={p.linkClicks} />, hint: "bağlantı tıklaması (profil)" },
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
    const cpa: Col = {
      head: "CPA",
      cell: (r) => (
        <>
          {dash(r.metrics.cpa, money)}
          <Delta cur={r.metrics.cpa} prev={r.prevMetrics?.cpa ?? null} inverse />
        </>
      ),
    };
    const conv: Col = {
      head: "Mesaj / Form",
      cell: (r) => {
        if (r.destination === "messaging")
          return formatConv(r.totals.messagingStarts || r.totals.conversions);
        if (r.destination === "form")
          return formatConv(r.totals.formLeads || r.totals.conversions);
        const msg = r.totals.messagingStarts;
        const form = r.totals.formLeads;
        if (msg > 0 || form > 0) {
          return `${msg > 0 ? `${formatConv(msg)} mesaj` : ""}${msg > 0 && form > 0 ? " · " : ""}${form > 0 ? `${formatConv(form)} form` : ""}`;
        }
        return formatConv(r.totals.conversions);
      },
    };
    const cvr: Col = { head: "Dönüşüm oranı", cell: (r) => pct(r.metrics.cvr) };
    // Site e-ticaret ROAS; mesaj/form her zaman CPA (satın alma hunisi yok).
    return kind === "ecommerce"
      ? [
          {
            head: "ROAS / CPA",
            cell: (r) =>
              r.destination === "messaging" || r.destination === "form" ? (
                <>
                  {dash(r.metrics.cpa, money)}
                  <Delta cur={r.metrics.cpa} prev={r.prevMetrics?.cpa ?? null} inverse />
                </>
              ) : (
                <>
                  {dash(r.metrics.roas, (n) => `${formatNumber(n, 2)}x`)}
                  <Delta cur={r.metrics.roas} prev={r.prevMetrics?.roas ?? null} />
                </>
              ),
          },
          conv,
          cpa,
          cvr,
          freq,
        ]
      : [cpa, conv, cvr, freq];
  }
  if (goal === "traffic") {
    return [
      { head: "Web ziyaret mal.", cell: (r) => <>{dash(visitCost(r.metrics), money)}<Delta cur={visitCost(r.metrics)} prev={r.prevMetrics ? visitCost(r.prevMetrics) : null} inverse /></> },
      { head: "Ziyaret (LPV)", cell: (r) => formatNumber(r.totals.lpv) },
      { head: "Sayfaya ulaşma", cell: (r) => pct(r.metrics.lpvRate, 0) },
      { head: "Bağl. tıklama mal.", cell: (r) => dash(r.metrics.linkCpc, money) },
      freq,
    ];
  }
  if (goal === "profile") {
    return [
      { head: "IG ziyaret mal.", cell: (r) => <>{dash(r.metrics.linkCpc, money)}<Delta cur={r.metrics.linkCpc} prev={r.prevMetrics?.linkCpc ?? null} inverse /></> },
      { head: "IG ziyareti", cell: (r) => formatNumber(r.totals.linkClicks) },
      { head: "Bağlantı CTR", cell: (r) => pct(r.metrics.linkCtr) },
      { head: "Etkileşim", cell: (r) => pct(r.metrics.engagementRate) },
      freq,
    ];
  }
  return [
    { head: "CPM", cell: (r) => <>{dash(r.metrics.cpm, money)}<Delta cur={r.metrics.cpm} prev={r.prevMetrics?.cpm ?? null} inverse /></> },
    { head: "Gösterim", cell: (r) => formatNumber(r.totals.impressions) },
    freq,
  ];
}

/** Ana KPI (satır kartında büyük gösterilir) — yönlendirme kurgusuna göre. */
function leadMetric(r: Row, goal: AdGoal, kind: TenantKind, currency: string): { label: string; value: string } {
  const money = (n: number) => unitMoney(n, currency);
  if (r.destination === "messaging")
    return { label: "Mesaj CPA", value: dash(r.metrics.cpa, money) };
  if (r.destination === "form")
    return { label: "Form CPA", value: dash(r.metrics.cpa, money) };
  if (goal === "sales") {
    const label = salesLeadLabel(kind, r.destination);
    if (label === "ROAS")
      return { label, value: dash(r.metrics.roas, (n) => `${formatNumber(n, 2)}x`) };
    return { label, value: dash(r.metrics.cpa, money) };
  }
  if (goal === "traffic")
    return {
      label: r.metrics.cpLpv != null ? "Web ziyaret maliyeti" : "Bağlantı tıklama maliyeti",
      value: dash(r.metrics.cpLpv ?? r.metrics.linkCpc, money),
    };
  if (goal === "profile") return { label: "IG ziyaret maliyeti", value: dash(r.metrics.linkCpc, money) };
  return { label: "CPM", value: dash(r.metrics.cpm, money) };
}

/** Yalnızca tarih + tür — metrik kıyası ana kutularda. */
function ChangeBlock({ row }: { row: Row }) {
  const w = row.changeWindow;
  if (!w) {
    return (
      <p className="mt-2 text-sm text-zinc-400">
        Değişiklik tarihi yok — panelde &quot;Veriyi çek&quot; çalıştırın.
      </p>
    );
  }
  const kindLabel =
    w.kind === "creative" ? "Kreatif" : w.kind === "structure" ? "Yapı" : "Güncelleme";
  return (
    <div className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
      <p>
        <span className="font-semibold text-zinc-900">Değişiklik:</span>{" "}
        {formatYmdTr(w.at)}
        {w.since ? "+" : ""} · {kindLabel}
      </p>
    </div>
  );
}

function MetricCell({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode | null;
}) {
  return (
    <div className="rounded-xl bg-zinc-50 px-3.5 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums leading-tight text-zinc-900">{value}</p>
      {hint ? <div className="mt-1.5">{hint}</div> : null}
    </div>
  );
}

function audienceShareLine(
  items: Array<{ label: string; share: number }>,
  n = 3,
): string {
  return items
    .filter((s) => s.share >= 0.5)
    .slice(0, n)
    .map((s) => `${s.label} %${formatNumber(s.share, 0)}`)
    .join(" · ");
}

/** Reklam kartı içi kitle — set kırılımından yaş/cinsiyet/yerleşim/cihaz. */
function AudienceInline({ audience }: { audience: ControlTopAudience }) {
  const segs = audience.segments;
  const rows: Array<{ label: string; text: string }> = [];
  const age = audienceShareLine(segs.age);
  const gender = audienceShareLine(segs.gender);
  const placement = audienceShareLine(segs.placement, 2);
  const device = audienceShareLine(segs.device, 2);
  if (age) rows.push({ label: "Yaş", text: age });
  if (gender) rows.push({ label: "Cinsiyet", text: gender });
  if (placement) rows.push({ label: "Yerleşim", text: placement });
  if (device) rows.push({ label: "Cihaz", text: device });
  if (rows.length === 0 && audience.summary) {
    rows.push({ label: "Kitle", text: audience.summary });
  }

  return (
    <div className="mt-2 space-y-1.5 border-t border-zinc-100 pt-2">
      {rows.map((r) => (
        <div
          key={r.label}
          className="flex items-start justify-between gap-2 text-[11px]"
        >
          <span className="shrink-0 text-zinc-500">{r.label}</span>
          <span className="max-w-[72%] rounded bg-zinc-50 px-1.5 py-0.5 text-right tabular-nums leading-snug text-zinc-800 ring-1 ring-zinc-100">
            {r.text}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Set / reklam / kampanya listesi — karar rozeti, önce→sonra, teşhis satırları. */
function EntityList({
  rows,
  goal,
  level,
  kind,
  currency,
  metaAccountId,
}: {
  rows: Row[];
  goal: AdGoal;
  level: "campaign" | "adset" | "ad";
  kind: TenantKind;
  currency: string;
  metaAccountId?: string | null;
}) {
  const cols = goalColumns(goal, kind, currency).slice(0, 3);
  const total = rows.reduce((s, r) => s + r.totals.spend, 0);
  const split = level === "adset" || level === "ad";
  const money = (n: number) => unitMoney(n, currency);
  const hideShare = rows.length <= 1;

  return (
    <ul className={split ? "divide-y divide-zinc-200" : "divide-y divide-zinc-100"}>
      {rows.map((r) => {
        const findings = r.findings.filter(
          (f) => f.severity === "critical" || f.severity === "warning",
        );
        const spendShare = total > 0 ? (r.totals.spend / total) * 100 : 0;
        const destShort =
          r.destination === "messaging"
            ? "Mesaj"
            : r.destination === "form"
              ? "Form"
              : r.destination === "website"
                ? "Site"
                : r.destination === "profile"
                  ? "IG"
                  : DESTINATION_LABEL[r.destination];
        const extrasOpts = {
          ctr: r.metrics.ctrEff,
          prevCtr: r.prevMetrics?.ctrEff ?? null,
          frequency: r.metrics.frequency,
          prevFrequency: r.prevMetrics?.frequency ?? null,
          cpm: r.metrics.cpm,
          prevCpm: r.prevMetrics?.cpm ?? null,
          remarketing: false,
        };
        const openUrl = metaAdsUrl({
          accountId: metaAccountId,
          level,
          entityId: r.id,
        });

        const leadPrev = (() => {
          const pm = r.prevMetrics;
          if (!pm) return null;
          if (rowIsLeadMsg(r)) return pm.cpa;
          if (goal === "sales" && kind === "ecommerce") return pm.roas;
          if (goal === "profile") return pm.linkCpc;
          if (goal === "traffic") return pm.cpLpv ?? pm.linkCpc;
          return pm.cpm;
        })();
        const leadCur = (() => {
          if (rowIsLeadMsg(r)) return r.metrics.cpa;
          if (goal === "sales" && kind === "ecommerce") return r.metrics.roas;
          if (goal === "profile") return r.metrics.linkCpc;
          if (goal === "traffic") return r.metrics.cpLpv ?? r.metrics.linkCpc;
          return r.metrics.cpm;
        })();
        const leadLabel = leadMetric(r, goal, kind, currency).label;
        const leadTone =
          leadLabel.includes("ROAS") || leadLabel.includes("Getiri")
            ? ("result" as const)
            : ("cost" as const);
        const leadFmt = (n: number) =>
          leadLabel.includes("ROAS") || leadLabel.includes("x")
            ? `${formatNumber(n, 2)}x`
            : money(n);

        const identity = (
          <div className="flex gap-4">
            {level === "ad" ? (
              r.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={r.thumbnailUrl}
                  alt=""
                  loading="lazy"
                  className="h-28 w-28 shrink-0 rounded-xl object-cover ring-1 ring-zinc-200"
                />
              ) : (
                <span className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-xs font-medium text-zinc-400 ring-1 ring-zinc-200">
                  {CREATIVE_FORMAT_LABEL[r.format]}
                </span>
              )
            ) : level === "adset" ? (
              <span
                className="flex h-28 w-28 shrink-0 flex-col items-center justify-center rounded-xl px-2 text-center ring-1 ring-zinc-200"
                style={{ backgroundColor: `${GOAL_COLOR[goal]}14` }}
              >
                <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  Set
                </span>
                <span className="mt-1 text-sm font-semibold leading-snug text-zinc-900">
                  {destShort}
                </span>
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {r.decision ? (
                  <span
                    className={`inline-flex rounded-lg px-3 py-1.5 text-sm font-bold tracking-tight ring-1 ${DECISION_CLASS[r.decision]}`}
                  >
                    {DECISION_LABEL[r.decision]}
                  </span>
                ) : (
                  <Badge a={r.assessment} />
                )}
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700">
                  {DESTINATION_LABEL[r.destination]}
                </span>
                {level === "ad" ? (
                  <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">
                    {CREATIVE_FORMAT_LABEL[r.format]}
                  </span>
                ) : null}
              </div>
              <p
                className="mt-2 text-base font-semibold leading-snug text-zinc-900"
                title={r.name}
                id={`entity-${r.id}`}
              >
                {dashOr(r.name)}
              </p>
              {r.decisionReason ? (
                <p className="mt-1 text-sm text-zinc-600">{r.decisionReason}</p>
              ) : null}
              {r.parent ? (
                <p className="mt-0.5 text-sm text-zinc-500" title={r.parent}>
                  {dashOr(r.parent)}
                </p>
              ) : null}
              <p className="mt-1.5 text-sm leading-snug text-zinc-600">
                {structureText(r)}
              </p>
              {level === "ad" && r.topAudience ? (
                <AudienceInline audience={r.topAudience} />
              ) : r.topAudience ? (
                <p className="mt-1 text-sm text-zinc-500">
                  Kitle: {r.topAudience.summary}
                </p>
              ) : null}
              <ChangeBlock row={r} />
              {openUrl ? (
                <a
                  href={openUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-xs font-semibold text-[#0866FF] hover:underline"
                >
                  Meta&apos;da aç
                </a>
              ) : null}
            </div>
          </div>
        );

        const metrics = (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <MetricCell
              label="Harcama"
              value={formatTry(r.totals.spend, currency)}
              hint={
                hideShare ? null : (
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-200">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(0, Math.min(100, spendShare))}%`,
                          background: GOAL_COLOR[goal],
                        }}
                      />
                    </div>
                    <span className="text-xs text-zinc-500">
                      %{formatNumber(spendShare, 0)} pay
                    </span>
                  </div>
                )
              }
            />
            <MetricCell
              label={leadLabel}
              value={
                <BeforeAfter
                  prev={leadPrev}
                  cur={leadCur}
                  format={leadFmt}
                  tone={leadTone}
                />
              }
            />
            {kind !== "ecommerce" && goal === "sales" ? (
              <>
                <MetricCell
                  label="Mesaj"
                  value={formatNumber(Math.round(r.totals.messagingStarts), 0)}
                />
                <MetricCell
                  label="Form"
                  value={formatNumber(Math.round(r.totals.formLeads), 0)}
                />
              </>
            ) : (
              cols.slice(0, 1).map((c) => (
                <MetricCell key={c.head} label={c.head} value={c.cell(r)} />
              ))
            )}
          </div>
        );

        const diagnoses = (
          <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 px-4 py-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Teşhis
            </p>
            <div className="mt-2.5">
              {findings.length > 0 ? (
                <FindingBlock findings={findings} extrasOpts={extrasOpts} />
              ) : r.assessment.reasons.length > 0 ? (
                <p className="text-sm text-zinc-600">
                  {r.assessment.reasons.join(" · ")}
                </p>
              ) : (
                <p className="text-sm text-zinc-400">Kritik teşhis yok.</p>
              )}
            </div>
          </div>
        );

        if (!split) {
          return (
            <li key={r.id} className="px-4 py-4 sm:px-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
                <div className="min-w-0 flex-1">{identity}</div>
                <div className="w-full lg:w-[28rem]">{metrics}</div>
              </div>
              <div className="mt-3">{diagnoses}</div>
            </li>
          );
        }

        return (
          <li key={r.id} className="px-4 py-5 sm:px-6">
            <div className="grid gap-5 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)] lg:items-start lg:gap-8">
              <div className="min-w-0">{identity}</div>
              <div className="flex min-w-0 flex-col gap-4">
                {metrics}
                {diagnoses}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function rowIsLeadMsg(r: Row) {
  return (
    r.destination === "messaging" ||
    r.destination === "form" ||
    (r.goal === "sales" && r.destination !== "website")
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
      title: lpv ? "web ziyaret (LPV) maliyeti" : "web bağlantı tıklama maliyeti",
      pick: (m: Metrics) => (lpv ? m.cpLpv : m.linkCpc),
      ref: lpv ? bench.metrics.cpLpv : bench.metrics.linkCpc,
      format: money,
      better: "Düşük daha iyi.",
    };
  }
  if (goal === "profile")
    return { title: "Instagram ziyaret maliyeti", pick: (m: Metrics) => m.linkCpc, ref: bench.metrics.linkCpc, format: money, better: "Düşük daha iyi." };
  return { title: "CPM", pick: (m: Metrics) => m.cpm, ref: bench.metrics.cpm, format: money, better: "Düşük daha iyi." };
}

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
  winners = [],
}: {
  snapshot: ControlSnapshot;
  rangeLabel: string;
  winners?: WinnerItem[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const compareOn = sp.get("compare") !== "0";
  const [panelTab, setPanelTab] = useState<"creatives" | "hierarchy">("creatives");
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");
  const { brand, summary } = snapshot;

  function pickBrand(slug: string) {
    const next = new URLSearchParams(sp.toString());
    next.set("brand", slug);
    router.push(`${pathname}?${next.toString()}`);
  }

  function setExcludeToday(on: boolean) {
    const next = new URLSearchParams(sp.toString());
    if (on) next.set("excludeToday", "1");
    else next.delete("excludeToday");
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  if (!brand || !summary) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-900">Meta kontrol</h2>
          <p className="mt-1 text-sm text-zinc-500">Salt okunur analiz · reklam değiştirmez</p>
        </div>
        <EmptyState title="Meta verisi yok" description="Bağlı Meta reklam hesabı olan marka bulunamadı." />
      </div>
    );
  }

  const kind = brand.kind;
  const cur = brand.currency;
  const campaignPurchaseRows = snapshot.campaigns.map(asPurchaseRow);
  const rowIsPurchase = (r: ControlRow) => readsAsPurchase(asPurchaseRow(r), campaignPurchaseRows);
  const salesCampaigns = snapshot.campaigns.filter((c) => c.goal === "sales");
  const purchaseCampaigns = salesCampaigns.filter(rowIsPurchase);
  const leadSalesCampaigns = salesCampaigns.filter((c) => !rowIsPurchase(c));
  const salesArePurchase = purchaseCampaigns.length > 0 && leadSalesCampaigns.length === 0;
  const salesAreMixed = kind === "lead" && purchaseCampaigns.length > 0 && leadSalesCampaigns.length > 0;
  const salesReadKind: TenantKind = kind === "ecommerce" || salesArePurchase ? "ecommerce" : kind;
  const label = (g: AdGoal) => goalLabel(g, g === "sales" ? salesReadKind : kind);
  const presentGoals = snapshot.goals.map((g) => g.goal);
  const activeFilter: GoalFilter = goalFilter !== "all" && !presentGoals.includes(goalFilter) ? "all" : goalFilter;
  const visibleGoals = snapshot.goals.filter((g) => activeFilter === "all" || g.goal === activeFilter);
  const visibleKeys = visibleGoals.map((g) => g.goal);
  const anyInferred = [...snapshot.campaigns, ...snapshot.adsets].some((r) => r.structure.inferred);

  const spend = series(snapshot.daily, snapshot.prevDaily, visibleKeys, (d) => d.spend);
  const outcomes = visibleGoals
    .filter((g) => g.goal !== "other")
    .map((g) => {
      const useValue = g.goal === "sales" && salesReadKind === "ecommerce";
      const useLpv = g.goal === "traffic" && g.cur.lpv > 0;
      const pick = (d: DayTotals) =>
        g.goal === "sales" ? (useValue ? d.convValue : d.conversions) : useLpv ? d.lpv : d.linkClicks;
      const title =
        g.goal === "sales"
          ? useValue
            ? "Günlük ciro (dönüşüm değeri)"
            : "Günlük dönüşüm"
          : g.goal === "profile"
            ? "Günlük Instagram ziyareti"
            : useLpv
              ? "Günlük web sayfa ziyareti (LPV)"
              : "Günlük web bağlantı tıklaması";
      const format: VizFormat = useValue ? "money" : g.goal === "sales" ? "count1" : "count";
      return { goal: g.goal, title: `${label(g.goal)} — ${title}`, format, ...series(snapshot.daily, snapshot.prevDaily, [g.goal], pick) };
    });

  const sales = visibleGoals.find((g) => g.goal === "sales");
  const funnelSteps =
    sales && salesReadKind === "ecommerce" && sales.cur.linkClicks > 0
      ? [
          { key: "click", label: "Bağlantı tıklaması", value: sales.cur.linkClicks, rate: null },
          { key: "lpv", label: "Sayfa ziyareti (LPV)", value: sales.cur.lpv, rate: sales.metrics.lpvRate, weak: RULE_THRESHOLDS.lpvRateWeak },
          { key: "atc", label: "Sepete ekleme", value: sales.cur.addToCart, rate: sales.metrics.atcRate, weak: RULE_THRESHOLDS.atcRateWeak },
          { key: "ic", label: "Ödeme başlatma", value: sales.cur.checkout, rate: sales.metrics.icRate, weak: RULE_THRESHOLDS.icRateWeak },
          { key: "buy", label: "Satın alma", value: sales.cur.purchases, rate: sales.metrics.buyRate, weak: RULE_THRESHOLDS.buyRateWeak },
        ]
      : null;

  /** Satış içinde mesaj / form / site ayrı kart — lead ile mesaj yönlendirme karışmasın. */
  const SALES_DEST_ORDER: AdDestination[] = [
    "messaging",
    "form",
    "website",
    "unknown",
    "profile",
    "onsite",
    "app",
  ];
  const levelWord =
    (level: "campaign" | "adset" | "ad") =>
    level === "campaign" ? "kampanya" : level === "adset" ? "set" : "reklam";

  /** Bir seviyenin satırları: görünür her hedef için ayrı bölüm (kendi sütunlarıyla). */
  const levelSections = (rows: Row[], level: "campaign" | "adset" | "ad") =>
    visibleGoals.flatMap((g) => {
      const all = rows.filter((r) => r.goal === g.goal);
      if (all.length === 0) return [];
      const purchase = g.goal === "sales" && kind === "lead" ? all.filter(rowIsPurchase) : [];
      const rest = g.goal === "sales" && kind === "lead" ? all.filter((r) => !rowIsPurchase(r)) : all;
      const buckets = [
        purchase.length
          ? { list: purchase, sectionKind: "ecommerce" as const, sectionKey: "sales-purchase" }
          : null,
        rest.length
          ? {
              list: rest,
              sectionKind: kind,
              sectionKey: g.goal === "sales" && purchase.length ? "sales-lead" : g.goal,
            }
          : null,
      ].filter((b): b is { list: Row[]; sectionKind: TenantKind; sectionKey: string } => b != null);

      return buckets.flatMap(({ list, sectionKind, sectionKey }) => {
      const bucketMetrics = metricsOf(sumTotals(list.map((r) => r.totals)));
      const kpiBase = primaryKpi(g.goal, sectionKind, cur, g);
      const kpi =
        g.goal === "sales"
          ? { ...kpiBase, ref: sectionKind === "ecommerce" ? bucketMetrics.roas : bucketMetrics.cpa }
          : kpiBase;
      const sectionLabel = g.goal === "sales" ? goalLabel("sales", sectionKind) : label(g.goal);
      const sectionSpend = purchase.length > 0 && rest.length > 0
        ? list.reduce((s, r) => s + r.totals.spend, 0)
        : g.cur.spend;
      const word = levelWord(level);

      if (g.goal !== "sales") {
        return [
          <Card
            key={sectionKey}
            title={sectionLabel}
            note={`${list.length} ${word} · ${formatTry(sectionSpend, cur)}`}
            flush
          >
            {level === "campaign" && list.length > 1 ? (
              <div className="border-b border-zinc-100 px-5 py-4">
                <p className="mb-3 text-xs text-zinc-500">Sıralama: {kpi.title}</p>
                <RankedBars
                  items={list.slice(0, 8).map((r) => ({ key: r.id, label: r.name, value: kpi.pick(r.metrics) }))}
                  format={kpi.format}
                  color={GOAL_COLOR[g.goal]}
                  reference={kpi.ref}
                  referenceLabel="Grup ortalaması"
                  emptyText="Bu KPI için yeterli veri yok."
                />
              </div>
            ) : null}
            <EntityList
              rows={list}
              goal={g.goal}
              level={level}
              kind={sectionKind}
              currency={cur}
              metaAccountId={brand.metaAccountId}
            />
          </Card>,
        ];
      }

      const presentDest = SALES_DEST_ORDER.filter((d) => list.some((r) => r.destination === d));
      // Tek yönlendirme tipi varsa ekstra başlık gereksiz.
      if (presentDest.length <= 1) {
        const dest = presentDest[0];
        return [
          <Card
            key={sectionKey}
            title={dest ? `${sectionLabel} · ${DESTINATION_LABEL[dest]}` : sectionLabel}
            note={`${list.length} ${word} · ${formatTry(sectionSpend, cur)}`}
            flush
          >
            {level === "campaign" && list.length > 1 ? (
              <div className="border-b border-zinc-100 px-5 py-4">
                <p className="mb-3 text-xs text-zinc-500">Sıralama: {kpi.title}</p>
                <RankedBars
                  items={list.slice(0, 8).map((r) => ({ key: r.id, label: r.name, value: kpi.pick(r.metrics) }))}
                  format={kpi.format}
                  color={GOAL_COLOR[g.goal]}
                  reference={kpi.ref}
                  referenceLabel="Grup ortalaması"
                  emptyText="Bu KPI için yeterli veri yok."
                />
              </div>
            ) : null}
            <EntityList
              rows={list}
              goal={g.goal}
              level={level}
              kind={sectionKind}
              currency={cur}
              metaAccountId={brand.metaAccountId}
            />
          </Card>,
        ];
      }

      return presentDest.map((dest) => {
        const subset = list.filter((r) => r.destination === dest);
        const spendSum = subset.reduce((s, r) => s + r.totals.spend, 0);
        return (
          <Card
            key={`${sectionKey}-${dest}`}
            title={`${sectionLabel} · ${DESTINATION_LABEL[dest]}`}
            note={`${subset.length} ${word} · ${formatTry(spendSum, cur)}`}
            flush
          >
            {level === "campaign" && subset.length > 1 ? (
              <div className="border-b border-zinc-100 px-5 py-4">
                <p className="mb-3 text-xs text-zinc-500">Sıralama: {kpi.title}</p>
                <RankedBars
                  items={subset.slice(0, 8).map((r) => ({ key: r.id, label: r.name, value: kpi.pick(r.metrics) }))}
                  format={kpi.format}
                  color={GOAL_COLOR[g.goal]}
                  reference={kpi.ref}
                  referenceLabel="Grup ortalaması"
                  emptyText="Bu KPI için yeterli veri yok."
                />
              </div>
            ) : null}
            <EntityList
              rows={subset}
              goal={g.goal}
              level={level}
              kind={sectionKind}
              currency={cur}
              metaAccountId={brand.metaAccountId}
            />
          </Card>
        );
      });
      });
    });

  const compareNote = comparePeriodNote(snapshot.startDate, snapshot.endDate);
  const spendTotal = snapshot.goals.reduce((s, g) => s + g.cur.spend, 0);

  const syncCaption = brand.lastSyncedAt
    ? `Son güncelleme: ${new Date(brand.lastSyncedAt).toLocaleString("tr-TR", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : "Son güncelleme yok";

  function goalPrimary(g: (typeof snapshot.goals)[number]) {
    const money = (n: number) => unitMoney(n, cur);
    const earlier = <T,>(value: T | null) => (compareOn ? value : null);
    if (g.goal === "sales" && salesReadKind === "ecommerce") {
      if (g.metrics.roas == null && g.cur.purchases > 0) {
        const cost = (t: Totals) => (t.purchases > 0 ? t.spend / t.purchases : null);
        return {
          label: "Satın alma maliyeti",
          value: (
            <BeforeAfter prev={earlier(cost(g.prev))} cur={cost(g.cur)} format={money} tone="cost" />
          ),
        };
      }
      return {
        label: "ROAS",
        value: (
          <BeforeAfter
            prev={earlier(g.prevMetrics.roas)}
            cur={g.metrics.roas}
            format={(n) => `${formatNumber(n, 2)}x`}
            tone="result"
          />
        ),
      };
    }
    if (g.goal === "sales") {
      return {
        label: "Lead maliyeti",
        value: (
          <BeforeAfter
            prev={earlier(g.prevMetrics.cpa)}
            cur={g.metrics.cpa}
            format={money}
            tone="cost"
          />
        ),
      };
    }
    if (g.goal === "profile") {
      return {
        label: "Ziyaret maliyeti",
        value: (
          <BeforeAfter
            prev={earlier(g.prevMetrics.linkCpc)}
            cur={g.metrics.linkCpc}
            format={money}
            tone="cost"
          />
        ),
      };
    }
    if (g.goal === "traffic") {
      return {
        label: "LPV maliyeti",
        value: (
          <BeforeAfter
            prev={earlier(visitCost(g.prevMetrics))}
            cur={visitCost(g.metrics)}
            format={money}
            tone="cost"
          />
        ),
      };
    }
    return {
      label: "CPM",
      value: (
        <BeforeAfter
          prev={earlier(g.prevMetrics.cpm)}
          cur={g.metrics.cpm}
          format={money}
          tone="cost"
        />
      ),
    };
  }

  function statusOf(rows: Row[]) {
    const crit = rows.some((r) => r.findings.some((f) => f.severity === "critical"));
    const warn = rows.some((r) => r.findings.some((f) => f.severity === "warning"));
    if (crit) return { label: "Kritik", className: VERDICT_CLASS.bad };
    if (warn) return { label: "Uyarı", className: VERDICT_CLASS.watch };
    return { label: "İyi", className: VERDICT_CLASS.good };
  }

  function warnCountOf(rows: Row[]) {
    return rows.reduce(
      (n, r) => n + r.findings.filter((f) => f.severity === "critical" || f.severity === "warning").length,
      0,
    );
  }

  function goalStatus(g: (typeof snapshot.goals)[number]) {
    return statusOf(
      [...snapshot.campaigns, ...snapshot.adsets, ...snapshot.ads].filter((r) => r.goal === g.goal),
    );
  }

  function salesSliceSpend(rows: ControlRow[], goalSpend: number) {
    const part = rows.reduce((s, r) => s + r.totals.spend, 0);
    const all = salesCampaigns.reduce((s, r) => s + r.totals.spend, 0);
    if (all > 0) return goalSpend * (part / all);
    if (salesCampaigns.length === 0) return 0;
    return goalSpend * (rows.length / salesCampaigns.length);
  }

  function rowsForCampaigns(campaigns: ControlRow[]): Row[] {
    const ids = new Set(campaigns.map((c) => c.id));
    return [...snapshot.campaigns, ...snapshot.adsets, ...snapshot.ads].filter((r) => {
      if (r.goal !== "sales") return false;
      if (ids.has(r.id)) return true;
      return r.campaignId != null && ids.has(r.campaignId);
    });
  }

  const barSegments = snapshot.goals.flatMap((g) => {
    if (g.goal !== "sales" || !salesAreMixed) {
      return [{ key: g.goal, label: label(g.goal), value: g.cur.spend, color: GOAL_COLOR[g.goal] }];
    }
    return [
      {
        key: "sales-purchase",
        label: "Satış",
        value: salesSliceSpend(purchaseCampaigns, g.cur.spend),
        color: GOAL_COLOR.sales,
      },
      {
        key: "sales-lead",
        label: "Dönüşüm (lead)",
        value: salesSliceSpend(leadSalesCampaigns, g.cur.spend),
        color: SALES_LEAD_COLOR,
      },
    ];
  });

  return (
    <div className="space-y-5">
      {/* Üst: başlık + marka + sync */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-zinc-900">
              Meta kontrol
            </h2>
            <ReadOnlyBadge />
          </div>
          <p className="mt-0.5 text-sm text-zinc-500">
            {rangeLabel}
            {snapshot.endClamped ? " · bugün hariç" : " · bugün dahil"}
            {compareOn ? ` · ${compareNote}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BrandSelect
            value={brand.slug}
            options={snapshot.brands}
            onChange={pickBrand}
          />
          <button
            type="button"
            onClick={() => setExcludeToday(!snapshot.endClamped)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            {snapshot.endClamped ? "Bugünü dahil et" : "Bugünü hariç tut"}
          </button>
          <SyncButton
            provider="meta"
            tenantSlug={brand.slug}
            compact
            label="Veriyi çek"
            caption={syncCaption}
          />
        </div>
      </div>

      <Suspense fallback={null}>
        <PeriodFilterBar defaultCompare />
      </Suspense>

      {anyInferred ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Bazı setlerin yapısı henüz senkron değil (tahmin). Veriyi çekince netleşir.
        </p>
      ) : null}

      {snapshot.goals.length === 0 ? (
        <EmptyState title="Bu dönemde harcama yok" description="Seçilen dönemde bu markanın Meta harcaması bulunmuyor." />
      ) : (
        <>
          {/* Özet: bar + filtre + amaç kartları */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900">
                Harcama dağılımı · {formatTry(spendTotal, cur)}
              </h3>
              {compareOn ? (
                <p className="text-[11px] text-zinc-500">{compareNote}</p>
              ) : null}
            </div>
            <div className="mt-2">
              <SegmentedBar
                ariaLabel="Harcamanın hedeflere dağılımı"
                format={(v) => formatTry(v, cur)}
                activeKey={activeFilter}
                onSelect={(key) => {
                  const goal = (key.startsWith("sales") ? "sales" : key) as GoalFilter;
                  setGoalFilter((prev) => (prev === goal ? "all" : goal));
                }}
                segments={barSegments}
              />
            </div>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {visibleGoals.flatMap((g) => {
                const openHierarchy = () => {
                  setGoalFilter(g.goal);
                  setPanelTab("hierarchy");
                  requestAnimationFrame(() => {
                    document.getElementById("control-ads-detail")?.scrollIntoView({ behavior: "smooth" });
                  });
                };
                if (g.goal === "sales" && salesAreMixed) {
                  const purchaseRows = rowsForCampaigns(purchaseCampaigns);
                  const leadRows = rowsForCampaigns(leadSalesCampaigns);
                  const purchaseTotals = sumTotals(purchaseCampaigns.map((c) => c.totals));
                  const purchaseMetrics = metricsOf(purchaseTotals);
                  const leadMetrics = metricsOf(sumTotals(leadSalesCampaigns.map((c) => c.totals)));
                  const money = (n: number) => unitMoney(n, cur);
                  const purchaseCost =
                    purchaseTotals.purchases > 0 ? purchaseTotals.spend / purchaseTotals.purchases : null;
                  const purchaseIsCost = purchaseMetrics.roas == null && purchaseCost != null;
                  return [
                    <GoalSummaryCard
                      key="sales-purchase"
                      goal="sales"
                      label="Satış"
                      primaryLabel={purchaseIsCost ? "Satın alma maliyeti" : "ROAS"}
                      primaryValue={
                        purchaseIsCost ? (
                          <BeforeAfter prev={null} cur={purchaseCost} format={money} tone="cost" />
                        ) : (
                          <BeforeAfter
                            prev={null}
                            cur={purchaseMetrics.roas}
                            format={(n) => `${formatNumber(n, 2)}x`}
                            tone="result"
                          />
                        )
                      }
                      spend={salesSliceSpend(purchaseCampaigns, g.cur.spend)}
                      currency={cur}
                      status={statusOf(purchaseRows)}
                      warnCount={warnCountOf(purchaseRows)}
                      compareNote={compareOn ? compareNote : ""}
                      onWarnClick={openHierarchy}
                    />,
                    <GoalSummaryCard
                      key="sales-lead"
                      goal="sales"
                      label="Dönüşüm (lead)"
                      primaryLabel="Lead maliyeti"
                      primaryValue={
                        <BeforeAfter prev={null} cur={leadMetrics.cpa} format={money} tone="cost" />
                      }
                      spend={salesSliceSpend(leadSalesCampaigns, g.cur.spend)}
                      currency={cur}
                      status={statusOf(leadRows)}
                      warnCount={warnCountOf(leadRows)}
                      compareNote={compareOn ? compareNote : ""}
                      onWarnClick={openHierarchy}
                    />,
                  ];
                }
                const primary = goalPrimary(g);
                const rows = [...snapshot.campaigns, ...snapshot.adsets, ...snapshot.ads].filter(
                  (r) => r.goal === g.goal,
                );
                return [
                  <GoalSummaryCard
                    key={g.goal}
                    goal={g.goal}
                    label={label(g.goal)}
                    primaryLabel={primary.label}
                    primaryValue={primary.value}
                    spend={g.cur.spend}
                    currency={cur}
                    status={goalStatus(g)}
                    warnCount={warnCountOf(rows)}
                    compareNote={compareOn ? compareNote : ""}
                    onWarnClick={openHierarchy}
                  />,
                ];
              })}
            </div>
          </section>

          <Tabs
            tabs={[
              { id: "creatives" as const, label: "Kreatif analiz" },
              { id: "hierarchy" as const, label: "Kampanya → set → reklam" },
            ]}
            active={panelTab}
            onChange={setPanelTab}
          />

          {panelTab === "creatives" ? (
            <CreativeAnalysis
              rows={(activeFilter === "all"
                ? snapshot.ads
                : snapshot.ads.filter((c) => c.goal === activeFilter)
              ).map((a) => ({
                id: a.id,
                name: a.name,
                format: a.format,
                destination: a.destination,
                totals: a.totals,
                thumbnailUrl: a.thumbnailUrl,
                parent: a.parent,
                topAudience: a.topAudience,
                changeWindow: a.changeWindow,
                resultKind: a.goal === "sales" && rowIsPurchase(a) ? ("ecommerce" as const) : kind,
                goal: a.goal,
              }))}
              kind={kind}
              currency={cur}
              minSpend={brand.minSpend}
              platform="meta"
              winners={winners}
            />
          ) : (
          <>
          <ControlHierarchy
            campaigns={
              activeFilter === "all"
                ? snapshot.campaigns
                : snapshot.campaigns.filter((c) => c.goal === activeFilter)
            }
            adsets={
              activeFilter === "all"
                ? snapshot.adsets
                : snapshot.adsets.filter((c) => c.goal === activeFilter)
            }
            ads={
              activeFilter === "all"
                ? snapshot.ads
                : snapshot.ads.filter((c) => c.goal === activeFilter)
            }
            kind={kind}
            currency={cur}
          />

          {/* Detay: yalnız reklamlar — kitle her kartın içinde */}
          <div id="control-ads-detail" className="space-y-4 scroll-mt-24">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900">Reklamlar</h3>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Kitle (yaş · cinsiyet · yerleşim · cihaz) her reklam kartında
              </p>
            </div>
            {levelSections(snapshot.ads, "ad")}
          </div>
          </>
          )}

          {/* Grafikler — isteğe bağlı, aşağıda */}
          <details className="rounded-2xl border border-zinc-200 bg-white open:pb-4">
            <summary className="cursor-pointer px-5 py-3.5 text-sm font-semibold text-zinc-900 [&::-webkit-details-marker]:hidden">
              Günlük gidişat ve huni
              <span className="ml-2 font-normal text-zinc-400">grafikleri aç</span>
            </summary>
            <div className="space-y-4 border-t border-zinc-100 px-4 pt-4 sm:px-5">
              <div className="grid gap-4 xl:grid-cols-2">
                <CompareTrendChart
                  title={activeFilter === "all" ? "Günlük harcama" : `${label(activeFilter)} — harcama`}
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
                <Card title="Satış hunisi" note="Yalnızca satış hedefli · ⚠ zayıf geçiş eşiğinin altı">
                  <Funnel steps={funnelSteps} />
                </Card>
              ) : null}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
