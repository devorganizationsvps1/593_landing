"use client";

import { useMemo, useState } from "react";
import type {
  GAdGroupRow,
  GAdRow,
  GCampaignRow,
} from "@/lib/panel/ads-control/google-load";
import {
  EBM_LABEL,
  G_DECISION_LABEL,
  channelLabel,
  type GDecision,
} from "@/lib/panel/ads-control/google-rules";
import type { TenantKind } from "@/lib/panel/ads-control/core";
import { formatNumber, formatTry } from "@/lib/panel/format";

type TreeAdGroup = {
  key: string;
  name: string;
  cost: number;
  clicks: number;
  impr: number;
  conv: number;
  convValue: number;
  ads: GAdRow[];
};

type TreeCampaign = GCampaignRow & { adGroups: TreeAdGroup[] };

function yieldOf(
  kind: TenantKind,
  cost: number,
  conv: number,
  convValue: number,
): { resultLabel: string; resultValue: string; yieldLabel: string; yieldValue: string } {
  if (kind === "ecommerce") {
    const roas = cost > 0 && convValue > 0 ? convValue / cost : null;
    return {
      resultLabel: "Dönüşüm",
      resultValue: formatNumber(conv, 1),
      yieldLabel: "Getiri",
      yieldValue: roas != null ? `${formatNumber(roas, 2)}x` : "—",
    };
  }
  const cpa = conv > 0 ? cost / conv : null;
  return {
    resultLabel: "Dönüşüm",
    resultValue: formatNumber(conv, 1),
    yieldLabel: EBM_LABEL,
    yieldValue: cpa != null ? formatTry(cpa) : "—",
  };
}

