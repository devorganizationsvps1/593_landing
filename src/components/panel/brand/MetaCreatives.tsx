"use client";

/** Yayındaki kreatifler: her kampanya bir kart, içinde setleri ve reklam görselleri. */
import { useState } from "react";
import { Megaphone } from "lucide-react";
import { MetaAdCard } from "@/components/panel/MetaCampaignHierarchy";
import { accentChip } from "@/components/panel/brand/parts";
import { formatTry } from "@/lib/panel/format";
import type { CreativeCampaign } from "@/lib/panel/meta-creatives";
import { displayCampaignName } from "@/lib/panel/metrics/lead";

export default function MetaCreatives({
  groups,
  currency,
  ecommerce,
}: {
  groups: CreativeCampaign[];
  currency: string;
  ecommerce: boolean;
}) {
  const [campaign, setCampaign] = useState<string | null>(null);
  if (groups.length === 0) {
    return <p className="text-sm text-panel-fg-secondary">Şu an yayında kreatif yok.</p>;
  }
  const nameOf = (g: CreativeCampaign) => displayCampaignName(g.name) || g.name;
  const selected = groups.some((g) => g.key === campaign) ? campaign : null;

  return (
    <div className="space-y-3">
      {groups.length > 1 ? (
        <div role="group" aria-label="Kampanya seçimi" className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-pressed={selected === null} onClick={() => setCampaign(null)} className={accentChip(selected === null)}>
            Tüm kampanyalar
          </button>
          {groups.map((g) => (
            <button
              key={g.key}
              type="button"
              title={g.name}
              aria-pressed={selected === g.key}
              onClick={() => setCampaign(g.key)}
              className={`${accentChip(selected === g.key)}`}
            >
              <span className="truncate">{nameOf(g)}</span> ({g.adCount})
            </button>
          ))}
        </div>
      ) : null}

      {groups
        .filter((g) => selected === null || g.key === selected)
        .map((g) => (
          <article
            key={g.key}
            className="overflow-hidden rounded-2xl border border-panel-border bg-panel-surface shadow-panel"
          >
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-zinc-100 px-4 py-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <Megaphone className="size-6 shrink-0 text-[var(--ads-accent)]" strokeWidth={1.9} aria-hidden />
                <div className="min-w-0">
                  <p className="text-xs text-panel-fg-secondary">Kampanya</p>
                  <h3 className="text-base font-bold tracking-tight text-panel-fg [overflow-wrap:anywhere]" title={g.name}>
                    {nameOf(g)}
                  </h3>
                </div>
              </div>
              <p className="text-xs tabular-nums text-panel-fg-secondary">
                {g.sets.length} set, {g.adCount} kreatif, {formatTry(g.spend, currency)}
              </p>
            </header>
            <div className="divide-y divide-zinc-100">
              {g.sets.map((s) => (
                <section key={s.key} className="px-4 py-4 sm:px-5">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0">
                      <p className="text-xs text-panel-fg-secondary">Reklam seti</p>
                      <h4 className="text-sm font-bold text-panel-fg [overflow-wrap:anywhere]">{s.name}</h4>
                    </div>
                    <p className="text-xs tabular-nums text-panel-fg-secondary">
                      {s.ads.length} kreatif, {formatTry(s.spend, currency)}
                    </p>
                  </div>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {s.ads.map((ad) => (
                      <MetaAdCard key={ad.adId} ad={ad} currency={currency} ecommerce={ecommerce} traffic={g.traffic} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </article>
        ))}
    </div>
  );
}
