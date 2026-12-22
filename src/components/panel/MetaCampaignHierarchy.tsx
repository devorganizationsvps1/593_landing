"use client";

/**
 * Meta kampanyaları (marka paneli): kampanya → set → reklam tek listede.
 * Satır kapalıyken ana rakamlar, açılınca ayrıntı ve alt seviye görünür.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  leadOutcomes,
  pageAverageCost,
  warnFlags,
  type CampaignReportRow,
} from "@/components/panel/CampaignReportTable";
import CreativeImage from "@/components/panel/CreativeImage";
import { toolChip } from "@/components/panel/ds/buttons";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { DeltaBadge } from "@/components/panel/ds/KPICard";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import { costPerLead, displayCampaignName } from "@/lib/panel/metrics/lead";
import type { MockMetaAdPerformance, MockMetaAdsetPerformance } from "@/lib/panel/mock-data";

export type HierarchyCampaign = CampaignReportRow & {
  /** Şu an yayında; setleri ve reklamları yalnızca yayındakilerde gelir. */
  live: boolean;
};

type Totals = {
  spend: number;
  impr: number;
  clicks: number;
  reach?: number | null;
  conv: number;
  convValue: number;
  formLeads?: number;
  messages?: number;
};

type SetNode = MockMetaAdsetPerformance & { ads: MockMetaAdPerformance[] };
type CampaignNode = HierarchyCampaign & { sets: SetNode[]; flags: string[] };

const bySpend = (a: { spend: number }, b: { spend: number }) => b.spend - a.spend;

/** Sonuç adedi: e-ticarette satış, lead markada mesaj + form. */
function resultOf(t: Totals, ecommerce: boolean): number {
  return ecommerce ? t.conv : leadOutcomes(t).primary;
}

function buildTree(
  campaigns: HierarchyCampaign[],
  adsets: MockMetaAdsetPerformance[],
  ads: MockMetaAdPerformance[],
  ecommerce: boolean,
): CampaignNode[] {
  // Ada göre eşleme yalnızca kimliği olmayan satırlar için.
  const inSet = (a: MockMetaAdPerformance, s: MockMetaAdsetPerformance) =>
    a.adsetId && s.adsetId
      ? a.adsetId === s.adsetId || s.adsetId === `${a.campaignName}||${a.adsetName}`
      : a.adsetName === s.adsetName && a.campaignName === s.campaignName;
  const inCampaign = (s: MockMetaAdsetPerformance, c: HierarchyCampaign) =>
    s.campaignId && c.campaignId ? s.campaignId === c.campaignId : s.campaignName === c.campaign;

  const sets: SetNode[] = adsets.map((s) => {
    const own = ads.filter((a) => inSet(a, s)).sort(bySpend);
    if (s.formLeads || s.messages) return { ...s, ads: own };
    // Set satırında mesaj/form yoksa reklamlardan tamamlanır.
    return {
      ...s,
      ads: own,
      formLeads: own.reduce((n, a) => n + (a.formLeads ?? 0), 0),
      messages: own.reduce((n, a) => n + (a.messages ?? 0), 0),
    };
  });
  const avg = pageAverageCost(campaigns, ecommerce);
  return campaigns.map((c) => ({
    ...c,
    sets: c.live ? sets.filter((s) => inCampaign(s, c)).sort(bySpend) : [],
    flags: warnFlags(c, avg, ecommerce, leadOutcomes(c).primary),
  }));
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-panel-fg-secondary">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-panel-fg">{children}</dd>
    </div>
  );
}

