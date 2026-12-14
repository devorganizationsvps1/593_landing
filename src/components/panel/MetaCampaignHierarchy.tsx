"use client";

import { useMemo, useState } from "react";
import CreativeImage from "@/components/panel/CreativeImage";
import { META_COLOR } from "@/components/panel/ds/chart-theme";
import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";
import { costPerLead, metaLeads } from "@/lib/panel/metrics/lead";
import type {
  MockCampaignMetric,
  MockMetaAdPerformance,
  MockMetaAdsetPerformance,
} from "@/lib/panel/mock-data";

type HierarchyAd = MockMetaAdPerformance & {
  formLeads: number;
  messages: number;
};

type HierarchyAdset = {
  adsetId: string;
  adsetName: string;
  campaignId?: string;
  campaignName: string;
  spend: number;
  impr: number;
  clicks: number;
  reach: number;
  conv: number;
  convValue: number;
  formLeads: number;
  messages: number;
  ads: HierarchyAd[];
};

type HierarchyCampaign = {
  key: string;
  campaignId?: string;
  campaign: string;
  spend: number;
  impr: number;
  clicks: number;
  reach: number | null | undefined;
  conv: number;
  convValue: number;
  formLeads: number;
  messages: number;
  adsets: HierarchyAdset[];
};

function n(v: number | null | undefined): number {
  return v == null || !Number.isFinite(v) ? 0 : v;
}

function costOf(spend: number, count: number): number | null {
  return count > 0 ? spend / count : null;
}

function outcomeLine(
  ecommerce: boolean,
  formLeads: number,
  messages: number,
  conv: number,
): string {
  if (ecommerce) return `${formatNumber(conv, 0)} satış`;
  const parts: string[] = [];
  if (messages > 0) parts.push(`${formatLead(messages)} mesaj`);
  if (formLeads > 0) parts.push(`${formatLead(formLeads)} form`);
  if (parts.length === 0 && conv > 0) parts.push(`${formatLead(conv)} talep`);
  return parts.length > 0 ? parts.join(" · ") : "sonuç yok";
}

