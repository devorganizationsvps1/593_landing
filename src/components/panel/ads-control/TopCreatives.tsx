"use client";

/** Son 90 günün en çok dönüşüm getiren kreatifleri — kapanan reklamlar dahil. */
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Pills } from "@/components/panel/ads-control/ControlParts";
import { formatYmdTr } from "@/lib/date/tr";
import type { TenantKind } from "@/lib/panel/ads-control/core";
import type { TopCreative } from "@/lib/panel/creative-archive";
import { formatNumber, formatTry } from "@/lib/panel/format";
import {
  TOP_CREATIVE_DAYS,
  TOP_CREATIVE_LIMIT,
  sortTopCreatives,
  type TopCreativeSort,
} from "@/lib/panel/top-creatives";

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-zinc-500">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums text-zinc-900">{value}</dd>
    </div>
  );
}

function TopCard({
  item,
  rank,
  kind,
  currency,
}: {
  item: TopCreative;
  rank: number;
  kind: TenantKind;
  currency: string;
}) {
  const [broken, setBroken] = useState(false);
  const sales = kind === "ecommerce";
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="relative aspect-[4/5] bg-zinc-100">
        {item.imageUrl && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.imageUrl}
            alt={item.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="absolute inset-0 size-full object-contain"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-zinc-500">
            Görsel yok
          </div>
        )}
        <span className="absolute left-2 top-2 flex size-7 items-center justify-center rounded-full bg-[var(--ads-accent)] text-xs font-bold text-white">
          {rank}
        </span>
        <span
          className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            item.active ? "bg-emerald-50 text-emerald-700" : "bg-white text-zinc-700"
          }`}
        >
          {item.active ? "Yayında" : "Kapalı"}
        </span>
        {item.isVideo ? (
          <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
            Video
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3">
        <div>
          <p className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-900" title={item.name}>
            {item.name}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500" title={item.campaign}>
            {item.campaign}
            {item.adIds.length > 1 ? ` · ${item.adIds.length} reklamda` : ""}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          <Metric label={sales ? "Satış" : "Lead"} value={formatNumber(item.conversions, 0)} />
          <Metric
            label={sales ? "Satış maliyeti" : "Lead maliyeti"}
            value={formatTry(item.spend / item.conversions, currency)}
          />
          <Metric label="Harcama" value={formatTry(item.spend, currency)} />
          {sales ? (
            <Metric
              label="Getiri"
              value={
                item.spend > 0 && item.convValue > 0
                  ? `${formatNumber(item.convValue / item.spend, 2)}x`
                  : "—"
              }
            />
          ) : null}
        </dl>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2 text-[11px] text-zinc-500">
          <span>
            {item.firstDay === item.lastDay
              ? formatYmdTr(item.firstDay)
              : `${formatYmdTr(item.firstDay)} – ${formatYmdTr(item.lastDay)}`}
          </span>
          {item.permalinkUrl ? (
            <a
              href={item.permalinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[var(--ads-accent)] hover:underline"
            >
              Gönderiyi aç
              <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function TopCreatives({
  items,
  kind,
  currency,
}: {
  items: TopCreative[];
  kind: TenantKind;
  currency: string;
}) {
  const [sort, setSort] = useState<TopCreativeSort>("conversions");
  const sales = kind === "ecommerce";
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">
            Son {TOP_CREATIVE_DAYS} günün en iyi kreatifleri
          </h3>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            En çok {sales ? "satış" : "lead"} getiren {TOP_CREATIVE_LIMIT} kreatif, kapanan reklamlar
            dahil. Üstteki tarih ve hedef seçiminden etkilenmez.
          </p>
        </div>
        {items.length > 1 ? (
          <Pills
            ariaLabel="Sıralama"
            active={sort}
            onChange={setSort}
            options={[
              { id: "conversions" as TopCreativeSort, label: sales ? "En çok satış" : "En çok lead" },
              { id: "cost" as TopCreativeSort, label: "En düşük maliyet" },
              ...(sales ? [{ id: "roas" as TopCreativeSort, label: "En yüksek getiri" }] : []),
            ]}
          />
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-200 bg-white px-5 py-8 text-center text-sm text-zinc-500">
          Son {TOP_CREATIVE_DAYS} günde {sales ? "satış" : "lead"} getiren kreatif yok.
        </p>
      ) : (
        <ol className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          {sortTopCreatives(items, sort).map((item, i) => (
            <TopCard key={item.key} item={item} rank={i + 1} kind={kind} currency={currency} />
          ))}
        </ol>
      )}
    </section>
  );
}
