"use client";

/**
 * Meta kontrol satırları: kampanya → set → reklam. Üç seviye aynı satır düzenini
 * kullanır; satır açılınca teşhis, metrikler, kitle ve alt seviye gelir.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Card, dash, Delta, pct, ShareMeter, unitMoney } from "@/components/panel/ads-control/ControlParts";
import {
  DECISION_CLASS,
  FindingBlock,
  SeverityLabel,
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
import type { ControlCreative, ControlRow, ControlTopAudience } from "@/lib/panel/ads-control/load";
import { groupByParent, type MetaTree, type ParentGroup } from "@/lib/panel/ads-control/meta-tree";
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

function LevelLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
      <dt className="text-xs font-semibold text-zinc-900">{label}</dt>
      <dd className="min-w-0 text-xs text-zinc-700">{children}</dd>
    </div>
  );
}

/** Alt seviyenin özeti: kaç satırda uyarı var ve hangileri. */
function ChildWarnings({ rows, noun }: { rows: ControlRow[]; noun: string }) {
  const flagged = rows.filter((x) => warningCount(x) > 0);
  if (rows.length === 0) return <span className="text-zinc-500">Veri yok</span>;
  if (flagged.length === 0) return <span className="text-zinc-500">Uyarı yok</span>;
  const names = flagged.slice(0, 2).map((x) => dashOr(x.name)).join(", ");
  return (
    <span className="line-clamp-2 [overflow-wrap:anywhere]">
      <span className="font-medium text-amber-900">
        {rows.length} {noun} içinde {flagged.length} uyarılı:
      </span>{" "}
      {names}
      {flagged.length > 2 ? ` ve ${flagged.length - 2} ${noun} daha` : ""}
    </span>
  );
}

/** Kapalı satırdaki teşhis özeti: her satır tek bir seviyeye aittir. */
function LevelSummary({
  row,
  level,
  sets,
  ads,
}: {
  row: Row;
  level: MetaLevel;
  sets: ControlRow[];
  ads: ControlRow[];
}) {
  const own = row.findings.filter(isWarning);
  const top = own.find((f) => f.severity === "critical") ?? own[0];
  const any = own.length > 0 || [...sets, ...ads].some((x) => warningCount(x) > 0);
  if (!any && level !== "campaign") return null;
  return (
    <dl
      aria-label="Teşhis özeti"
      className="divide-y divide-zinc-200/70 rounded-lg bg-zinc-50 ring-1 ring-zinc-200/70 lg:col-span-2"
    >
      <LevelLine label={LEVEL_NAME[level]}>
        {top ? (
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <SeverityLabel severity={top.severity} />
            {top.title}
            {own.length > 1 ? <span className="text-zinc-500">ve {own.length - 1} teşhis daha</span> : null}
          </span>
        ) : (
          <span className="text-zinc-500">Uyarı yok</span>
        )}
      </LevelLine>
      {level === "campaign" ? (
        <LevelLine label="Reklam setleri">
          <ChildWarnings rows={sets} noun="set" />
        </LevelLine>
      ) : null}
      {level !== "ad" ? (
        <LevelLine label="Reklamlar">
          <ChildWarnings rows={ads} noun="reklam" />
        </LevelLine>
      ) : null}
    </dl>
  );
}

type Shared = {
  campaigns: readonly PurchaseRow[];
  kind: TenantKind;
  currency: string;
  metaAccountId: string | null;
  tree: MetaTree;
  /** Pay çubuğunun rengi; özet şeridindeki renkle aynı. */
  color: string;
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

function Thumb({ row }: { row: Row }) {
  return row.thumbnailUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={row.thumbnailUrl} alt="" loading="lazy" className="h-20 w-16 shrink-0 rounded-lg bg-zinc-100 object-cover" />
  ) : (
    <span className="flex h-20 w-16 shrink-0 items-center justify-center rounded-lg bg-zinc-100 px-1 text-center text-[11px] text-zinc-500">
      {CREATIVE_FORMAT_LABEL[row.format]}
    </span>
  );
}