function MetricStrip({
  spend,
  clicks,
  reach,
  ecommerce,
  conv,
  convValue,
  formLeads,
  messages,
  currency,
}: {
  spend: number;
  clicks: number;
  reach?: number | null;
  ecommerce: boolean;
  conv: number;
  convValue: number;
  formLeads: number;
  messages: number;
  currency: string;
}) {
  const msg = messages;
  const form = formLeads;
  const leads = metaLeads({ messages: msg, formLeads: form, conv });
  const items: Array<{ label: string; value: string }> = [
    { label: "Harcama", value: formatTry(spend, currency) },
    { label: "Tıklama", value: formatNumber(clicks) },
  ];
  if (reach != null && reach > 0) {
    items.push({ label: "Erişim", value: formatNumber(reach) });
  }
  if (ecommerce) {
    items.push({ label: "Satış", value: formatNumber(conv, 0) });
    items.push({
      label: "Getiri",
      value: spend > 0 && convValue > 0 ? `${formatNumber(convValue / spend, 2)}x` : "—",
    });
  } else {
    items.push({ label: "Lead", value: formatLead(leads) });
    items.push({
      label: "Mesaj · form",
      value: `${formatLead(msg)} · ${formatLead(form)}`,
    });
    const cpa = costPerLead(spend, leads);
    items.push({
      label: "Lead maliyeti",
      value: cpa != null ? formatTry(cpa, currency) : "—",
    });
  }
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((it) => (
        <div key={it.label} className="rounded-lg bg-zinc-50 px-2.5 py-2">
          <dt className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">
            {it.label}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function AdCreativeCard({
  ad,
  ecommerce,
  currency,
}: {
  ad: HierarchyAd;
  ecommerce: boolean;
  currency: string;
}) {
  const leads = metaLeads({
    messages: ad.messages,
    formLeads: ad.formLeads,
    conv: ad.conv,
  });
  const cpa = ecommerce
    ? costOf(ad.spend, ad.conv)
    : costPerLead(ad.spend, leads);
  return (
    <article className="w-[11.5rem] shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-white sm:w-[13rem]">
      <div className="relative bg-zinc-100">
        <CreativeImage
          src={ad.imageUrl}
          fallback={ad.thumbnailUrl}
          href={ad.permalinkUrl}
        />
        {ad.effectiveStatus ? (
          <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
            {ad.effectiveStatus === "ACTIVE" ? "Aktif" : ad.effectiveStatus}
          </span>
        ) : null}
      </div>
      <div className="space-y-1.5 p-2.5">
        <p className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900" title={ad.adName}>
          {ad.adName}
        </p>
        <p className="text-[11px] text-zinc-500">
          {outcomeLine(ecommerce, ad.formLeads, ad.messages, ad.conv)}
        </p>
        <div className="flex items-baseline justify-between gap-2 text-[11px]">
          <span className="tabular-nums font-medium text-zinc-900">
            {formatTry(ad.spend, currency)}
          </span>
          <span className="tabular-nums text-zinc-500">
            {cpa != null ? formatTry(cpa, currency) : "—"}
          </span>
        </div>
        {ad.permalinkUrl ? (
          <a
            href={ad.permalinkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-[11px] font-medium hover:underline"
            style={{ color: META_COLOR }}
          >
            Yayında aç
          </a>
        ) : null}
      </div>
    </article>
  );
}

function buildTree(opts: {
  campaigns: MockCampaignMetric[];
  adsets: MockMetaAdsetPerformance[];
  ads: MockMetaAdPerformance[];
}): HierarchyCampaign[] {
  const adsByAdset = new Map<string, HierarchyAd[]>();
  const adsByCampaignName = new Map<string, HierarchyAd[]>();

  for (const ad of opts.ads) {
    const row: HierarchyAd = {
      ...ad,
      formLeads: n(ad.formLeads),
      messages: n(ad.messages) > 0 ? n(ad.messages) : n(ad.conv),
    };
    if (n(ad.messages) === 0 && n(ad.formLeads) > 0) {
      row.messages = 0;
    }
    const adsetKey =
      ad.adsetId ||
      `${ad.campaignId || ad.campaignName}||${ad.adsetName || "(set)"}`;
    const list = adsByAdset.get(adsetKey) ?? [];
    list.push(row);
    adsByAdset.set(adsetKey, list);
    const cName = ad.campaignName || "";
    const byCamp = adsByCampaignName.get(cName) ?? [];
    byCamp.push(row);
    adsByCampaignName.set(cName, byCamp);
  }

  const adsetsNorm: HierarchyAdset[] = opts.adsets.map((s) => {
    const key = s.adsetId || `${s.campaignName}||${s.adsetName}`;
    let ads = adsByAdset.get(s.adsetId) ?? adsByAdset.get(key) ?? [];
    if (ads.length === 0) {
      ads = (adsByCampaignName.get(s.campaignName) ?? []).filter(
        (a) => a.adsetName === s.adsetName,
      );
    }
    ads = [...ads].sort((a, b) => b.spend - a.spend);

    let formLeads = n(s.formLeads);
    let messages = n(s.messages);
    if (formLeads === 0 && messages === 0 && ads.length > 0) {
      formLeads = ads.reduce((sum, a) => sum + a.formLeads, 0);
      messages = ads.reduce((sum, a) => sum + a.messages, 0);
    }
    if (messages === 0 && formLeads === 0) messages = n(s.conv);

    return {
      adsetId: s.adsetId,
      adsetName: s.adsetName,
      campaignId: s.campaignId,
      campaignName: s.campaignName,
      spend: s.spend,
      impr: s.impr,
      clicks: s.clicks,
      reach: s.reach,
      conv: s.conv,
      convValue: s.convValue,
      formLeads,
      messages,
      ads,
    };
  });

  const adsetsByCampaignId = new Map<string, HierarchyAdset[]>();
  const adsetsByCampaignName = new Map<string, HierarchyAdset[]>();
  for (const s of adsetsNorm) {
    if (s.campaignId) {
      const list = adsetsByCampaignId.get(s.campaignId) ?? [];
      list.push(s);
      adsetsByCampaignId.set(s.campaignId, list);
    }
    const list = adsetsByCampaignName.get(s.campaignName) ?? [];
    list.push(s);
    adsetsByCampaignName.set(s.campaignName, list);
  }

  return opts.campaigns
    .map((c) => {
      const key = c.campaignId ?? c.campaign;
      let adsets =
        (c.campaignId ? adsetsByCampaignId.get(c.campaignId) : undefined) ??
        adsetsByCampaignName.get(c.campaign) ??
        [];
      const seen = new Set<string>();
      adsets = adsets.filter((s) => {
        const id = s.adsetId || s.adsetName;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      adsets = [...adsets].sort((a, b) => b.spend - a.spend);

      let formLeads = n(c.formLeads);
      let messages = n(c.messages);
      if (formLeads === 0 && messages === 0 && adsets.length > 0) {
        formLeads = adsets.reduce((sum, s) => sum + s.formLeads, 0);
        messages = adsets.reduce((sum, s) => sum + s.messages, 0);
      }
      if (messages === 0 && formLeads === 0) messages = n(c.conv);

      return {
        key,
        campaignId: c.campaignId,
        campaign: c.campaign,
        spend: c.spend,
        impr: c.impr,
        clicks: c.clicks,
        reach: c.reach,
        conv: c.conv,
        convValue: c.convValue,
        formLeads,
        messages,
        adsets,
      };
    })
    .sort((a, b) => b.spend - a.spend);
}

export function MetaCampaignHierarchy({
  campaigns,
  adsets,
  ads,
  currency,
  ecommerce,
}: {
  campaigns: MockCampaignMetric[];
  adsets: MockMetaAdsetPerformance[];
  ads: MockMetaAdPerformance[];
  currency: string;
  ecommerce: boolean;
}) {
  const tree = useMemo(
    () => buildTree({ campaigns, adsets, ads }),
    [campaigns, adsets, ads],
  );
  // Kampanyalar varsayılan açık — setler yan yana görünsün.
  const [openCampaigns, setOpenCampaigns] = useState<Set<string>>(
    () => new Set(tree.map((c) => c.key)),
  );

  if (tree.length === 0) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
        Bu dönemde aktif kampanya yok.
      </p>
    );
  }

  const toggleCamp = (key: string) => {
    setOpenCampaigns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {tree.map((c) => {
        const open = openCampaigns.has(c.key);
        const setCount = c.adsets.length;
        const adCount = c.adsets.reduce((s, a) => s + a.ads.length, 0);
        return (
          <section
            key={c.key}
            className="overflow-hidden rounded-2xl border border-zinc-200 bg-white"
          >
            <button
              type="button"
              onClick={() => toggleCamp(c.key)}
              className="flex w-full items-start gap-3 border-b border-zinc-100 bg-zinc-50/80 px-4 py-3.5 text-left hover:bg-zinc-50"
            >
              <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-sm font-semibold text-zinc-600 ring-1 ring-zinc-200">
                {open ? "−" : "+"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  Kampanya
                </span>
                <span className="mt-0.5 block text-base font-semibold text-zinc-900">
                  {c.campaign}
                </span>
                <span className="mt-1 block text-sm text-zinc-500">
                  {setCount} set · {adCount} reklam ·{" "}
                  {outcomeLine(ecommerce, c.formLeads, c.messages, c.conv)}
                </span>
              </span>
            </button>

            <div className="space-y-4 px-4 py-4">
              <MetricStrip
                spend={c.spend}
                clicks={c.clicks}
                reach={c.reach}
                ecommerce={ecommerce}
                conv={c.conv}
                convValue={c.convValue}
                formLeads={c.formLeads}
                messages={c.messages}
                currency={currency}
              />

              {open ? (
                c.adsets.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    Bu kampanyada dönem içinde set yok.
                  </p>
                ) : (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      Bu kampanyanın setleri
                    </p>
                    {/* Aynı kampanya altındaki setler yan yana */}
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {c.adsets.map((s) => (
                        <AdsetPanel
                          key={s.adsetId || s.adsetName}
                          s={s}
                          ecommerce={ecommerce}
                          currency={currency}
                        />
                      ))}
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

function AdsetPanel({
  s,
  ecommerce,
  currency,
}: {
  s: HierarchyAdset;
  ecommerce: boolean;
  currency: string;
}) {
  return (
    <div className="w-[min(100%,22rem)] shrink-0 rounded-xl border border-zinc-200 bg-zinc-50/50 sm:w-[min(100%,28rem)] lg:w-[32rem]">
      <div className="border-b border-zinc-200 px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
          Reklam seti
        </p>
        <p className="mt-0.5 text-sm font-semibold text-zinc-900">{s.adsetName}</p>
        <p className="mt-1 text-xs text-zinc-500">
          {s.ads.length} reklam · set toplamı:{" "}
          {outcomeLine(ecommerce, s.formLeads, s.messages, s.conv)} ·{" "}
          {formatTry(s.spend, currency)}
        </p>
        <div className="mt-2">
          <MetricStrip
            spend={s.spend}
            clicks={s.clicks}
            reach={s.reach}
            ecommerce={ecommerce}
            conv={s.conv}
            convValue={s.convValue}
            formLeads={s.formLeads}
            messages={s.messages}
            currency={currency}
          />
        </div>
      </div>

      {/* Aynı set altındaki reklamlar yan yana */}
      <div className="px-3 py-3">
        {s.ads.length === 0 ? (
          <p className="text-xs text-zinc-500">Bu sette reklam yok.</p>
        ) : (
          <>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
              Bu setteki reklamlar
            </p>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {s.ads.map((ad) => (
                <AdCreativeCard
                  key={ad.adId}
                  ad={ad}
                  ecommerce={ecommerce}
                  currency={currency}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