function outcomeParts(t: Totals): string | null {
  const parts = [
    t.messages ? `${formatLead(t.messages)} mesaj` : null,
    t.formLeads ? `${formatLead(t.formLeads)} form` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function Change({ cur, prev, invert, neutral }: { cur: number | null; prev: number | null; invert?: boolean; neutral?: boolean }) {
  const d = cur != null && prev != null ? deltaPct(cur, prev) : null;
  return d != null ? (
    <span className="mt-1 block">
      <DeltaBadge value={d} invert={invert} neutral={neutral} />
    </span>
  ) : null;
}

type Shared = { currency: string; ecommerce: boolean };

/** Kampanya ve set satırı: solda ad, sağda dört ana rakam. */
function Row({
  id,
  name,
  title,
  badges,
  sub,
  totals: t,
  prev,
  spendTotal,
  currency,
  ecommerce,
  children,
}: Shared & {
  id: string;
  name: string;
  title?: string;
  badges?: ReactNode;
  sub?: string;
  totals: Totals;
  prev?: Totals | null;
  spendTotal: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const result = resultOf(t, ecommerce);
  const prevResult = prev ? resultOf(prev, ecommerce) : null;
  const cost = costPerLead(t.spend, result);
  const prevCost = prev && prevResult != null ? costPerLead(prev.spend, prevResult) : null;
  const share = spendTotal > 0 ? (t.spend / spendTotal) * 100 : 0;
  const parts = ecommerce ? null : outcomeParts(t);
  return (
    <li>
      <div className="relative grid gap-3 px-4 py-4 pr-12 transition-colors hover:bg-panel-surface-muted/60 sm:px-5 sm:pr-14 lg:grid-cols-[minmax(0,1fr)_31rem] lg:gap-6">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={id}
            title={title}
            className="block w-full text-left text-sm font-semibold text-panel-fg [overflow-wrap:anywhere] after:absolute after:inset-0"
          >
            {name}
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-panel-fg-secondary">
            {badges}
            {sub}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:text-right">
          <Cell label="Harcama">
            {formatTry(t.spend, currency)}
            <span className="block text-xs font-normal text-panel-fg-secondary">
              payı {formatRate(share, share < 10 ? 1 : 0)}
            </span>
            <Change cur={t.spend} prev={prev?.spend ?? null} neutral />
          </Cell>
          <Cell label={ecommerce ? "Satış" : "Lead"}>
            {ecommerce ? formatNumber(t.conv, 0) : formatLead(result)}
            {parts ? <span className="block text-xs font-normal text-panel-fg-secondary">{parts}</span> : null}
            <Change cur={result} prev={prevResult} />
          </Cell>
          <Cell label={ecommerce ? "Getiri" : "Lead maliyeti"}>
            {ecommerce
              ? t.spend > 0
                ? `${formatNumber(t.convValue / t.spend, 2)}x`
                : "—"
              : cost != null
                ? formatTry(cost, currency)
                : "—"}
            {ecommerce ? (
              <Change
                cur={t.spend > 0 ? t.convValue / t.spend : null}
                prev={prev && prev.spend > 0 ? prev.convValue / prev.spend : null}
              />
            ) : (
              <Change cur={cost} prev={prevCost} invert />
            )}
          </Cell>
          <Cell label="Tıklama oranı">{formatRate(t.impr > 0 ? (t.clicks / t.impr) * 100 : 0)}</Cell>
        </dl>
        <ChevronDown
          aria-hidden
          strokeWidth={2}
          className={`absolute right-4 top-4 size-5 text-panel-fg-muted transition-transform motion-reduce:transition-none sm:right-5 ${open ? "rotate-180" : ""}`}
        />
      </div>
      <div id={id} hidden={!open}>
        {open ? (
          <div className="space-y-4 border-t border-panel-border bg-panel-surface-muted/50 px-3 py-4 sm:px-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:gap-x-12">
              <Cell label="Gösterim">
                {formatNumber(t.impr)}
                <Change cur={t.impr} prev={prev?.impr ?? null} />
              </Cell>
              <Cell label="Tıklama">
                {formatNumber(t.clicks)}
                <Change cur={t.clicks} prev={prev?.clicks ?? null} />
              </Cell>
              {t.reach ? <Cell label="Erişim">{formatNumber(t.reach)}</Cell> : null}
              {ecommerce ? <Cell label="Satış maliyeti">{cost != null ? formatTry(cost, currency) : "—"}</Cell> : null}
            </dl>
            {children}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function MetaAdCard({ ad, currency, ecommerce }: Shared & { ad: MockMetaAdPerformance }) {
  const result = resultOf(ad, ecommerce);
  const cost = costPerLead(ad.spend, result);
  return (
    <li className="overflow-hidden rounded-panel-md border border-panel-border bg-panel-surface">
      <CreativeImage src={ad.imageUrl} fallback={ad.thumbnailUrl} href={ad.permalinkUrl} />
      <div className="p-3">
        <p className="line-clamp-2 text-xs font-semibold leading-snug text-panel-fg" title={ad.adName}>
          {ad.adName}
        </p>
        <dl className="mt-2 space-y-1 text-xs">
          {[
            ["Harcama", formatTry(ad.spend, currency)],
            [
              ecommerce ? "Satış" : "Lead",
              ecommerce ? formatNumber(ad.conv, 0) : (outcomeParts(ad) ?? formatLead(result)),
            ],
            ["Maliyet", cost != null ? formatTry(cost, currency) : "—"],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-2">
              <dt className="text-panel-fg-secondary">{k}</dt>
              <dd className="font-semibold tabular-nums text-panel-fg">{v}</dd>
            </div>
          ))}
        </dl>
        {ad.permalinkUrl ? (
          <a
            href={ad.permalinkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-xs font-medium text-panel-meta hover:underline"
          >
            Yayında aç
          </a>
        ) : null}
      </div>
    </li>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h4 className="mb-2 text-sm font-semibold text-panel-fg">{children}</h4>;
}

const SORTS = [
  { id: "spend", label: "Harcama" },
  { id: "result", label: "Lead" },
  { id: "cost", label: "En düşük maliyet" },
] as const;
type SortId = (typeof SORTS)[number]["id"];

export function MetaCampaignHierarchy({
  campaigns,
  adsets,
  ads,
  currency,
  ecommerce,
}: Shared & {
  campaigns: HierarchyCampaign[];
  adsets: MockMetaAdsetPerformance[];
  ads: MockMetaAdPerformance[];
}) {
  const [liveOnly, setLiveOnly] = useState(false);
  const [sort, setSort] = useState<SortId>("spend");
  const tree = useMemo(() => buildTree(campaigns, adsets, ads, ecommerce), [campaigns, adsets, ads, ecommerce]);
  const spendTotal = tree.reduce((s, c) => s + c.spend, 0);
  const liveCount = tree.filter((c) => c.live).length;

  if (tree.length === 0) {
    return <p className="text-sm text-panel-fg-secondary">Bu dönemde kampanya yok.</p>;
  }

  const costOf = (c: CampaignNode) => costPerLead(c.spend, resultOf(c, ecommerce)) ?? Number.POSITIVE_INFINITY;
  const rows = tree
    .filter((c) => !liveOnly || c.live)
    .sort((a, b) => {
      if (sort === "result") return resultOf(b, ecommerce) - resultOf(a, ecommerce) || bySpend(a, b);
      if (sort === "cost") {
        const [x, y] = [costOf(a), costOf(b)];
        return x === y ? bySpend(a, b) : x - y;
      }
      return bySpend(a, b);
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {liveCount > 0 && liveCount < tree.length ? (
          <button type="button" aria-pressed={liveOnly} onClick={() => setLiveOnly((v) => !v)} className={toolChip(liveOnly)}>
            Yalnızca yayındakiler ({liveCount})
          </button>
        ) : null}
        <div role="group" aria-label="Sıralama" className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-panel-fg-secondary">Sırala:</span>
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={sort === s.id}
              onClick={() => setSort(s.id)}
              className={toolChip(sort === s.id)}
            >
              {s.id === "result" && ecommerce ? "Satış" : s.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="divide-y divide-panel-border overflow-hidden rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel">
        {rows.map((c) => {
          const key = c.campaignId ?? c.campaign;
          const adCount = c.sets.reduce((n, s) => n + s.ads.length, 0);
          const setSpend = c.sets.reduce((n, s) => n + s.spend, 0);
          return (
            <Row
              key={key}
              id={`meta-campaign-${key}`}
              name={displayCampaignName(c.campaign) || c.campaign}
              title={c.campaign}
              badges={
                <>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-medium ${c.live ? "bg-panel-ok-bg text-panel-ok" : "bg-panel-surface-muted text-panel-fg-secondary"}`}
                  >
                    {c.live ? "Yayında" : "Yayında değil"}
                  </span>
                  {c.flags.map((f) => (
                    <span key={f} className="rounded-md bg-panel-warn-bg px-1.5 py-0.5 font-medium text-panel-warn">
                      {f}
                    </span>
                  ))}
                </>
              }
              sub={c.live ? `${c.sets.length} set, ${adCount} aktif reklam` : undefined}
              totals={c}
              prev={c.prev}
              spendTotal={spendTotal}
              currency={currency}
              ecommerce={ecommerce}
            >
              {c.sets.length > 0 ? (
                <div>
                  <SubTitle>Reklam setleri</SubTitle>
                  <ul className="divide-y divide-panel-border overflow-hidden rounded-panel-md border border-panel-border bg-panel-surface">
                    {c.sets.map((s) => (
                      <Row
                        key={s.adsetId}
                        id={`meta-set-${s.adsetId}`}
                        name={s.adsetName}
                        sub={`${s.ads.length} aktif reklam`}
                        totals={s}
                        spendTotal={setSpend}
                        currency={currency}
                        ecommerce={ecommerce}
                      >
                        {s.ads.length > 0 ? (
                          <div>
                            <SubTitle>Reklamlar</SubTitle>
                            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                              {s.ads.map((ad) => (
                                <MetaAdCard key={ad.adId} ad={ad} currency={currency} ecommerce={ecommerce} />
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <p className="text-sm text-panel-fg-secondary">Bu sette şu an yayında reklam yok.</p>
                        )}
                      </Row>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-panel-fg-secondary">
                  {c.live
                    ? "Bu kampanyada dönem içinde set yok."
                    : "Kampanya yayında olmadığı için setleri ve reklamları listelenmiyor."}
                </p>
              )}
            </Row>
          );
        })}
      </ul>
    </div>
  );
}