function MetricStrip({
  cost,
  clicks,
  impr,
  conv,
  convValue,
  kind,
  currency,
}: {
  cost: number;
  clicks: number;
  impr: number;
  conv: number;
  convValue: number;
  kind: TenantKind;
  currency: string;
}) {
  const out = yieldOf(kind, cost, conv, convValue);
  const items = [
    { label: "Maliyet", value: formatTry(cost, currency) },
    { label: "Gösterim", value: formatNumber(impr) },
    { label: "Tıklama", value: formatNumber(clicks) },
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

function parseParent(parent: string): { campaign: string; adGroup: string } {
  const sep = " › ";
  const i = parent.indexOf(sep);
  if (i < 0) return { campaign: parent, adGroup: "(grup yok)" };
  return {
    campaign: parent.slice(0, i),
    adGroup: parent.slice(i + sep.length) || "(grup yok)",
  };
}

function buildTree(
  campaigns: GCampaignRow[],
  ads: GAdRow[],
  adGroups: GAdGroupRow[] = [],
): TreeCampaign[] {
  const byCampaign = new Map<string, Map<string, TreeAdGroup>>();

  // Önce canlı reklam grubu metrikleri (reklamsız gruplar da gelsin).
  for (const ag of adGroups) {
    const campaign = ag.parent;
    let groups = byCampaign.get(campaign);
    if (!groups) {
      groups = new Map();
      byCampaign.set(campaign, groups);
    }
    groups.set(ag.name, {
      key: ag.adGroupId || `${campaign}›${ag.name}`,
      name: ag.name,
      cost: ag.totals.cost,
      clicks: ag.totals.clicks,
      impr: ag.totals.impr,
      conv: ag.totals.conv,
      convValue: ag.totals.convValue,
      ads: [],
    });
  }

  for (const ad of ads) {
    const { campaign, adGroup } = parseParent(ad.parent);
    let groups = byCampaign.get(campaign);
    if (!groups) {
      groups = new Map();
      byCampaign.set(campaign, groups);
    }
    let g = groups.get(adGroup);
    if (!g) {
      g = {
        key: ad.adGroupId || `${campaign}›${adGroup}`,
        name: adGroup,
        cost: 0,
        clicks: 0,
        impr: 0,
        conv: 0,
        convValue: 0,
        ads: [],
      };
      groups.set(adGroup, g);
    }
    // Grup toplamı API’den geldiyse bozma; yoksa reklamlardan topla.
    if (g.cost <= 0) {
      g.cost += ad.totals.cost;
      g.clicks += ad.totals.clicks;
      g.impr += ad.totals.impr;
      g.conv += ad.totals.conv;
      g.convValue += ad.totals.convValue;
    }
    g.ads.push(ad);
  }

  return campaigns
    .map((c) => {
      const groups = [...(byCampaign.get(c.name)?.values() ?? [])]
        .map((g) => ({
          ...g,
          ads: [...g.ads].sort((a, b) => b.totals.cost - a.totals.cost),
        }))
        .sort((a, b) => b.cost - a.cost);
      return { ...c, adGroups: groups };
    })
    .sort((a, b) => b.totals.cost - a.totals.cost);
}

const DECISION_CLASS: Record<GDecision, string> = {
  scale: "bg-emerald-600 text-white",
  keep: "bg-sky-600 text-white",
  fix: "bg-amber-500 text-white",
  close: "bg-red-600 text-white",
  wait: "bg-zinc-500 text-white",
};

/** Google kontrol: kampanya → reklam grubu → reklam. */
export function GoogleControlHierarchy({
  campaigns,
  ads,
  adGroups = [],
  kind,
  currency,
}: {
  campaigns: GCampaignRow[];
  ads: GAdRow[];
  adGroups?: GAdGroupRow[];
  kind: TenantKind;
  currency: string;
}) {
  const tree = useMemo(
    () => buildTree(campaigns, ads, adGroups),
    [campaigns, ads, adGroups],
  );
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
          Kampanya → grup → reklam
        </h3>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          Hangi kampanya, hangi reklam grubu, hangi reklam — maliyet ve getiri
          net
        </p>
      </div>
      {tree.map((c) => {
        const isOpen = open.has(c.id);
        const adCount = c.adGroups.reduce((s, g) => s + g.ads.length, 0);
        const out = yieldOf(
          kind,
          c.totals.cost,
          c.totals.conv,
          c.totals.convValue,
        );
        return (
          <section
            key={c.id}
            className="overflow-hidden rounded-2xl border border-zinc-200 bg-white"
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
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${DECISION_CLASS[c.decision]}`}
                  >
                    {G_DECISION_LABEL[c.decision]}
                  </span>
                  {c.channelType ? (
                    <span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                      {channelLabel(c.channelType)}
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-sm font-semibold text-zinc-900">
                  {c.name}
                </span>
                <span className="mt-0.5 block text-[11px] text-zinc-500">
                  {c.adGroups.length} grup · {adCount} reklam · {out.resultLabel}:{" "}
                  {out.resultValue} · {out.yieldLabel}: {out.yieldValue}
                </span>
              </span>
            </button>
            <div className="space-y-2.5 px-3 py-2.5">
              <MetricStrip
                cost={c.totals.cost}
                clicks={c.totals.clicks}
                impr={c.totals.impr}
                conv={c.totals.conv}
                convValue={c.totals.convValue}
                kind={kind}
                currency={currency}
              />
              {isOpen ? (
                c.adGroups.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    Bu kampanyada reklam grubu / reklam yok.
                  </p>
                ) : (
                  <div>
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                      Bu kampanyanın reklam grupları
                    </p>
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {c.adGroups.map((g) => {
                        const gOut = yieldOf(
                          kind,
                          g.cost,
                          g.conv,
                          g.convValue,
                        );
                        return (
                          <div
                            key={g.key}
                            className="w-[min(100%,22rem)] shrink-0 rounded-xl border border-zinc-200 bg-zinc-50/50 sm:w-[min(100%,28rem)] lg:w-[32rem]"
                          >
                            <div className="space-y-1.5 border-b border-zinc-200 px-2.5 py-2">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                  Reklam grubu
                                </p>
                                <p className="mt-0.5 text-sm font-semibold text-zinc-900">
                                  {g.name}
                                </p>
                                <p className="mt-0.5 text-[11px] text-zinc-500">
                                  {g.ads.length} reklam · {gOut.resultLabel}{" "}
                                  {gOut.resultValue} · {formatTry(g.cost, currency)}
                                </p>
                              </div>
                              <MetricStrip
                                cost={g.cost}
                                clicks={g.clicks}
                                impr={g.impr}
                                conv={g.conv}
                                convValue={g.convValue}
                                kind={kind}
                                currency={currency}
                              />
                            </div>
                            <div className="px-2.5 py-2.5">
                              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                Bu gruptaki reklamlar
                              </p>
                              <div className="flex gap-2.5 overflow-x-auto pb-1">
                                {g.ads.map((ad) => {
                                  const aOut = yieldOf(
                                    kind,
                                    ad.totals.cost,
                                    ad.totals.conv,
                                    ad.totals.convValue,
                                  );
                                  return (
                                    <article
                                      key={ad.id}
                                      className="w-[12rem] shrink-0 rounded-xl border border-zinc-200 bg-white p-2.5"
                                    >
                                      <p
                                        className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900"
                                        title={ad.name}
                                      >
                                        {ad.name}
                                      </p>
                                      {ad.adType ? (
                                        <p className="mt-1 text-[10px] text-zinc-500">
                                          {ad.adType}
                                        </p>
                                      ) : null}
                                      <p className="mt-1.5 text-[11px] text-zinc-500">
                                        {aOut.resultLabel}: {aOut.resultValue} ·{" "}
                                        {aOut.yieldValue}
                                      </p>
                                      <p className="mt-1 text-[11px] font-medium tabular-nums text-zinc-900">
                                        {formatTry(ad.totals.cost, currency)}
                                      </p>
                                    </article>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              ) : (
                <p className="text-sm text-zinc-400">
                  Grupları ve reklamları görmek için kampanyayı açın.
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
