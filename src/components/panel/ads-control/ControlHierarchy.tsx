"use client";

/**
 * Meta kontrol tabloları: her sekme tek seviye gösterir (kampanya, set ya da reklam).
 * Satır yalnızca kendi rakamını ve teşhis sayısını yazar; ayrıntı tıklayınca açılır.
 * Alt seviyeye "4 set" bağlantısıyla geçilir.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, ExternalLink, FileText, Folder, Globe, Image as ImageIcon, LayoutGrid, Megaphone, MessageCircle } from "lucide-react";
import { SocialIcon } from "@/components/panel/ds/social-icons";
import { Card, dash, Delta, pct, STACK, unitMoney } from "@/components/panel/ads-control/ControlParts";
import {
  DECISION_CLASS,
  FindingBlock,
  WarnPill,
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
  VERDICT_LABEL,
  type AdDestination,
  type AdGoal,
  type Metrics,
  type TenantKind,
  type Verdict,
} from "@/lib/panel/ads-control/core";
import type { ControlRow, ControlTopAudience } from "@/lib/panel/ads-control/load";
import { CREATIVE_HISTORY_DAYS, daysSinceChange, type CreativeVersion } from "@/lib/panel/ads-control/creative-history";
import { groupByParent, type MetaTree } from "@/lib/panel/ads-control/meta-tree";
import { outcomeLabel, type OutcomeLabel } from "@/lib/panel/ads-control/outcome-label";
import { DECISION_LABEL, type CampaignDecision } from "@/lib/panel/ads-control/rules";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

export type MetaLevel = "campaign" | "adset" | "ad";
type Row = ControlRow & {
  decision?: CampaignDecision;
  decisionReason?: string;
  thumbnailUrl?: string | null;
  creativeHistory?: CreativeVersion[];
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

/** Setin götürdüğü yer; Meta tanımsız döndürdüyse kurgudan çıkarılan yönlendirme. */
function destinationText(r: ControlRow): string {
  const raw = destinationTypeLabel(r.structure.destinationType);
  return raw !== "–" ? raw : DESTINATION_LABEL[r.destination];
}

