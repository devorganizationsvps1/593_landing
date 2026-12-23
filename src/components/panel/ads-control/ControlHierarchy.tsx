"use client";

/**
 * Meta kontrol tabloları: her sekme tek seviye gösterir (kampanya, set ya da reklam).
 * Satır yalnızca kendi rakamını ve teşhis sayısını yazar; ayrıntı tıklayınca açılır.
 * Alt seviyeye "4 set" bağlantısıyla geçilir.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Folder, LayoutGrid } from "lucide-react";
import { Card, dash, Delta, pct, unitMoney } from "@/components/panel/ads-control/ControlParts";
import {
  DECISION_CLASS,
  FindingBlock,
  dashOr,
  metaAdsUrl,
} from "@/components/panel/ads-control/ControlUi";
import { toolChip } from "@/components/panel/ds/buttons";
import { formatYmdTr } from "@/lib/date/tr";
import {
  CREATIVE_FORMAT_LABEL,
  DESTINATION_LABEL,
  destinationTypeLabel,
  objectiveLabel,
  optimizationLabel,
  readsAsPurchase,
  VERDICT_LABEL,
  type AdDestination,
  type AdGoal,
  type Metrics,
  type PurchaseRow,
  type TenantKind,
  type Verdict,
} from "@/lib/panel/ads-control/core";
import type { ControlRow, ControlTopAudience } from "@/lib/panel/ads-control/load";
import { groupByParent, type MetaTree } from "@/lib/panel/ads-control/meta-tree";
import { outcomeLabel, type OutcomeLabel } from "@/lib/panel/ads-control/outcome-label";
import { DECISION_LABEL, type CampaignDecision } from "@/lib/panel/ads-control/rules";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

export type MetaLevel = "campaign" | "adset" | "ad";
type Row = ControlRow & {
  decision?: CampaignDecision;
  decisionReason?: string;
  thumbnailUrl?: string | null;
};

const VERDICT_CLASS: Record<Verdict, string> = {
  good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  watch: "bg-amber-50 text-amber-900 ring-amber-200",
  bad: "bg-red-50 text-red-700 ring-red-200",
  insufficient: "bg-zinc-100 text-zinc-600 ring-zinc-200",
};

const isWarning = (f: { severity: string }) => f.severity === "critical" || f.severity === "warning";
export const warningCount = (r: ControlRow) => r.findings.filter(isWarning).length;

/** Meta effective_status → kısa TR etiket; ACTIVE/boş → null. */
function deliveryBadge(status: string | undefined): { label: string; warn?: boolean } | null {
  switch (status) {
    case "PAUSED":
      return { label: "Kapalı" };
    case "CAMPAIGN_PAUSED":
      return { label: "Kampanya kapalı" };
    case "ADSET_PAUSED":
      return { label: "Set kapalı" };
    case "DISAPPROVED":
      return { label: "Reddedildi", warn: true };
    case "PENDING_REVIEW":
    case "IN_PROCESS":
      return { label: "İncelemede", warn: true };
    case "WITH_ISSUES":
      return { label: "Sorunlu", warn: true };
    default:
      return null;
  }
}