function EntityRow({
  row: r,
  level,
  spendTotal,
  shared,
}: {
  row: Row;
  level: MetaLevel;
  /** Pay hesabının paydası: üst seviyenin harcaması. */
  spendTotal: number;
  shared: Shared;
}) {
  const [open, setOpen] = useState(false);
  const { tree, currency } = shared;
  const kind = rowKind(r, shared.campaigns, shared.kind);
  const out = outcomeLabel(kind, r.destination, r.totals, currency, r.goal, r.structure.mixed);
  const off = deliveryBadge(r.effectiveStatus);
  const share = spendTotal > 0 ? (r.totals.spend / spendTotal) * 100 : 0;
  const detailId = `meta-${level}-${r.id}`;
  const sets = level === "campaign" ? (tree.setsOf.get(r.id) ?? []) : [];
  const ads: ControlCreative[] =
    level === "adset" ? (tree.adsOf.get(r.id) ?? []) : sets.flatMap((s) => tree.adsOf.get(s.id) ?? []);
  const contents =
    level === "campaign" ? `${sets.length} set, ${ads.length} reklam` : level === "adset" ? `${ads.length} reklam` : null;

  return (
    <li>
      <div className="relative grid gap-3 px-4 py-4 pr-12 transition-colors hover:bg-zinc-50 sm:px-5 sm:pr-14 lg:grid-cols-[minmax(0,1fr)_31rem] lg:gap-6">
        <div className="flex gap-3">
          {level === "ad" ? <Thumb row={r} /> : null}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-zinc-500">
              {[
                LEVEL_NAME[level],
                DESTINATION_LABEL[r.destination],
                level === "ad" ? CREATIVE_FORMAT_LABEL[r.format] : null,
                contents,
                r.learning ? "Öğreniyor" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={detailId}
              className="mt-0.5 block w-full text-left text-sm font-semibold text-zinc-900 [overflow-wrap:anywhere] after:absolute after:inset-0"
            >
              {dashOr(r.name)}
            </button>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600">
              <span
                className={`rounded-md px-2 py-0.5 font-semibold ring-1 ${r.decision ? DECISION_CLASS[r.decision] : VERDICT_CLASS[r.assessment.verdict]}`}
              >
                {r.decision ? `Karar: ${DECISION_LABEL[r.decision]}` : VERDICT_LABEL[r.assessment.verdict]}
              </span>
              {off ? (
                <span
                  className={`rounded-md px-2 py-0.5 font-medium ring-1 ${off.warn ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-white text-zinc-600 ring-zinc-300"}`}
                >
                  {off.label}
                </span>
              ) : null}
              {r.decisionReason ? <span>{r.decisionReason}</span> : null}
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:text-right">
          <div>
            <dt className="text-[11px] text-zinc-500">Harcama</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
              {formatTry(r.totals.spend, currency)}
              {share < 99.5 ? (
                <span className="flex lg:justify-end">
                  <ShareMeter share={share} color={shared.color} />
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">{out.resultLabel}</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">{out.resultValue}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">{out.yieldLabel}</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
              {out.yieldValue}
              <YieldDelta row={r} out={out} />
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">CTR</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
              {pct(r.metrics.ctrEff)}
              <Delta cur={r.metrics.ctrEff} prev={r.prevMetrics?.ctrEff ?? null} />
            </dd>
          </div>
        </dl>
        {open ? null : <LevelSummary row={r} level={level} sets={sets} ads={ads} />}
        <ChevronDown
          aria-hidden
          strokeWidth={2}
          className={`absolute right-4 top-4 size-5 text-zinc-400 transition-transform motion-reduce:transition-none sm:right-5 ${open ? "rotate-180" : ""}`}
        />
      </div>
      <div id={detailId} hidden={!open}>
        {open ? (
          <div className="space-y-5 border-t border-zinc-100 bg-zinc-50/70 px-3 py-4 sm:px-5">
            <RowDetail row={r} level={level} shared={shared} />
            {level === "campaign" ? (
              <Children title="Reklam setleri" empty="Bu kampanyada set verisi yok." rows={sets} level="adset" shared={shared} />
            ) : level === "adset" ? (
              <Children title="Reklamlar" empty="Bu sette reklam verisi yok." rows={ads} level="ad" shared={shared} />
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function Children({
  title,
  empty,
  rows,
  level,
  shared,
}: {
  title: string;
  empty: string;
  rows: Row[];
  level: MetaLevel;
  shared: Shared;
}) {
  if (rows.length === 0) return <p className="text-sm text-zinc-500">{empty}</p>;
  const total = rows.reduce((s, r) => s + r.totals.spend, 0);
  return (
    <section>
      <DetailTitle count={rows.length}>{title}</DetailTitle>
      <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
        {rows.map((r) => (
          <EntityRow key={r.id} row={r} level={level} spendTotal={total} shared={shared} />
        ))}
      </ul>
    </section>
  );
}

/** Grup başlığı: setlerde kampanya, reklamlarda set ve kampanyası. */
function GroupHeader({ group: g, level, currency }: { group: ParentGroup<Row>; level: "adset" | "ad"; currency: string }) {
  const noun = level === "adset" ? "set" : "reklam";
  const count = g.rows.length < g.total ? `${g.total} ${noun} içinden ${g.rows.length}` : `${g.total} ${noun}`;
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-zinc-200 bg-zinc-100/70 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <p className="text-xs text-zinc-600 [overflow-wrap:anywhere]">
          {level === "adset" ? "Kampanya" : g.campaignName ? `Kampanya: ${g.campaignName}` : "Reklam seti"}
        </p>
        <h4 className="text-sm font-semibold text-zinc-900 [overflow-wrap:anywhere]">
          {level === "ad" && g.campaignName ? `Reklam seti: ${g.name}` : g.name}
        </h4>
      </div>
      <p className="text-xs tabular-nums text-zinc-600">
        {count} · {formatTry(g.spend, currency)}
      </p>
    </header>
  );
}

const PAGE_ROWS = 20;

/** Bir hedefin satırları. Setler kampanyasının, reklamlar setinin başlığı altında listelenir. */
export function ControlRowsCard({
  title,
  rows,
  level,
  spendTotal,
  ...rest
}: Shared & {
  title: string;
  rows: Row[];
  level: MetaLevel;
  /** Filtreden bağımsız hedef harcaması. */
  spendTotal: number;
}) {
  const [all, setAll] = useState(false);
  const { campaigns, kind, currency, metaAccountId, tree, color } = rest;
  const shared = useMemo(
    () => ({ campaigns, kind, currency, metaAccountId, tree, color }),
    [campaigns, kind, currency, metaAccountId, tree, color],
  );
  const spend = rows.reduce((s, r) => s + r.totals.spend, 0);
  const groups = useMemo(
    () => (level === "campaign" ? null : groupByParent(rows, level, tree, campaigns)),
    [rows, level, tree, campaigns],
  );
  // Gruplar bölünmez: sınırı aşan ilk gruptan sonrası düğmeyle açılır.
  let listed = 0;
  const shownGroups = groups?.filter((g) => {
    if (!all && listed >= PAGE_ROWS) return false;
    listed += g.rows.length;
    return true;
  });
  const shown = all ? rows : rows.slice(0, PAGE_ROWS);
  const hidden = rows.length - (groups ? listed : shown.length);
  const noun = level === "campaign" ? "kampanya" : level === "adset" ? "reklam seti" : "reklam";
  return (
    <Card
      title={title}
      right={<p className="text-xs tabular-nums text-zinc-500">{`${rows.length} ${noun} · ${formatTry(spend, currency)}`}</p>}
      flush
    >
      {shownGroups && level !== "campaign" ? (
        <div className="divide-y divide-zinc-200">
          {shownGroups.map((g) => (
            <section key={g.key} aria-label={`${level === "adset" ? "Kampanya" : "Reklam seti"}: ${g.name}`}>
              <GroupHeader group={g} level={level} currency={currency} />
              <ul className="divide-y divide-zinc-100">
                {g.rows.map((r) => (
                  <EntityRow key={r.id} row={r} level={level} spendTotal={g.spend} shared={shared} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {shown.map((r) => (
            <EntityRow key={r.id} row={r} level={level} spendTotal={spendTotal} shared={shared} />
          ))}
        </ul>
      )}
      {hidden > 0 ? (
        <div className="border-t border-zinc-100 px-5 py-3 text-center">
          <button type="button" onClick={() => setAll(true)} className={toolChip()}>
            Kalan {hidden} satırı göster
          </button>
        </div>
      ) : null}
    </Card>
  );
}
