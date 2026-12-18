"use client";

import { useMemo, useState } from "react";
import {
  DESTINATION_LABEL,
  readsAsPurchase,
  type PurchaseRow,
  type TenantKind,
} from "@/lib/panel/ads-control/core";
import type {
  ControlCampaign,
  ControlCreative,
  ControlRow,
} from "@/lib/panel/ads-control/load";
import { outcomeLabel } from "@/lib/panel/ads-control/outcome-label";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { DECISION_LABEL } from "@/lib/panel/ads-control/rules";

/** Meta effective_status → kısa TR etiket; ACTIVE/boş → null. */
function deliveryBadge(
  status: string | undefined,
): { label: string; warn?: boolean } | null {
  if (!status || status === "ACTIVE") return null;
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

function toPurchaseRow(r: ControlRow): PurchaseRow {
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

function readKind(row: ControlRow, parents: readonly PurchaseRow[], tenantKind: TenantKind): TenantKind {
  if (tenantKind === "ecommerce" || row.goal !== "sales") return tenantKind;
  return readsAsPurchase(toPurchaseRow(row), parents) ? "ecommerce" : "lead";
}

function MetricStrip({
  row,
  kind,
  currency,
}: {
  row: ControlRow;
  kind: TenantKind;
  currency: string;
}) {
  const t = row.totals;
  const out = outcomeLabel(kind, row.destination, t, currency, row.goal, row.structure.mixed);
  const items = [
    { label: "Harcama", value: formatTry(t.spend, currency) },
    { label: "Tıklama", value: formatNumber(t.clicks) },
    ...(t.reach > 0
      ? [{ label: "Erişim", value: formatNumber(t.reach) }]
      : []),
    { label: out.resultLabel, value: out.resultValue },
    { label: out.yieldLabel, value: out.yieldValue },
  ];
  return (
    <dl className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg bg-zinc-50 px-2.5 py-1.5">
      {items.map((it) => (
        <div key={it.label} className="flex items-baseline gap-1.5">
          <dt className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">
            {it.label}
          </dt>
          <dd className="text-[12px] font-semibold tabular-nums text-zinc-900">
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function AdCard({
  ad,
  kind,
  currency,
}: {
  ad: ControlCreative;
  kind: TenantKind;
  currency: string;
}) {
  const t = ad.totals;
  const out = outcomeLabel(kind, ad.destination, t, currency, ad.goal);
  const off = deliveryBadge(ad.effectiveStatus);
  return (
    <article
      className={[
        "w-[11.5rem] shrink-0 overflow-hidden rounded-xl border bg-white sm:w-[13rem]",
        off ? "border-zinc-300 opacity-80" : "border-zinc-200",
      ].join(" ")}
    >
      <div className="relative aspect-[4/5] bg-zinc-100">
        {ad.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ad.thumbnailUrl}
            alt=""
            loading="lazy"
            className={[
              "h-full w-full object-cover",
              off ? "grayscale" : "",
            ].join(" ")}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-400">
            Kreatif
          </div>
        )}
        {off ? (
          <span
            className={[
              "absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white",
              off.warn ? "bg-amber-600" : "bg-zinc-800",
            ].join(" ")}
          >
            {off.label}
          </span>
        ) : (
          <span className="absolute left-2 top-2 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
            {DESTINATION_LABEL[ad.destination]}
          </span>
        )}
      </div>
      <div className="space-y-1 p-2.5">
        <p
          className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900"
          title={ad.name}
        >
          {ad.name}
        </p>
        {off ? (
          <p className="text-[10px] font-medium text-zinc-500">
            {DESTINATION_LABEL[ad.destination]} · yayında değil
          </p>
        ) : null}
        <p className="text-[11px] text-zinc-500">
          {out.resultLabel}: {out.resultValue} · {out.yieldValue}
        </p>
        <p className="text-[11px] font-medium tabular-nums text-zinc-900">
          {formatTry(t.spend, currency)}
        </p>
      </div>
    </article>
  );
}

type TreeSet = ControlRow & { ads: ControlCreative[] };
type TreeCampaign = ControlCampaign & { adsets: TreeSet[] };

function buildTree(
  campaigns: ControlCampaign[],
  adsets: ControlRow[],
  ads: ControlCreative[],
): TreeCampaign[] {
  const adsByAdsetId = new Map<string, ControlCreative[]>();
  const adsByAdsetName = new Map<string, ControlCreative[]>();
  for (const ad of ads) {
    const id = ad.adsetId;
    if (id) {
      const list = adsByAdsetId.get(id) ?? [];
      list.push(ad);
      adsByAdsetId.set(id, list);
    }
    const byName = adsByAdsetName.get(ad.parent) ?? [];
    byName.push(ad);
    adsByAdsetName.set(ad.parent, byName);
  }

  const setsByCampaignName = new Map<string, ControlRow[]>();
  const setsByCampaignId = new Map<string, ControlRow[]>();
  for (const s of adsets) {
    const byName = setsByCampaignName.get(s.parent) ?? [];
    byName.push(s);
    setsByCampaignName.set(s.parent, byName);
    if (s.campaignId) {
      const byId = setsByCampaignId.get(s.campaignId) ?? [];
      byId.push(s);
      setsByCampaignId.set(s.campaignId, byId);
    }
  }

  return campaigns
    .map((c) => {
      const rawSets =
        (c.id ? setsByCampaignId.get(c.id) : undefined) ??
        setsByCampaignName.get(c.name) ??
        [];
      const seen = new Set<string>();
      const adsetsForCamp: TreeSet[] = rawSets
        .filter((s) => {
          if (seen.has(s.id)) return false;
          seen.add(s.id);
          return true;
        })
        .map((s) => {
          const list =
            (s.id ? adsByAdsetId.get(s.id) : undefined) ??
            adsByAdsetName.get(s.name) ??
            [];
          const uniq = new Map<string, ControlCreative>();
          for (const a of list) uniq.set(a.id, a);
          return {
            ...s,
            ads: [...uniq.values()].sort(
              (a, b) => b.totals.spend - a.totals.spend,
            ),
          };
        })
        .sort((a, b) => b.totals.spend - a.totals.spend);
      return { ...c, adsets: adsetsForCamp };
    })
    .sort((a, b) => b.totals.spend - a.totals.spend);
}

/** Meta kontrol: kampanya → set → reklam hiyerarşisi (marka panel B kısmı). */
export function ControlHierarchy({
  campaigns,
  adsets,
  ads,
  kind,
  currency,
}: {
  campaigns: ControlCampaign[];
  adsets: ControlRow[];
  ads: ControlCreative[];
  kind: TenantKind;
  currency: string;
}) {
  const tree = useMemo(
    () => buildTree(campaigns, adsets, ads),
    [campaigns, adsets, ads],
  );
  const purchaseParents = useMemo(() => campaigns.map(toPurchaseRow), [campaigns]);
  const kindOf = (row: ControlRow) => readKind(row, purchaseParents, kind);
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(tree.map((c) => c.id)),
  );

  if (tree.length === 0) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
        Bu dönemde hiyerarşi için kampanya yok.
      </p>
    );
  }

  const toggle = (id: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div id="control-hierarchy" className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">
          Kampanya → set → reklam
        </h3>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          Hangi kampanya, hangi set, hangi kreatif — harcama ve getiri net
        </p>
      </div>
      {tree.map((c) => {
        const isOpen = open.has(c.id);
        const adCount = c.adsets.reduce((s, a) => s + a.ads.length, 0);
        const out = outcomeLabel(kindOf(c), c.destination, c.totals, currency, c.goal, c.structure.mixed);
        const campOff = deliveryBadge(c.effectiveStatus);
        return (
          <section
            key={c.id}
            className={[
              "overflow-hidden rounded-2xl border bg-white",
              campOff ? "border-zinc-300" : "border-zinc-200",
            ].join(" ")}
          >
            <button
              type="button"
              onClick={() => toggle(c.id)}
              className="flex w-full items-start gap-2.5 border-b border-zinc-100 bg-zinc-50/80 px-3 py-2.5 text-left hover:bg-zinc-50"
            >
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white text-xs font-semibold text-zinc-600 ring-1 ring-zinc-200">
                {isOpen ? "−" : "+"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    Kampanya
                  </span>
                  {campOff ? (
                    <span
                      className={[
                        "rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white",
                        campOff.warn ? "bg-amber-600" : "bg-zinc-800",
                      ].join(" ")}
                    >
                      {campOff.label}
                    </span>
                  ) : null}
                  {c.decision ? (
                    <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {DECISION_LABEL[c.decision]}
                    </span>
                  ) : null}
                  <span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                    {DESTINATION_LABEL[c.destination]}
                  </span>
                </span>
                <span className="mt-0.5 block text-sm font-semibold text-zinc-900">
                  {c.name}
                </span>
                <span className="mt-0.5 block text-[11px] text-zinc-500">
                  {c.adsets.length} set · {adCount} reklam · {out.resultLabel}:{" "}
                  {out.resultValue} · {out.yieldLabel}: {out.yieldValue}
                </span>
              </span>
            </button>
            <div className="space-y-2.5 px-3 py-2.5">
              <MetricStrip row={c} kind={kindOf(c)} currency={currency} />
              {isOpen ? (
                c.adsets.length === 0 ? (
                  <p className="text-sm text-zinc-500">Bu kampanyada set yok.</p>
                ) : (
                  <div>
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                      Bu kampanyanın setleri
                    </p>
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {c.adsets.map((s) => {
                        const sOut = outcomeLabel(kindOf(s), s.destination, s.totals, currency, s.goal);
                        const setOff = deliveryBadge(s.effectiveStatus);
                        return (
                          <div
                            key={s.id}
                            className={[
                              "w-[min(100%,22rem)] shrink-0 rounded-xl border sm:w-[min(100%,28rem)] lg:w-[32rem]",
                              setOff
                                ? "border-zinc-400 border-dashed bg-zinc-100/80"
                                : "border-zinc-200 bg-zinc-50/50",
                            ].join(" ")}
                          >
                            <div
                              className={[
                                "space-y-1.5 border-b px-2.5 py-2",
                                setOff ? "border-zinc-300" : "border-zinc-200",
                              ].join(" ")}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                    Reklam seti
                                  </p>
                                  {setOff ? (
                                    <span
                                      className={[
                                        "rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white",
                                        setOff.warn
                                          ? "bg-amber-600"
                                          : "bg-zinc-800",
                                      ].join(" ")}
                                    >
                                      {setOff.label}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-0.5 text-sm font-semibold text-zinc-900">
                                  {s.name}
                                </p>
                                <p className="mt-0.5 text-[11px] text-zinc-500">
                                  {s.ads.length} reklam · set toplamı:{" "}
                                  {sOut.resultLabel} {sOut.resultValue} ·{" "}
                                  {formatTry(s.totals.spend, currency)}
                                </p>
                                {setOff && s.ads.length > 0 ? (
                                  <p className="mt-1 text-[11px] font-medium text-zinc-700">
                                    Set kapalı — {s.ads.length} reklam listede
                                    (dönem harcaması; yayında değil)
                                  </p>
                                ) : null}
                              </div>
                              <MetricStrip
                                row={s}
                                kind={kindOf(s)}
                                currency={currency}
                              />
                            </div>
                            <div className="px-2.5 py-2.5">
                              {s.ads.length === 0 ? (
                                <p className="text-xs text-zinc-500">
                                  Bu sette reklam yok.
                                </p>
                              ) : (
                                <>
                                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                    {setOff
                                      ? "Bu setteki reklamlar (kapalı)"
                                      : "Bu setteki reklamlar"}
                                  </p>
                                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                                    {s.ads.map((ad) => (
                                      <AdCard
                                        key={ad.id}
                                        ad={ad}
                                        kind={kindOf(ad)}
                                        currency={currency}
                                      />
                                    ))}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              ) : (
                <p className="text-sm text-zinc-400">
                  Setleri ve kreatifleri görmek için kampanyayı açın.
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