export function asPurchaseRow(r: ControlRow): PurchaseRow {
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
export const visitCost = (m: Metrics) => m.cpLpv ?? m.linkCpc;

type Col = { head: string; cell: (r: ControlRow) => ReactNode };

/** Tablo sütunları hedefe göre: satış satırına ROAS/CPA, trafik satırına ziyaret maliyeti. */
function goalColumns(goal: AdGoal, kind: TenantKind, cur: string, destination: AdDestination): Col[] {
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
      head:
        destination === "messaging"
          ? "Mesaj"
          : destination === "form"
            ? "Form lead"
            : kind === "ecommerce"
              ? "Satın alma"
              : "Mesaj / Form",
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
    return kind === "ecommerce" && destination !== "messaging" && destination !== "form"
      ? [
          {
            head: "ROAS",
            cell: (r) => (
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


/** Satış satırı satın alma mı lead mi okunur (lead markada da satış kampanyası olabilir). */
export function rowKind(row: ControlRow, campaigns: readonly PurchaseRow[], tenantKind: TenantKind): TenantKind {
  if (tenantKind === "ecommerce" || row.goal !== "sales") return tenantKind;
  return readsAsPurchase(asPurchaseRow(row), campaigns) ? "ecommerce" : "lead";
}

/**
 * Sonuç maliyetinin önceki döneme farkı. Yalnızca gösterilen değerle aynı ölçüt
 * varsa yazılır; farklı tabandan hesaplanan değişim gösterilmez.
 */
function YieldDelta({ row, out }: { row: ControlRow; out: OutcomeLabel }) {
  const { metrics: m, prevMetrics: p } = row;
  if (!p || out.yieldSort == null) return null;
  const shown = Math.abs(out.yieldSort);
  const keys: Array<"roas" | "cpa" | "cpLpv" | "linkCpc" | "cpm"> =
    out.yieldSort < 0 ? ["roas"] : row.goal === "sales" ? ["cpa"] : row.goal === "other" ? ["cpm"] : ["cpLpv", "linkCpc"];
  const key = keys.find((k) => m[k] != null && Math.abs(m[k] - shown) <= shown * 0.005);
  return key ? <Delta cur={m[key]} prev={p[key]} inverse={key !== "roas"} /> : null;
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-zinc-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums text-zinc-900">{children}</dd>
    </div>
  );
}

function Audience({ audience }: { audience: ControlTopAudience }) {
  const { age, gender, placement, device } = audience.segments;
  const rows = [
    { label: "Yaş", text: audienceShareLine(age) },
    { label: "Cinsiyet", text: audienceShareLine(gender) },
    { label: "Yerleşim", text: audienceShareLine(placement, 2) },
    { label: "Cihaz", text: audienceShareLine(device, 2) },
  ].filter((r) => r.text);
  const shown = rows.length > 0 ? rows : audience.summary ? [{ label: "Kitle", text: audience.summary }] : [];
  if (shown.length === 0) return null;
  return (
    <div>
      <DetailTitle>Harcamanın gittiği kitle</DetailTitle>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((r) => (
          <Labelled key={r.label} label={r.label}>{r.text}</Labelled>
        ))}
      </dl>
    </div>
  );
}

const LEVEL_NAME: Record<MetaLevel, string> = { campaign: "Kampanya", adset: "Reklam seti", ad: "Reklam" };

/** Kapatılmış satır (kendisi ya da üstü). İncelemede / reddedilmiş olan kapalı sayılmaz. */
export function isOff(r: ControlRow): boolean {
  const badge = deliveryBadge(r.effectiveStatus);
  return badge != null && !badge.warn;
}

type Shared = {
  campaigns: readonly PurchaseRow[];
  kind: TenantKind;
  currency: string;
  metaAccountId: string | null;
  tree: MetaTree;
  /** Alt seviyeye geçiş: kampanyanın setleri, setin reklamları. */
  onDrill: (level: "campaign" | "adset", id: string) => void;
};

const CHANGE_LABEL = { creative: "Kreatif", structure: "Yapı", meta: "Güncelleme" } as const;

function DetailTitle({ count, children }: { count?: number; children: ReactNode }) {
  return (
    <h4 className="mb-2 text-sm font-semibold text-zinc-900">
      {children}
      {count ? <span className="ml-1.5 text-xs font-normal tabular-nums text-zinc-500">{count}</span> : null}
    </h4>
  );
}

/** Açılan bölüm: teşhisler, hedefe özel metrikler, yapı, kitle ve son değişiklik. */
function RowDetail({ row: r, level, shared }: { row: Row; level: MetaLevel; shared: Shared }) {
  const kind = rowKind(r, shared.campaigns, shared.kind);
  const url = metaAdsUrl({ accountId: shared.metaAccountId, level, entityId: r.id });
  const w = r.changeWindow;
  return (
    <div className="space-y-5">
      {r.decision ? (
        <p className="text-sm text-zinc-700">
          <span className="font-semibold text-zinc-900">Karar: {DECISION_LABEL[r.decision]}.</span> {r.decisionReason}
        </p>
      ) : null}
      <section>
        <DetailTitle count={warningCount(r)}>{LEVEL_NAME[level]} teşhisleri</DetailTitle>
        {warningCount(r) > 0 ? (
          <FindingBlock
            findings={r.findings}
            extrasOpts={{
              ctr: r.metrics.ctrEff,
              prevCtr: r.prevMetrics?.ctrEff ?? null,
              frequency: r.metrics.frequency,
              prevFrequency: r.prevMetrics?.frequency ?? null,
              cpm: r.metrics.cpm,
              prevCpm: r.prevMetrics?.cpm ?? null,
              remarketing: false,
            }}
          />
        ) : (
          <p className="text-sm text-zinc-600">
            {r.assessment.reasons.length > 0 ? r.assessment.reasons.join(" · ") : `Bu ${LEVEL_NAME[level].toLocaleLowerCase("tr")} için uyarı yok.`}
          </p>
        )}
      </section>
      <section>
        <DetailTitle>{LEVEL_NAME[level]} metrikleri</DetailTitle>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]">
          {goalColumns(r.goal, kind, shared.currency, r.destination).map((c) => (
            <Labelled key={c.head} label={c.head}>{c.cell(r)}</Labelled>
          ))}
          <Labelled label="Tıklama">{formatNumber(r.totals.clicks)}</Labelled>
          {r.totals.reach > 0 ? <Labelled label="Erişim">{formatNumber(r.totals.reach)}</Labelled> : null}
        </dl>
      </section>
      {r.topAudience ? <Audience audience={r.topAudience} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-zinc-600">
        <p>
          {structureText(r)}
          {w
            ? ` · Son değişiklik ${formatYmdTr(w.at)}${w.since ? "+" : ""} (${CHANGE_LABEL[w.kind]})`
            : " · Değişiklik tarihi yok"}
        </p>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0866FF] hover:underline"
          >
            Meta&apos;da aç
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
    </div>
  );
}

function LevelIcon({ level }: { level: "campaign" | "adset" }) {
  const Icon = level === "campaign" ? Folder : LayoutGrid;
  return <Icon className="size-4 shrink-0 text-zinc-500" strokeWidth={2} aria-hidden />;
}

function Thumb({ row }: { row: Row }) {
  return row.thumbnailUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={row.thumbnailUrl} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg bg-zinc-100 object-cover" />
  ) : (
    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-center text-[10px] text-zinc-500">
      {CREATIVE_FORMAT_LABEL[row.format]}
    </span>
  );
}

/** Geniş kartta tek satır tablo; dar kartta etiketli kutular. */
const GRID =
  "grid grid-cols-2 gap-x-4 gap-y-3 @4xl:grid-cols-[minmax(0,1fr)_5.5rem_6rem_6rem_7.5rem_6.5rem_5.5rem] @4xl:items-center @4xl:gap-x-3";

type Labels = { result: string | null; yield: string | null };

function TableHead({ level, labels }: { level: MetaLevel; labels: Labels }) {
  const right = "text-right";
  return (
    <div aria-hidden className={`${GRID} hidden border-b border-zinc-200 py-2.5 pl-5 pr-12 text-xs text-zinc-500 @4xl:grid`}>
      <span>{LEVEL_NAME[level]}</span>
      <span>{level === "campaign" ? "Karar" : "Durum"}</span>
      <span className={right}>Harcama</span>
      <span className={right}>{labels.result ?? "Sonuç"}</span>
      <span className={right}>{labels.yield ?? "Sonuç maliyeti"}</span>
      <span className={right}>CTR</span>
      <span className={right}>Teşhis</span>
    </div>
  );
}

function Figure({ label, pinned, children }: { label: string; /** Etiket geniş tabloda da yazılsın. */ pinned?: boolean; children: ReactNode }) {
  return (
    <div className="@4xl:text-right">
      <p className={`text-[11px] text-zinc-500 ${pinned ? "" : "@4xl:sr-only"}`}>{label}</p>
      <div className="text-sm font-semibold tabular-nums text-zinc-900">{children}</div>
    </div>
  );
}

function EntityRow({
  row: r,
  level,
  spendTotal,
  indent,
  labels,
  shared,
}: {
  row: Row;
  level: MetaLevel;
  /** Pay hesabının paydası: üst seviyenin harcaması. */
  spendTotal: number;
  /** Üstündeki grup başlığı sayısı kadar girinti. */
  indent: 0 | 1 | 2;
  labels: Labels;
  shared: Shared;
}) {
  const [open, setOpen] = useState(false);
  const { tree, currency } = shared;
  const kind = rowKind(r, shared.campaigns, shared.kind);
  const out = outcomeLabel(kind, r.destination, r.totals, currency, r.goal, r.structure.mixed);
  const badge = deliveryBadge(r.effectiveStatus);
  const off = isOff(r);
  const share = spendTotal > 0 ? (r.totals.spend / spendTotal) * 100 : 0;
  const detailId = `meta-${level}-${r.id}`;
  const warnings = warningCount(r);
  const critical = r.findings.some((f) => f.severity === "critical");

  const children: ControlRow[] =
    level === "campaign" ? (tree.setsOf.get(r.id) ?? []) : level === "adset" ? (tree.adsOf.get(r.id) ?? []) : [];
  const flagged = children.filter((x) => !isOff(x) && warningCount(x) > 0).length;
  const pad = ["pl-4 sm:pl-5", "pl-4 sm:pl-10", "pl-4 sm:pl-14"][indent];

  return (
    <li>
      <div
        className={`${GRID} relative py-3.5 pr-12 transition-colors hover:bg-zinc-50 ${pad} ${open ? "bg-zinc-50" : ""}`}
      >
        <div className="col-span-2 flex min-w-0 items-center gap-3 @4xl:col-span-1">
          {level === "ad" ? <Thumb row={r} /> : <LevelIcon level={level} />}
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={detailId}
              className={`block w-full text-left text-sm font-semibold [overflow-wrap:anywhere] after:absolute after:inset-0 ${off ? "text-zinc-500" : "text-zinc-900"}`}
            >
              {dashOr(r.name)}
            </button>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
              {level !== "ad" && children.length > 0 ? (
                <button
                  type="button"
                  onClick={() => shared.onDrill(level, r.id)}
                  className="relative z-10 -my-1 inline-flex items-center gap-0.5 py-1 font-medium text-[#0866FF] hover:underline"
                >
                  {children.length} {level === "campaign" ? "set" : "reklam"}
                  {flagged > 0 ? `, ${flagged} uyarılı` : ""}
                  <ChevronRight className="size-3.5" aria-hidden />
                </button>
              ) : null}
              {level === "ad" ? <span>{CREATIVE_FORMAT_LABEL[r.format]}</span> : null}
              {badge?.warn ? <span className="font-medium text-amber-800">{badge.label}</span> : null}
              {r.learning ? <span>Öğreniyor</span> : null}
            </div>
          </div>
        </div>
        <div>
          <span className="sr-only">{level === "campaign" ? "Karar: " : "Durum: "}</span>
          {off ? (
            <span className="text-xs text-zinc-500">{badge?.label}</span>
          ) : (
            <span
              className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ${r.decision ? DECISION_CLASS[r.decision] : VERDICT_CLASS[r.assessment.verdict]}`}
            >
              {r.decision ? DECISION_LABEL[r.decision] : VERDICT_LABEL[r.assessment.verdict]}
            </span>
          )}
        </div>
        <Figure label="Harcama">
          {formatTry(r.totals.spend, currency)}
          {share < 99.5 ? (
            <span className="block text-[11px] font-normal text-zinc-500">
              {level === "campaign" ? "toplamın" : level === "adset" ? "kampanyanın" : "setin"} %{formatNumber(share, 0)}
            </span>
          ) : null}
        </Figure>
        <Figure label={out.resultLabel} pinned={labels.result == null}>{out.resultValue}</Figure>
        <Figure label={out.yieldLabel} pinned={labels.yield == null}>
          <span className="whitespace-nowrap">
            {out.yieldValue}
            <YieldDelta row={r} out={out} />
          </span>
        </Figure>
        <Figure label="CTR">
          <span className="whitespace-nowrap">
            {pct(r.metrics.ctrEff)}
            <Delta cur={r.metrics.ctrEff} prev={r.prevMetrics?.ctrEff ?? null} />
          </span>
        </Figure>
        <div className="@4xl:text-right">
          <p className="text-[11px] text-zinc-500 @4xl:sr-only">Teşhis</p>
          {warnings > 0 ? (
            <span
              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${critical ? "bg-red-50 text-red-700" : "bg-amber-100 text-amber-900"}`}
            >
              {warnings} {critical ? "kritik" : "uyarı"}
            </span>
          ) : (
            <span className="text-xs text-zinc-500">Yok</span>
          )}
        </div>
        <ChevronDown
          aria-hidden
          strokeWidth={2}
          className={`absolute right-4 top-4 size-5 text-zinc-400 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </div>
      <div id={detailId} hidden={!open}>
        {open ? (
          <div className={`border-t border-zinc-100 bg-zinc-50 py-4 pr-4 sm:pr-5 ${pad}`}>
            <RowDetail row={r} level={level} shared={shared} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** Grup başlığı: setlerin üstünde kampanyası, reklamların üstünde kampanyası ve seti. */
function Band({ level, name, note }: { level: "campaign" | "adset"; name: string; note?: string }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-zinc-200 py-2.5 pr-4 text-sm sm:pr-5 ${level === "campaign" ? "bg-zinc-100 pl-4 sm:pl-5" : "bg-zinc-50 pl-4 sm:pl-10"}`}
    >
      <LevelIcon level={level} />
      <span className="text-xs text-zinc-600">{LEVEL_NAME[level]}</span>
      <span className="min-w-0 font-semibold text-zinc-900 [overflow-wrap:anywhere]">{name}</span>
      {note ? <span className="ml-auto text-xs tabular-nums text-zinc-600">{note}</span> : null}
    </div>
  );
}

