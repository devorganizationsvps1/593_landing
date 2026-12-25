"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { ChevronRight, Filter, Layers, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MetaMark } from "@/components/panel/ds/BrandMarks";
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
  emptyTotals,
  goalLabel,
  metricsOf,
  THRESHOLDS,
  type AdGoal,
  type TenantKind,
} from "@/lib/panel/ads-control/core";
import { DECISION_LABEL, RULE_THRESHOLDS, type CampaignDecision } from "@/lib/panel/ads-control/rules";
import type {
  ControlDay,
  ControlGoalSummary,
  ControlRow,
  ControlSnapshot,
  DayTotals,
} from "@/lib/panel/ads-control/load";
import { buildMetaTree } from "@/lib/panel/ads-control/meta-tree";
import {
  ADS_LINE,
  ADS_THEME,
  Card,
  dash,
  Delta,
  DonutShare,
  Funnel,
  GOAL_COLOR,
  pct,
  Pills,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import {
  AdsHeader,
  BrandSelect,
  CountTabs,
  DecisionFilter,
  KpiPanel,
  comparePeriodNote,
  type KpiItem,
  metaAdsUrl,
} from "@/components/panel/ads-control/ControlUi";
import {
  ControlRowsCard,
  isOff,
  visitCost,
  warningCount,
} from "@/components/panel/ads-control/ControlHierarchy";
import { CreativeAnalysis } from "@/components/panel/ads-control/CreativeAnalysis";
import { toolChip } from "@/components/panel/ds/buttons";
import type { WinnerItem } from "@/lib/panel/ads-control/winners-memory";
import type { TopCreative } from "@/lib/panel/creative-archive";
import { TopCreatives } from "@/components/panel/ads-control/TopCreatives";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

const HEADER_MARK = (
  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-[#7C3AED]" aria-hidden>
    <MetaMark className="size-9 [&>path]:fill-white" />
  </span>
);

type GoalFilter = "all" | AdGoal;
type TabId = "campaigns" | "adsets" | "ads" | "creatives" | "top";

type SummaryPanel = {
  key: string;
  goal: AdGoal;
  kind: TenantKind;
  title: string;
  color: string;
  items: KpiItem[];
  rows: ControlRow[];
  share: number;
};

/** Kararlar aciliyet sırasıyla. */
const DECISION_ORDER: CampaignDecision[] = ["close", "fix", "scale", "keep", "wait"];
const SALES_LEAD_COLOR = "#4F46E5";

/** Hedef grubunun KPI kutuları — her hedef kendi metrikleriyle. */
function goalKpis(g: ControlGoalSummary, kind: TenantKind, cur: string): KpiItem[] {
  const { cur: t, prev: p, metrics: m, prevMetrics: pm } = g;
  const money = (n: number) => formatTry(n, cur);
  const unit = (n: number) => unitMoney(n, cur);
  const spend: KpiItem = {
    label: "Harcama",
    value: money(t.spend),
    delta: <Delta cur={t.spend} prev={p.spend} tone="spend" />,
  };
  if (g.goal === "sales") {
    const cpa: KpiItem = { label: "CPA", value: dash(m.cpa, unit), delta: <Delta cur={m.cpa} prev={pm.cpa} inverse /> };
    const conv: KpiItem = { label: kind === "ecommerce" ? "Satın alma" : "Dönüşüm", value: formatConv(t.conversions), delta: <Delta cur={t.conversions} prev={p.conversions} /> };
    const cvr: KpiItem = { label: "Dönüşüm oranı", value: pct(m.cvr), delta: <Delta cur={m.cvr} prev={pm.cvr} />, hint: "dönüşüm / bağlantı tıklaması" };
    if (kind === "ecommerce") {
      // Ciro yazılmamışsa ROAS yoktur; ana KPI satın alma maliyetine döner.
      const buyCost = (x: typeof t) => (x.purchases > 0 ? x.spend / x.purchases : null);
      if (m.roas == null && t.purchases > 0) {
        return [
          spend,
          { label: "Satın alma maliyeti", value: dash(buyCost(t), unit), delta: <Delta cur={buyCost(t)} prev={buyCost(p)} inverse /> },
          conv,
          cvr,
        ];
      }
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
      { ...cpa, label: "Lead maliyeti" },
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
        hint: "anlık form ve site lead'i",
      },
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
  topCreatives = [],
}: {
  snapshot: ControlSnapshot;
  rangeLabel: string;
  winners?: WinnerItem[];
  topCreatives?: TopCreative[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const compareOn = sp.get("compare") !== "0";
  const [tab, setTab] = useState<TabId>("campaigns");
  const [decisionFilter, setDecisionFilter] = useState<CampaignDecision | "all">("all");
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");
  /** Seçili kampanya ya da set: alt sekmeler yalnızca onun içini gösterir. */
  const [scope, setScope] = useState<{ level: "campaign" | "adset"; id: string } | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const { brand, summary } = snapshot;
  const tree = useMemo(
    () => buildMetaTree(snapshot.campaigns, snapshot.adsets, snapshot.ads),
    [snapshot.campaigns, snapshot.adsets, snapshot.ads],
  );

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
      <div className="space-y-6" style={ADS_THEME.meta}>
        <AdsHeader mark={HEADER_MARK} title="Meta Ads" />
        <EmptyState title="Meta verisi yok" description="Bağlı Meta reklam hesabı olan marka bulunamadı." />
      </div>
    );
  }

  const kind = brand.kind;
  const cur = brand.currency;
  // Satış hedefi setlerin amacına göre okunur: satın alma ayrı, lead (mesaj / form / site) ayrı.
  const salesKinds = (["ecommerce", "lead"] as const).filter((k) => snapshot.sales[k].cur.spend > 0);
  const salesAreMixed = salesKinds.length > 1;
  const label = (g: AdGoal) =>
    g === "sales" && salesAreMixed ? "Satış ve lead" : goalLabel(g, g === "sales" ? (salesKinds[0] ?? kind) : kind);
  const inPanel = (g: AdGoal, k: TenantKind) => (r: ControlRow) => r.goal === g && (g !== "sales" || r.resultKind === k);
  const presentGoals = snapshot.goals.map((g) => g.goal);
  const activeFilter: GoalFilter = goalFilter !== "all" && !presentGoals.includes(goalFilter) ? "all" : goalFilter;
  const visibleGoals = snapshot.goals.filter((g) => activeFilter === "all" || g.goal === activeFilter);
  const visibleKeys = visibleGoals.map((g) => g.goal);
  const anyInferred = [...snapshot.campaigns, ...snapshot.adsets].some((r) => r.structure.inferred);

  const spend = series(snapshot.daily, snapshot.prevDaily, visibleKeys, (d) => d.spend);
  type OutcomeChart = { key: string; color: string; title: string; format: VizFormat } & ReturnType<typeof series>;
  const outcomes = visibleGoals
    .filter((g) => g.goal !== "other")
    .flatMap((g): OutcomeChart[] => {
      if (g.goal === "sales") {
        return salesKinds.map((k) => {
          // Ciro gelmeyen markada satın alma adedi çizilir.
          const useValue = k === "ecommerce" && snapshot.sales.ecommerce.cur.convValue > 0;
          const pick = (d: DayTotals) => (useValue ? d.convValue : k === "lead" ? d.leads : d.conversions - d.leads);
          const title = useValue ? "Günlük ciro (dönüşüm değeri)" : k === "lead" ? "Günlük dönüşüm" : "Günlük satın alma";
          const format: VizFormat = useValue ? "money" : "count1";
          return {
            key: `sales-${k}`,
            color: k === "lead" && salesAreMixed ? SALES_LEAD_COLOR : GOAL_COLOR.sales,
            title: `${goalLabel("sales", k)}: ${title}`,
            format,
            ...series(snapshot.daily, snapshot.prevDaily, ["sales"], pick),
          };
        });
      }
      const useLpv = g.goal === "traffic" && g.cur.lpv > 0;
      const title =
        g.goal === "profile"
          ? "Günlük Instagram ziyareti"
          : useLpv
            ? "Günlük web sayfa ziyareti (LPV)"
            : "Günlük web bağlantı tıklaması";
      const format: VizFormat = "count";
      return [
        {
          key: g.goal,
          color: GOAL_COLOR[g.goal],
          title: `${label(g.goal)}: ${title}`,
          format,
          ...series(snapshot.daily, snapshot.prevDaily, [g.goal], (d) => (useLpv ? d.lpv : d.linkClicks)),
        },
      ];
    });

  // Huni yalnızca satın alma setlerinden: mesaj / form trafiği siteye gitmez.
  const buy = snapshot.sales.ecommerce.cur;
  const buyRates = metricsOf(buy);
  const funnelSteps =
    visibleKeys.includes("sales") && buy.linkClicks > 0
      ? [
          { key: "click", label: "Bağlantı tıklaması", value: buy.linkClicks, rate: null },
          { key: "lpv", label: "Sayfa ziyareti (LPV)", value: buy.lpv, rate: buyRates.lpvRate, weak: RULE_THRESHOLDS.lpvRateWeak },
          { key: "atc", label: "Sepete ekleme", value: buy.addToCart, rate: buyRates.atcRate, weak: RULE_THRESHOLDS.atcRateWeak },
          { key: "ic", label: "Ödeme başlatma", value: buy.checkout, rate: buyRates.icRate, weak: RULE_THRESHOLDS.icRateWeak },
          { key: "buy", label: "Satın alma", value: buy.purchases, rate: buyRates.buyRate, weak: RULE_THRESHOLDS.buyRateWeak },
        ]
      : null;

  const scopeSet = scope?.level === "adset" ? snapshot.adsets.find((x) => x.id === scope.id) : undefined;
  const scopeCampaign = scope
    ? snapshot.campaigns.find((c) =>
        scope.level === "campaign" ? c.id === scope.id : (tree.setsOf.get(c.id) ?? []).some((x) => x.id === scope.id),
      )
    : undefined;
  // Marka ya da dönem değişince kaybolan seçim yok sayılır.
  const activeScope = scope?.level === "adset" ? (scopeSet ? scope : null) : scopeCampaign ? scope : null;
  const scopedSetIds = activeScope
    ? new Set(activeScope.level === "adset" ? [activeScope.id] : (tree.setsOf.get(activeScope.id) ?? []).map((x) => x.id))
    : null;
  const scopedAdIds = scopedSetIds
    ? new Set([...scopedSetIds].flatMap((id) => (tree.adsOf.get(id) ?? []).map((x) => x.id)))
    : null;
  const within = <R extends ControlRow>(rows: R[], ids: Set<string> | null) => (ids ? rows.filter((x) => ids.has(x.id)) : rows);

  function drill(level: "campaign" | "adset", id: string) {
    setScope({ level, id });
    setTab(level === "campaign" ? "adsets" : "ads");
    setGoalFilter("all");
    setOnlyWarnings(false);
    setOnlyChanged(false);
    tabsRef.current?.scrollIntoView({ block: "start" });
  }

  const inGoal = <R extends ControlRow>(rows: R[]) => rows.filter((x) => activeFilter === "all" || x.goal === activeFilter);
  /** Filtre yalnızca satırın kendi uyarısına bakar; üstteki "Uyarılı" sayılarıyla aynı kural. */
  const inWarnings = <R extends ControlRow>(rows: R[]) =>
    onlyWarnings ? rows.filter((x) => !isOff(x) && warningCount(x) > 0) : rows;

  // Karar sayıları karar filtresinden önce hesaplanır: seçim diğer düğmeleri silmesin.
  // Zaten kapalı kampanya için karar sayılmaz.
  const scopedCampaigns = inWarnings(inGoal(snapshot.campaigns));
  const decisions = DECISION_ORDER.map((d) => {
    const rows = scopedCampaigns.filter((c) => c.decision === d && !isOff(c));
    return { id: d, count: rows.length, cost: rows.reduce((s, x) => s + x.totals.spend, 0) };
  }).filter((d) => d.count > 0);
  const decision = decisions.some((d) => d.id === decisionFilter) ? decisionFilter : "all";

  const LEVELS = {
    campaigns: {
      level: "campaign" as const,
      all: snapshot.campaigns as ControlRow[],
      rows: scopedCampaigns.filter((c) => decision === "all" || (c.decision === decision && !isOff(c))) as ControlRow[],
    },
    adsets: { level: "adset" as const, all: snapshot.adsets, rows: inWarnings(within(inGoal(snapshot.adsets), activeScope?.level === "campaign" ? scopedSetIds : null)) },
    ads: { level: "ad" as const, all: snapshot.ads as ControlRow[], rows: (inWarnings(within(inGoal(snapshot.ads), scopedAdIds)) as typeof snapshot.ads).filter((x) => !onlyChanged || x.creativeHistory.length > 0) as ControlRow[] },
  };

  /** Görünür her hedef ayrı kart; satış hedefinde satın alma ve lead satırları ayrılır. */
  const levelCards = (id: keyof typeof LEVELS) => {
    const { level, all, rows } = LEVELS[id];
    const cards = visibleGoals.flatMap((g) => {
      const kinds: TenantKind[] = g.goal === "sales" ? ["ecommerce", "lead"] : [kind];
      return kinds.flatMap((k) => {
        const mine = inPanel(g.goal, k);
        const list = rows.filter(mine).sort((a, b) => b.totals.spend - a.totals.spend);
        if (list.length === 0) return [];
        return [
          <ControlRowsCard
            key={`${id}-${g.goal}-${k}-${activeScope?.id ?? "all"}`}
            title={g.goal === "sales" ? goalLabel("sales", k) : label(g.goal)}
            rows={list}
            level={level}
            spendTotal={all.filter(mine).reduce((s, x) => s + x.totals.spend, 0)}
            tree={tree}
            scope={level === "campaign" ? null : level === "adset" && activeScope?.level === "adset" ? null : (activeScope?.level ?? null)}
            onDrill={drill}
            campaigns={snapshot.campaigns}
            currency={cur}
            metaAccountId={brand.metaAccountId}
            endDate={snapshot.endDate}
          />,
        ];
      });
    });
    return cards.length > 0 ? (
      cards
    ) : (
      <p className="rounded-2xl border border-zinc-200 bg-white px-5 py-4 text-sm text-zinc-500">
        {id === "ads" && onlyChanged ? "Bu filtrede kreatifi değişen reklam yok." : onlyWarnings ? "Bu filtrede uyarılı satır yok." : "Bu dönemde satır yok."}
      </p>
    );
  };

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

  const none = emptyTotals();
  const noMetrics = metricsOf(none);
  const shareOf = (n: number) => (spendTotal > 0 ? (n / spendTotal) * 100 : 0);
  /** Özet şeritleri: satış hedefi satın alma ve lead olarak ayrı okunur. */
  const panels = visibleGoals.flatMap((g): SummaryPanel[] => {
    const slices =
      g.goal === "sales"
        ? salesKinds.map((k) => ({
            k: k as TenantKind,
            title: goalLabel("sales", k),
            color: k === "lead" && salesAreMixed ? SALES_LEAD_COLOR : GOAL_COLOR.sales,
            ...snapshot.sales[k],
          }))
        : [{ k: kind, title: label(g.goal), color: GOAL_COLOR[g.goal], cur: g.cur, prev: g.prev }];
    return slices.map(({ k, title, color, cur: t, prev }) => {
      const shown: ControlGoalSummary = {
        ...g,
        cur: t,
        prev: compareOn ? prev : none,
        metrics: metricsOf(t),
        prevMetrics: compareOn ? metricsOf(prev) : noMetrics,
      };
      return {
        key: `${g.goal}-${k}`,
        goal: g.goal,
        kind: k,
        title,
        color,
        items: goalKpis(shown, k, cur),
        rows: snapshot.campaigns.filter(inPanel(g.goal, k)),
        share: shareOf(t.spend),
      };
    });
  });

  const barSegments = snapshot.goals.flatMap((g) =>
    g.goal === "sales"
      ? salesKinds.map((k) => ({
          key: salesAreMixed ? `sales-${k}` : "sales",
          label: goalLabel("sales", k),
          value: snapshot.sales[k].cur.spend,
          color: k === "lead" && salesAreMixed ? SALES_LEAD_COLOR : GOAL_COLOR.sales,
        }))
      : [{ key: g.goal as string, label: label(g.goal), value: g.cur.spend, color: GOAL_COLOR[g.goal] }],
  );

  return (
    <div className="space-y-6" style={ADS_THEME.meta}>
      <header className="space-y-4">
        <AdsHeader mark={HEADER_MARK} title="Meta Ads" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandSelect value={brand.slug} options={snapshot.brands} onChange={pickBrand} />
            <Suspense fallback={null}>
              <PeriodFilterBar defaultCompare boxed />
            </Suspense>
            <button
              type="button"
              aria-pressed={snapshot.endClamped}
              onClick={() => setExcludeToday(!snapshot.endClamped)}
              className={toolChip(snapshot.endClamped)}
            >
              Bugünü hariç tut
            </button>
          </div>
          <SyncButton provider="meta" tenantSlug={brand.slug} compact label="Veriyi çek" caption={syncCaption} />
        </div>
        <p className="text-xs text-zinc-600">
          {rangeLabel}
          {snapshot.endClamped ? " · bugün hariç" : " · bugün dahil"}
          {compareOn ? ` · ${compareNote}` : ""}
        </p>
      </header>

      {anyInferred ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Bazı setlerin yapısı henüz senkron değil (tahmin). Veriyi çekince netleşir.
        </p>
      ) : null}

      {snapshot.goals.length === 0 ? (
        <EmptyState title="Bu dönemde harcama yok" description="Seçilen dönemde bu markanın Meta harcaması bulunmuyor." />
      ) : (
        <>
          <section aria-label="Dönem özeti" className="space-y-6">
            {barSegments.length > 1 ? (
              <Card
                title="Hedef bazlı bütçe dağılımı"
                icon={Layers}
                right={
                  snapshot.goals.length > 1 ? (
                    <Pills
                      ariaLabel="Hedef filtresi"
                      active={activeFilter}
                      onChange={setGoalFilter}
                      options={[
                        { id: "all" as GoalFilter, label: "Tüm hedefler" },
                        ...snapshot.goals.map((g) => ({ id: g.goal as GoalFilter, label: label(g.goal), color: GOAL_COLOR[g.goal] })),
                      ]}
                    />
                  ) : null
                }
              >
                <DonutShare
                  ariaLabel="Harcamanın hedeflere dağılımı"
                  format={(v) => formatTry(v, cur)}
                  activeKey={activeFilter}
                  segments={barSegments}
                  total={formatTry(spendTotal, cur)}
                  totalLabel="Toplam harcama"
                />
              </Card>
            ) : null}
            <div className="space-y-6">
              {panels.map((p) => {
                const sets = snapshot.adsets.filter(inPanel(p.goal, p.kind));
                const ads = snapshot.ads.filter(inPanel(p.goal, p.kind));
                const warned = ([["campaigns", "kampanya", p.rows], ["adsets", "set", sets], ["ads", "reklam", ads]] as const)
                  .map(([id, noun, rows]) => ({ id, noun, n: rows.filter((x) => !isOff(x) && warningCount(x) > 0).length }))
                  .filter((x) => x.n > 0);
                return (
                  <KpiPanel
                    key={p.key}
                    label={p.title}
                    sub={`${p.rows.length} kampanya · harcamanın %${formatNumber(p.share, 0)}`}
                    color={p.color}
                    items={p.items}
                    warnLabel={warned.length > 0 ? `Uyarılı: ${warned.map((x) => `${x.n} ${x.noun}`).join(", ")}` : null}
                    emptyLabel="Uyarı yok"
                    onWarnClick={() => {
                      // Uyarısı olan ilk seviye açılır.
                      setTab(warned[0]?.id ?? "campaigns");
                      setScope(null);
                      setGoalFilter(p.goal);
                      setDecisionFilter("all");
                      setOnlyChanged(false);
                      setOnlyWarnings(true);
                    }}
                  />
                );
              })}
            </div>
          </section>

          <div ref={tabsRef} className="scroll-mt-20">
            <CountTabs
              idPrefix="meta"
              active={tab}
              onChange={(id) => {
                setTab(id);
                if (id === "campaigns" || id === "creatives" || id === "top") setScope(null);
              }}
              tabs={[
                { id: "campaigns" as TabId, label: "Kampanyalar", count: inGoal(snapshot.campaigns).length },
                { id: "adsets" as TabId, label: "Reklam setleri", count: within(inGoal(snapshot.adsets), activeScope?.level === "campaign" ? scopedSetIds : null).length },
                { id: "ads" as TabId, label: "Reklamlar", count: within(inGoal(snapshot.ads), scopedAdIds).length },
                { id: "creatives" as TabId, label: "Kreatif analiz" },
                { id: "top" as TabId, label: "En iyiler (90 gün)", count: topCreatives.length },
              ]}
            />
          </div>

          <div role="tabpanel" id="meta-panel" aria-labelledby={`meta-tab-${tab}`} className="space-y-4">
            {tab === "top" ? (
              <TopCreatives
                key={brand.slug}
                brand={brand.slug}
                accountId={brand.metaAccountId}
                items={topCreatives}
                kind={kind}
                currency={cur}
              />
            ) : tab === "creatives" ? (
              <CreativeAnalysis
                rows={inGoal(snapshot.ads).map((a) => ({
                  id: a.id,
                  name: a.name,
                  format: a.format,
                  destination: a.destination,
                  totals: a.totals,
                  thumbnailUrl: a.thumbnailUrl,
                  parent: a.parent,
                  permalinkUrl: a.permalinkUrl,
                  adsManagerUrl: metaAdsUrl({ accountId: brand.metaAccountId, level: "ad", entityId: a.id }),
                  topAudience: a.topAudience,
                  changeWindow: a.changeWindow,
                  resultKind: a.resultKind,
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
                {activeScope && scopeCampaign ? (
                  <nav aria-label="Seçili üst seviye" className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm">
                    <button type="button" onClick={() => { setScope(null); setTab("campaigns"); }} className="text-[var(--ads-accent)] hover:underline">
                      Kampanyalar
                    </button>
                    <ChevronRight className="size-4 text-zinc-400" aria-hidden />
                    {scopeSet ? (
                      <>
                        <button type="button" onClick={() => drill("campaign", scopeCampaign.id)} className="text-left text-[var(--ads-accent)] [overflow-wrap:anywhere] hover:underline">
                          {scopeCampaign.name}
                        </button>
                        <ChevronRight className="size-4 text-zinc-400" aria-hidden />
                      </>
                    ) : null}
                    <span className="font-semibold text-zinc-900 [overflow-wrap:anywhere]">{(scopeSet ?? scopeCampaign).name}</span>
                    <button type="button" onClick={() => setScope(null)} className={`${toolChip()} ml-2`}>
                      <X className="size-3.5" aria-hidden />
                      Seçimi kaldır
                    </button>
                  </nav>
                ) : null}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button
                    type="button"
                    aria-pressed={onlyWarnings}
                    onClick={() => setOnlyWarnings((v) => !v)}
                    className={toolChip(onlyWarnings, "amber")}
                  >
                    Yalnızca uyarılı
                  </button>
                  {tab === "ads" ? (
                    <button
                      type="button"
                      aria-pressed={onlyChanged}
                      onClick={() => setOnlyChanged((v) => !v)}
                      className={toolChip(onlyChanged)}
                    >
                      Kreatifi değişenler
                    </button>
                  ) : null}
                  {tab === "campaigns" ? (
                    <DecisionFilter
                      items={decisions}
                      labels={DECISION_LABEL}
                      active={decision}
                      onChange={setDecisionFilter}
                      format={(n) => formatTry(n, cur)}
                    />
                  ) : null}
                </div>
                {levelCards(tab)}
              </>
            )}
          </div>

          <div className="grid gap-4 xl:grid-cols-2 xl:[&>*:last-child:nth-child(odd)]:col-span-2">
            <CompareTrendChart
              color={ADS_LINE.meta}
              title={activeFilter === "all" ? "Günlük harcama" : `${label(activeFilter)} · harcama`}
              data={spend.points}
              format="money"
              currency={cur}
              total={spend.total}
              delta={deltaPct(spend.total, spend.prevTotal)}
              variant="light"
            />
            {outcomes.map((o) => (
              <CompareBarChart
                key={o.key}
                title={o.title}
                data={o.points}
                format={o.format}
                currency={cur}
                total={o.total}
                delta={deltaPct(o.total, o.prevTotal)}
                variant="light"
                color={o.color}
              />
            ))}
          </div>
          {funnelSteps ? (
            <Card title="Satış hunisi" icon={Filter} note="Yalnızca satın alma hedefli setler · ⚠ zayıf geçiş eşiğinin altı">
              <Funnel steps={funnelSteps} />
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