/** Hangi amaçla açıldı, neye optimize, nereye gidiyor. */
function purposeRows(r: ControlRow): Array<{ label: string; text: string }> {
  return [
    { label: "Kampanya hedefi", text: objectiveLabel(r.structure.objective) },
    { label: "Optimizasyon", text: optimizationLabel(r.structure.optimizationGoal) },
    { label: "Yönlendirme", text: destinationText(r) },
  ].map((x) => ({ ...x, text: x.text === "–" ? "Bilinmiyor" : x.text }));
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
              : destination === "website"
                ? "Site lead"
                : "Mesaj + form",
      cell: (r) => formatConv(r.totals.conversions),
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
  currency: string;
  metaAccountId: string | null;
  /** Dönemin son günü. */
  endDate: string;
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

/** İki sürümün sonuç maliyeti / getirisi aynı ölçüyle okunuyorsa farkı yazılır. */
function VersionYieldDelta({ cur, prev }: { cur: OutcomeLabel; prev: OutcomeLabel }) {
  if (cur.yieldSort == null || prev.yieldSort == null || cur.yieldLabel !== prev.yieldLabel) return null;
  return <Delta cur={Math.abs(cur.yieldSort)} prev={Math.abs(prev.yieldSort)} inverse={cur.yieldSort > 0} />;
}

/** Kreatif sürümleri: son değişiklikten beri performans, önceki sürümlerle yan yana. */
function CreativeHistory({ row: r, versions, shared }: { row: Row; versions: CreativeVersion[]; shared: Shared }) {
  const [now, before] = versions;
  if (!now?.from || !before) {
    return (
      <section>
        <DetailTitle>Kreatif değişiklikleri</DetailTitle>
        <p className="text-sm text-zinc-600">Takip başladığından beri kaydedilmiş kreatif değişikliği yok.</p>
      </section>
    );
  }
  const read = (v: CreativeVersion) => outcomeLabel(r.resultKind, r.destination, v.totals, shared.currency, r.goal);
  const perDay = (v: CreativeVersion) => (v.activeDays > 0 ? formatTry(v.totals.spend / v.activeDays, shared.currency) : "–");
  const head = read(now);
  const days = daysSinceChange(now, shared.endDate);
  const comparable = now.activeDays > 0 && before.activeDays > 0;
  const th = "px-3 py-2 text-right font-normal first:pl-4 last:pr-4";
  const td = "whitespace-nowrap px-3 py-2.5 text-right tabular-nums first:pl-4 last:pr-4";
  return (
    <section>
      <DetailTitle count={versions.length - 1}>Kreatif değişiklikleri</DetailTitle>
      <p className="mb-2 text-sm text-zinc-700">
        Son değişiklik <span className="font-semibold text-zinc-900">{formatYmdTr(now.from)}</span>
        {days && days > 1 ? `, üzerinden ${days - 1} gün geçti.` : ", dönemin son günü yapıldı."}
        {!comparable
          ? " Kıyas için iki sürümde de harcama olmalı."
          : now.early || before.early
            ? " Sürümlerden birinin verisi az, fark kesin sayılmaz."
            : ""}
      </p>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white" tabIndex={0} role="region" aria-label="Kreatif sürümleri">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="border-b border-zinc-200 text-xs text-zinc-500">
            <tr>
              <th scope="col" className="px-3 py-2 pl-4 text-left font-normal">Yayında olduğu dönem</th>
              <th scope="col" className={th}>Harcama</th>
              <th scope="col" className={th}>Günlük harcama</th>
              <th scope="col" className={th}>{head.resultLabel}</th>
              <th scope="col" className={th}>{head.yieldLabel}</th>
              <th scope="col" className={th}>CTR</th>
              <th scope="col" className={th}>Sıklık</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {versions.map((v, i) => {
              const out = read(v);
              const first = i === 0;
              return (
                <tr key={v.no} className={first ? "font-semibold text-zinc-900" : "text-zinc-700"}>
                  <th scope="row" className={`whitespace-nowrap py-2.5 pl-4 pr-3 text-left ${first ? "font-semibold" : "font-normal"}`}>
                    {v.from ? formatYmdTr(v.from) : "İlk kreatif"} – {v.to ? formatYmdTr(v.to) : "devam ediyor"}
                    <span className="block text-xs font-normal text-zinc-500">
                      {v.activeDays > 0 ? `${v.activeDays} gün harcama` : "harcama yok"}
                    </span>
                  </th>
                  <td className={td}>{formatTry(v.totals.spend, shared.currency)}</td>
                  <td className={td}>{perDay(v)}</td>
                  <td className={td}>{out.resultValue}</td>
                  <td className={td}>
                    {out.yieldLabel === head.yieldLabel ? out.yieldValue : `${out.yieldValue} (${out.yieldLabel})`}
                    {first && comparable ? <VersionYieldDelta cur={out} prev={read(before)} /> : null}
                  </td>
                  <td className={td}>
                    {pct(v.metrics.ctrEff)}
                    {first && comparable ? <Delta cur={v.metrics.ctrEff} prev={before.metrics.ctrEff} /> : null}
                  </td>
                  <td className={td}>
                    {dash(v.metrics.frequency, (n) => formatNumber(n, 2))}
                    {first && comparable ? <Delta cur={v.metrics.frequency} prev={before.metrics.frequency} inverse /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        Fark, bir önceki kreatife göre. Seçili dönemden bağımsız, son {CREATIVE_HISTORY_DAYS} gün okunur; değişiklik günü yeni kreatife yazılır.
      </p>
    </section>
  );
}

/** Açılan bölüm: teşhisler, hedefe özel metrikler, yapı, kitle ve son değişiklik. */
function RowDetail({ row: r, level, shared }: { row: Row; level: MetaLevel; shared: Shared }) {
  const url = metaAdsUrl({ accountId: shared.metaAccountId, level, entityId: r.id });
  const w = r.changeWindow;
  return (
    <div className="space-y-5">
      <section>
        <DetailTitle>
          {LEVEL_NAME[level]} amacı
          {r.structure.inferred ? <span className="ml-1.5 text-xs font-normal text-zinc-500">tahmin, Meta yapısı henüz gelmedi</span> : null}
        </DetailTitle>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
          {purposeRows(r).map((x) => (
            <Labelled key={x.label} label={x.label}>{x.text}</Labelled>
          ))}
        </dl>
        {r.structure.mixed ? (
          <p className="mt-2 text-xs text-zinc-600">
            Bu kampanyada farklı amaçlı setler var; metrikler en çok harcayan setin amacıyla okunur. Setleri ayrı ayrı inceleyin.
          </p>
        ) : null}
      </section>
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
          {goalColumns(r.goal, r.resultKind, shared.currency, r.destination).map((c) => (
            <Labelled key={c.head} label={c.head}>{c.cell(r)}</Labelled>
          ))}
          <Labelled label="Tıklama">{formatNumber(r.totals.clicks)}</Labelled>
          {r.totals.reach > 0 ? <Labelled label="Erişim">{formatNumber(r.totals.reach)}</Labelled> : null}
        </dl>
      </section>
      {level === "ad" && r.creativeHistory ? <CreativeHistory row={r} versions={r.creativeHistory} shared={shared} /> : null}
      {r.topAudience ? <Audience audience={r.topAudience} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-zinc-600">
        <p>
          {r.creativeHistory?.length
            ? null
            : w
            ? `Son değişiklik ${formatYmdTr(w.at)}${w.since ? "+" : ""} (${CHANGE_LABEL[w.kind]})`
            : "Değişiklik tarihi yok"}
        </p>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[var(--ads-accent)] hover:underline"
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

/** Kampanyanın götürdüğü yere göre simge kutusu. */
function DestinationTile({ row: r }: { row: Row }) {
  const base = "flex size-12 shrink-0 items-center justify-center rounded-xl";
  if (r.destination === "profile" && !r.structure.mixed) {
    return (
      <span className={`${base} bg-orange-50 text-orange-600`} aria-hidden>
        <SocialIcon platform="instagram" className="size-6" />
      </span>
    );
  }
  const Icon = r.structure.mixed
    ? Megaphone
    : r.destination === "messaging"
      ? MessageCircle
      : r.destination === "form"
        ? FileText
        : r.destination === "website"
          ? Globe
          : Megaphone;
  return (
    <span className={`${base} bg-[var(--ads-soft)] text-[var(--ads-accent)]`} aria-hidden>
      <Icon className="size-6" strokeWidth={1.9} />
    </span>
  );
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
  "grid grid-cols-2 gap-x-4 gap-y-3 @4xl:grid-cols-[minmax(0,1fr)_8.5rem_6rem_6rem_7rem_6rem_5.5rem] @4xl:items-center @4xl:gap-x-3";

type Labels = { result: string | null; yield: string | null };

function TableHead({ level, labels }: { level: MetaLevel; labels: Labels }) {
  const right = "text-right";
  return (
    <div aria-hidden className={`${GRID} hidden border-b border-zinc-200 bg-zinc-50 py-2.5 pl-5 pr-12 text-xs font-medium text-zinc-600 @4xl:grid`}>
      <span>{LEVEL_NAME[level]}</span>
      <span>Durum</span>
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
      <div className={`text-sm font-bold tabular-nums text-zinc-900 @4xl:items-end ${STACK}`}>{children}</div>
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
  const out = outcomeLabel(r.resultKind, r.destination, r.totals, currency, r.goal, r.structure.mixed);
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

  const subline = (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
              {level !== "ad" && children.length > 0 ? (
                <button
                  type="button"
                  onClick={() => shared.onDrill(level, r.id)}
                  className="relative z-10 -my-1 inline-flex items-center gap-0.5 py-1 font-medium text-[var(--ads-accent)] hover:underline"
                >
                  {children.length} {level === "campaign" ? "set" : "reklam"}
                  {flagged > 0 ? `, ${flagged} uyarılı` : ""}
                  <ChevronRight className="size-3.5" aria-hidden />
                </button>
              ) : null}
              <span>{r.structure.mixed ? "Karma yönlendirme" : destinationText(r)}</span>
              {level === "ad" ? <span>{CREATIVE_FORMAT_LABEL[r.format]}</span> : null}
              {r.creativeHistory?.[0]?.from ? <span>Kreatif {formatYmdTr(r.creativeHistory[0].from)} tarihinde değişti</span> : null}
              {badge?.warn ? <span className="font-medium text-amber-800">{badge.label}</span> : null}
              {r.learning ? <span>Öğreniyor</span> : null}
            </div>
  );
  const status = off ? (
            <span className="inline-flex whitespace-nowrap rounded-full bg-zinc-200/80 px-3 py-1 text-xs font-semibold text-zinc-700">{badge?.label}</span>
          ) : (
            <span
              className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ${r.decision ? DECISION_CLASS[r.decision] : VERDICT_CLASS[r.assessment.verdict]}`}
            >
              {r.decision ? DECISION_LABEL[r.decision] : VERDICT_LABEL[r.assessment.verdict]}
            </span>
          );
  const shareNote =
    share < 99.5 ? (
      <span className="block text-[11px] font-normal text-zinc-500">
        {level === "campaign" ? "toplamın" : level === "adset" ? "kampanyanın" : "setin"} %{formatNumber(share, 0)}
      </span>
    ) : null;
  const detail = (box: string) => (
    <div id={detailId} hidden={!open}>
      {open ? (
        <div className={`border-t border-zinc-100 bg-zinc-50 py-4 pr-4 sm:pr-5 ${box}`}>
          <RowDetail row={r} level={level} shared={shared} />
        </div>
      ) : null}
    </div>
  );

  if (level === "campaign") {
    const figures: Array<{ label: string; value: ReactNode }> = [
      { label: "Harcama", value: <>{formatTry(r.totals.spend, currency)}{shareNote}</> },
      { label: out.resultLabel, value: out.resultValue },
      { label: out.yieldLabel, value: <>{out.yieldValue}<YieldDelta row={r} out={out} /></> },
      { label: "CTR", value: <>{pct(r.metrics.ctrEff)}<Delta cur={r.metrics.ctrEff} prev={r.prevMetrics?.ctrEff ?? null} /></> },
    ];
    return (
      <li className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className={`relative p-4 transition-colors hover:bg-zinc-50/70 ${open ? "bg-zinc-50/70" : ""}`}>
          <div className="flex items-start gap-3.5 pr-8">
            <DestinationTile row={r} />
            <div className="flex-1">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-controls={detailId}
                className="block w-full text-left text-base font-bold tracking-tight text-zinc-900 [overflow-wrap:anywhere] after:absolute after:inset-0"
              >
                {dashOr(r.name)}
              </button>
              {subline}
            </div>
            <span className="shrink-0">
              <span className="sr-only">Karar: </span>
              {status}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 sm:gap-x-0 sm:divide-x sm:divide-zinc-200">
              {figures.map((x) => (
                <div key={x.label} className="sm:px-5 sm:first:pl-0">
                  <dt className="text-xs text-zinc-600">{x.label}</dt>
                  <dd className={`mt-0.5 text-base font-bold tabular-nums text-zinc-900 ${STACK}`}>{x.value}</dd>
                </div>
              ))}
            </dl>
            {warnings > 0 ? (
              <WarnPill critical={critical}>{warnings} {critical ? "kritik" : "uyarı"}</WarnPill>
            ) : (
              <span className="text-xs text-zinc-500">Teşhis yok</span>
            )}
          </div>
          <ChevronDown
            aria-hidden
            strokeWidth={2}
            className={`absolute right-4 top-5 size-5 text-zinc-400 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </div>
        {detail("pl-4 sm:pl-5")}
      </li>
    );
  }

  return (
    <li>
      <div
        className={`${GRID} relative py-3.5 pr-12 transition-colors hover:bg-zinc-50 ${pad} ${open ? "bg-zinc-50" : ""}`}
      >
        <div className="col-span-2 flex min-w-0 items-center gap-3 @4xl:col-span-1">
          {level === "ad" ? <Thumb row={r} /> : <LevelIcon level="adset" />}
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
            {subline}
          </div>
        </div>
        <div>
          <span className="sr-only">Durum: </span>
          {status}
        </div>
        <Figure label="Harcama">
          {formatTry(r.totals.spend, currency)}
          {shareNote}
        </Figure>
        <Figure label={out.resultLabel} pinned={labels.result == null}>{out.resultValue}</Figure>
        <Figure label={out.yieldLabel} pinned={labels.yield == null}>
          {out.yieldValue}
          <YieldDelta row={r} out={out} />
        </Figure>
        <Figure label="CTR">
          {pct(r.metrics.ctrEff)}
          <Delta cur={r.metrics.ctrEff} prev={r.prevMetrics?.ctrEff ?? null} />
        </Figure>
        <div className="@4xl:text-right">
          <p className="text-[11px] text-zinc-500 @4xl:sr-only">Teşhis</p>
          {warnings > 0 ? (
            <WarnPill critical={critical}>{warnings} {critical ? "kritik" : "uyarı"}</WarnPill>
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
      {detail(pad!)}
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
  /** Grup başlıklarındaki kampanya adları. */
  campaigns: ReadonlyArray<{ id: string; name: string }>;
  /** Seçili üst satır; başlığı sayfada yazdığı için tabloda tekrar edilmez. */
  scope: "campaign" | "adset" | null;
}) {
  const [all, setAll] = useState(false);
  const [showOff, setShowOff] = useState(false);
  const { campaigns, currency, metaAccountId, endDate, tree, onDrill } = rest;
  const shared: Shared = { currency, metaAccountId, endDate, tree, onDrill };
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
    outcomeLabel(r.resultKind, r.destination, r.totals, currency, r.goal, r.structure.mixed),
  );
  const same = (names: string[]) => (new Set(names).size === 1 ? names[0]! : null);
  const labels: Labels = { result: same(outs.map((o) => o.resultLabel)), yield: same(outs.map((o) => o.yieldLabel)) };
  const row = (r: Row, total: number, indent: 0 | 1 | 2) => (
    <EntityRow key={r.id} row={r} level={level} spendTotal={total} indent={indent} labels={labels} shared={shared} />
  );

  return (
    <Card
      title={title}
      icon={level === "campaign" ? Megaphone : level === "adset" ? LayoutGrid : ImageIcon}
      right={
        <p className="text-xs tabular-nums text-zinc-500">
          {`${list.length} ${noun}${on.length === 0 ? ", hepsi kapalı" : ""}`} ·{" "}
          {formatTry(spendOf(list), currency)}
        </p>
      }
      flush
    >
      <div className="@container">
        {level === "campaign" ? null : <TableHead level={level} labels={labels} />}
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
          <ul className="space-y-3 p-3 sm:p-4">{shown.map((r) => row(r, spendTotal, 0))}</ul>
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
