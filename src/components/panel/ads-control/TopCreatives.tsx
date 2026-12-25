"use client";

/** Son 90 günün en çok dönüşüm getiren kreatifleri — kapanan reklamlar dahil. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CreativeLinks } from "@/components/panel/ads-control/CreativeLinks";
import { Pills } from "@/components/panel/ads-control/ControlParts";
import { metaAdsUrl } from "@/components/panel/ads-control/ControlUi";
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
  loading,
  reason,
  adsUrl,
}: {
  item: TopCreative;
  adsUrl: string | null;
  /** Eksik görsel şu an Meta'dan alınıyor. */
  loading: boolean;
  /** Alınamadıysa nedeni. */
  reason?: string;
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
          <div className="flex size-full flex-col items-center justify-center gap-1 px-4 text-center text-xs text-zinc-500">
            {loading ? "Görsel alınıyor…" : "Görsel yok"}
            {!loading && reason ? (
              <span className="line-clamp-3 text-[10px]" title={reason}>
                {reason}
              </span>
            ) : null}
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
          <CreativeLinks permalinkUrl={item.permalinkUrl} adsManagerUrl={adsUrl} />
        </div>
      </div>
    </li>
  );
}

/** Görseli olmayan kart varsa bir kez sunucudan tamamlamasını ister. */
function useFillImages(brand: string, needed: boolean) {
  const router = useRouter();
  const [state, setState] = useState<{ done: boolean; reasons: Record<string, string> }>({
    done: false,
    reasons: {},
  });
  useEffect(() => {
    if (!needed) return;
    let alive = true;
    const finish = (reasons: Record<string, string>) => {
      if (alive) setState({ done: true, reasons });
    };
    fetch("/api/panel/creative-images/fill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brand }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const d = (await res.json()) as {
          added: number;
          missing: { adId: string; reason: string }[];
        };
        finish(Object.fromEntries(d.missing.map((m) => [m.adId, m.reason])));
        if (alive && d.added > 0) router.refresh();
      })
      .catch(() => finish({}));
    return () => {
      alive = false;
    };
    // Yalnızca sekme açılışında ve marka değişince; yenilenen liste tekrar sormaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand]);
  return { loading: needed && !state.done, reasons: state.reasons };
}

export function TopCreatives({
  brand,
  accountId,
  items,
  kind,
  currency,
}: {
  brand: string;
  accountId: string | null;
  items: TopCreative[];
  kind: TenantKind;
  currency: string;
}) {
  const [sort, setSort] = useState<TopCreativeSort>("conversions");
  const sales = kind === "ecommerce";
  const { loading, reasons } = useFillImages(brand, items.some((i) => !i.stored));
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
            <TopCard
              key={`${item.key}:${item.imageUrl ?? ""}`}
              item={item}
              rank={i + 1}
              kind={kind}
              currency={currency}
              loading={loading}
              reason={reasons[item.adId]}
              adsUrl={metaAdsUrl({ accountId, level: "ad", entityId: item.adId })}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