const PAGE_ROWS = 20;

/** Bir hedefin tablosu. Kapalı satırlar düğmeyle açılır; hepsi kapalıysa doğrudan listelenir. */
export function ControlRowsCard({
  title,
  rows,
  level,
  spendTotal,
  scope,
  ...rest
}: Shared & {
  title: string;
  rows: Row[];
  level: MetaLevel;
  /** Filtreden bağımsız hedef harcaması. */
  spendTotal: number;
  /** Seçili üst satır; başlığı sayfada yazdığı için tabloda tekrar edilmez. */
  scope: "campaign" | "adset" | null;
}) {
  const [all, setAll] = useState(false);
  const [showOff, setShowOff] = useState(false);
  const { campaigns, kind, currency, metaAccountId, tree, onDrill } = rest;
  const shared: Shared = { campaigns, kind, currency, metaAccountId, tree, onDrill };
  const noun = level === "campaign" ? "kampanya" : level === "adset" ? "reklam seti" : "reklam";
  const spendOf = (list: Row[]) => list.reduce((n, r) => n + r.totals.spend, 0);

  const on = rows.filter((r) => !isOff(r));
  const offRows = on.length > 0 ? rows.filter(isOff) : [];
  const list = showOff || on.length === 0 ? rows : on;
  const groups = useMemo(
    () => (level === "campaign" ? null : groupByParent(list, level, tree, campaigns)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- list yalnızca rows ve showOff'tan türer
    [rows, showOff, level, tree, campaigns],
  );
  // Gruplar bölünmez: sınırı aşan ilk gruptan sonrası düğmeyle açılır.
  let listed = 0;
  const shownGroups = groups?.filter((g) => {
    if (!all && listed >= PAGE_ROWS) return false;
    listed += g.rows.length;
    return true;
  });
  const shown = all ? list : list.slice(0, PAGE_ROWS);
  const hidden = list.length - (groups ? listed : shown.length);

  // Sütun adı tüm satırlarda aynıysa başlıkta, değilse hücrede yazar.
  const outs = rows.map((r) =>
    outcomeLabel(rowKind(r, campaigns, kind), r.destination, r.totals, currency, r.goal, r.structure.mixed),
  );
  const same = (names: string[]) => (new Set(names).size === 1 ? names[0]! : null);
  const labels: Labels = { result: same(outs.map((o) => o.resultLabel)), yield: same(outs.map((o) => o.yieldLabel)) };
  const row = (r: Row, total: number, indent: 0 | 1 | 2) => (
    <EntityRow key={r.id} row={r} level={level} spendTotal={total} indent={indent} labels={labels} shared={shared} />
  );

  return (
    <Card
      title={title}
      right={
        <p className="text-xs tabular-nums text-zinc-500">
          {`${list.length} ${noun}${on.length === 0 ? ", hepsi kapalı" : ""}`} ·{" "}
          {formatTry(spendOf(list), currency)}
        </p>
      }
      flush
    >
      <div className="@container">
        <TableHead level={level} labels={labels} />
        {shownGroups ? (
          shownGroups.map((g, i) => {
            const newCampaign = level === "ad" && g.campaignName != null && g.campaignId !== shownGroups[i - 1]?.campaignId;
            const count = `${g.rows.length < g.total ? `${g.rows.length} / ${g.total}` : g.total} ${level === "adset" ? "set" : "reklam"} · ${formatTry(g.spend, currency)}`;
            const bands = level === "adset" ? (scope ? 0 : 1) : scope === "adset" ? 0 : scope === "campaign" ? 1 : 2;
            return (
              <section key={g.key} className="border-b border-zinc-200 last:border-b-0">
                {newCampaign && bands === 2 ? <Band level="campaign" name={g.campaignName!} /> : null}
                {bands > 0 ? <Band level={level === "adset" ? "campaign" : "adset"} name={g.name} note={count} /> : null}
                <ul className="divide-y divide-zinc-100">
                  {g.rows.map((r) => row(r, g.spend, level === "adset" ? (bands as 0 | 1) : bands > 0 ? 2 : 0))}
                </ul>
              </section>
            );
          })
        ) : (
          <ul className="divide-y divide-zinc-100">{shown.map((r) => row(r, spendTotal, 0))}</ul>
        )}
      </div>
      {hidden > 0 || offRows.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-2 border-t border-zinc-200 px-5 py-3">
          {hidden > 0 ? (
            <button type="button" onClick={() => setAll(true)} className={toolChip()}>
              Kalan {hidden} satırı göster
            </button>
          ) : null}
          {offRows.length > 0 ? (
            <button type="button" aria-pressed={showOff} onClick={() => setShowOff((v) => !v)} className={toolChip()}>
              {showOff
                ? "Kapalı olanları gizle"
                : `${offRows.length} kapalı ${noun} göster (${formatTry(spendOf(offRows), currency)})`}
            </button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
