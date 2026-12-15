"use client";

import FilterListbox from "@/components/panel/ds/FilterListbox";
import { BrandLogo } from "@/components/panel/ds/ListboxVisuals";
import CreativeImage from "@/components/panel/CreativeImage";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { chipClass, fieldClass } from "@/components/panel/ds/buttons";
import Link from "next/link";
import { Suspense, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone, Search } from "lucide-react";
import { brandInitials, resolveBrandCover } from "@/lib/panel/brand-logos";
import type {
  ActiveCampaign,
  ActiveCampaignBrand,
  ActiveCampaignProvider,
  ActiveCampaignsSnapshot,
  ActiveCreative,
} from "@/lib/panel/active-campaigns";
import { displayCampaignName } from "@/lib/panel/metrics/lead";
import { formatNumber, formatTry } from "@/lib/panel/format";

type ProviderFilter = "" | ActiveCampaignProvider;
type SortKey = "spend" | "name";

function normalize(s: string): string {
  return s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function matchesBrand(
  brand: ActiveCampaignBrand,
  q: string,
  provider: ProviderFilter,
): boolean {
  if (provider === "meta" && brand.creatives.length === 0 && !brand.campaigns.some((c) => c.provider === "meta")) {
    return false;
  }
  if (provider === "google" && !brand.campaigns.some((c) => c.provider === "google")) {
    return false;
  }
  if (!q) return true;
  const hay = normalize(
    [
      brand.name,
      ...brand.campaigns.flatMap((c) => [c.name, c.sourceName, c.parentCampaignName]),
      ...brand.creatives.flatMap((c) => [c.adName, c.campaignName, c.adsetName]),
    ].join(" "),
  );
  return q.split(/\s+/).every((w) => hay.includes(w));
}

function BrandAvatar({ brand }: { brand: ActiveCampaignBrand }) {
  const media = resolveBrandCover({ slug: brand.slug, name: brand.name, coverUrl: brand.coverUrl });
  if (media) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={media.src}
        alt=""
        className={`size-11 shrink-0 rounded-xl border border-panel-border bg-panel-surface ${
          media.fit === "contain" ? "object-contain p-1" : "object-cover"
        }`}
      />
    );
  }
  return (
    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-panel-fg text-sm font-bold text-panel-fg-inverse">
      {brandInitials(brand.name)}
    </span>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-panel-md border border-panel-border bg-panel-surface px-4 py-3">
      <p className="text-xs font-medium text-panel-fg-secondary">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-panel-fg">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-panel-fg-secondary">{hint}</p> : null}
    </div>
  );
}

/** Kampanya adlarından kısa özet satırı (tekrarları temizler). */
function campaignBrief(brand: ActiveCampaignBrand): string {
  const liveMeta = brand.campaigns.filter((c) => c.provider === "meta" && c.live !== false);
  const names = new Set<string>();
  for (const c of liveMeta.length ? liveMeta : brand.campaigns) {
    const parent = c.parentCampaignName
      ? displayCampaignName(c.parentCampaignName)
      : "";
    const own = displayCampaignName(c.name);
    const label = parent || own;
    if (label) names.add(label);
    if (names.size >= 4) break;
  }
  for (const cr of brand.creatives) {
    if (names.size >= 4) break;
    const n = displayCampaignName(cr.campaignName);
    if (n) names.add(n);
  }
  const list = [...names];
  if (list.length === 0) return "Aktif yayın özeti henüz yok.";
  return list.join(" · ");
}

function CreativeSlider({ creatives }: { creatives: ActiveCreative[] }) {
  const scroller = useRef<HTMLDivElement>(null);

  function scrollBy(dir: -1 | 1) {
    const el = scroller.current;
    if (!el) return;
    // ~2 büyük kreatif kartı kaydır
    el.scrollBy({ left: dir * Math.min(el.clientWidth * 0.85, 560), behavior: "smooth" });
  }

  if (creatives.length === 0) {
    return (
      <p className="rounded-panel-md border border-dashed border-panel-border bg-panel-surface-muted/50 px-4 py-8 text-center text-sm text-panel-fg-secondary">
        Yayında görselli Meta kreatif yok. Sync sonrası burada görünür.
      </p>
    );
  }

  return (
    <div className="relative">
      {creatives.length > 2 ? (
        <>
          <button
            type="button"
            aria-label="Önceki kreatifler"
            onClick={() => scrollBy(-1)}
            className="absolute left-0 top-[42%] z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-panel-border bg-panel-surface/95 text-panel-fg shadow-panel hover:bg-panel-surface-muted sm:left-1 sm:size-10"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Sonraki kreatifler"
            onClick={() => scrollBy(1)}
            className="absolute right-0 top-[42%] z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-panel-border bg-panel-surface/95 text-panel-fg shadow-panel hover:bg-panel-surface-muted sm:right-1 sm:size-10"
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </>
      ) : null}
      <div
        ref={scroller}
        className="flex gap-4 overflow-x-auto scroll-smooth px-1 py-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-5"
      >
        {creatives.map((cr) => {
          const title =
            displayCampaignName(cr.campaignName) ||
            displayCampaignName(cr.adName) ||
            cr.adName;
          return (
            <article
              key={cr.adId}
              className="w-[12.5rem] shrink-0 overflow-hidden rounded-panel-md border border-panel-border bg-panel-surface sm:w-[15.5rem] lg:w-[17rem]"
              title={cr.adName}
            >
              <CreativeImage
                src={cr.imageUrl}
                fallback={cr.thumbnailUrl}
                href={cr.permalinkUrl}
                title={cr.adName}
              />
              <p className="line-clamp-2 px-3 py-2.5 text-xs font-medium leading-snug text-panel-fg sm:text-sm">
                {title}
              </p>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Kampanyalar — marka satırı + yayındaki kreatif slider.
 * Amaç: “şu an hangi teklif / görseller yayında?” (KPI tablosu değil).
 */
export default function ActiveCampaignsBoard({
  snapshot,
  rangeLabel,
}: {
  snapshot: ActiveCampaignsSnapshot;
  rangeLabel: string;
}) {
  const { brands, totals } = snapshot;
  const [query, setQuery] = useState("");
  const [brandId, setBrandId] = useState("");
  const [provider, setProvider] = useState<ProviderFilter>("");
  const [sort, setSort] = useState<SortKey>("spend");

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    const out: ActiveCampaignBrand[] = [];
    for (const b of brands) {
      if (brandId && b.id !== brandId) continue;
      if (!matchesBrand(b, q, provider)) continue;
      const campaigns =
        provider
          ? b.campaigns.filter((c) => c.provider === provider)
          : b.campaigns;
      out.push({
        ...b,
        campaigns,
        creatives: provider === "google" ? [] : b.creatives,
        spend: campaigns.reduce((s, c) => s + c.spend, 0),
        spendMonth: campaigns.reduce((s, c) => s + c.spendMonth, 0),
      });
    }
    out.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "tr")
        : b.spend - a.spend || a.name.localeCompare(b.name, "tr"),
    );
    return out;
  }, [brands, brandId, provider, query, sort]);

  const filtered = Boolean(query || brandId || provider);
  const creativeShown = visible.reduce((s, b) => s + b.creatives.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-panel-fg">
            Kampanyalar
          </h1>
          <p className="mt-1 text-sm text-panel-fg-secondary">
            Markaların şu an yayındaki kreatifleri · {rangeLabel}
          </p>
        </div>
      </div>

      <Suspense fallback={null}>
        <PeriodFilterBar label={rangeLabel} />
      </Suspense>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Marka" value={formatNumber(totals.brands)} />
        <Stat
          label="Yayındaki kreatif"
          value={formatNumber(totals.creatives)}
          hint="Meta · görselli aktif reklam"
        />
        <Stat
          label="Dönem harcaması"
          value={formatTry(totals.spend)}
          hint={`bu ay ${formatTry(totals.spendMonth)}`}
        />
        <Stat
          label="Aktif satır"
          value={formatNumber(totals.campaigns)}
          hint={`${totals.meta} Meta set · ${totals.google} Google`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-panel-fg-muted"
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Marka veya kampanya ara"
            className={`${fieldClass} w-64 pl-9`}
          />
        </label>
        <FilterListbox
          variant="field"
          label="Marka filtresi"
          emptyLabel="Tüm markalar"
          className={fieldClass}
          value={brandId}
          onChange={setBrandId}
          options={brands.map((b) => ({
            value: b.id,
            label: `${b.name} (${b.creatives.length || b.campaigns.length})`,
            leading: (
              <BrandLogo name={b.name} slug={b.slug} coverUrl={b.coverUrl} />
            ),
          }))}
        />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["", "Tümü"],
              ["meta", "Meta"],
              ["google", "Google Ads"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v || "all"}
              type="button"
              className={chipClass(provider === v)}
              onClick={() => setProvider(v)}
            >
              {label}
            </button>
          ))}
        </div>
        <FilterListbox
          variant="field"
          label="Sıralama"
          emptyLabel={null}
          className={`${fieldClass} ml-auto`}
          value={sort}
          onChange={(v) => setSort(v as SortKey)}
          options={[
            { value: "spend", label: "Harcamaya göre" },
            { value: "name", label: "Ada göre" },
          ]}
        />
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-panel-lg border border-dashed border-panel-border bg-panel-surface px-6 py-14 text-center">
          <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-panel-surface-muted text-panel-fg-secondary">
            <Megaphone className="size-5" aria-hidden />
          </span>
          <p className="text-sm font-semibold text-panel-fg">
            {filtered ? "Filtreye uyan marka yok" : "Yayında kampanya görünmüyor"}
          </p>
          <p className="mt-1 max-w-sm text-sm text-panel-fg-secondary">
            {filtered
              ? "Arama ya da filtreleri temizleyip tekrar deneyin."
              : "Aktif Meta reklam veya dönem harcaması olan kampanya bulunamadı."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-panel-fg-secondary">
            {visible.length} marka
            {creativeShown > 0 ? ` · ${creativeShown} kreatif` : ""}
          </p>
          {visible.map((b) => {
            const liveCount = b.campaigns.filter((c) => c.live === true).length;
            const googleCount = b.campaigns.filter((c) => c.provider === "google").length;
            return (
              <section
                key={b.id}
                className="overflow-hidden rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel"
              >
                <header className="flex flex-wrap items-center gap-3 border-b border-panel-border px-4 py-3 sm:px-5">
                  <BrandAvatar brand={b} />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/brands/${encodeURIComponent(b.slug)}`}
                      className="text-base font-semibold text-panel-fg hover:text-panel-accent hover:underline"
                    >
                      {b.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-panel-fg-secondary">
                      {b.creatives.length > 0
                        ? `${b.creatives.length} yayında kreatif`
                        : liveCount > 0
                          ? `${liveCount} yayında satır`
                          : `${b.campaigns.length} kampanya satırı`}
                      {b.spend > 0
                        ? ` · dönem ${formatTry(b.spend, b.currency)}`
                        : ""}
                      {googleCount > 0 ? ` · ${googleCount} Google` : ""}
                    </p>
                  </div>
                  <Link
                    href={`/brands/${encodeURIComponent(b.slug)}`}
                    className="inline-flex items-center gap-1 rounded-panel-btn border border-panel-border px-3 py-1.5 text-xs font-semibold text-panel-fg-secondary transition hover:border-panel-fg hover:text-panel-fg"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    Marka
                  </Link>
                </header>

                <div className="space-y-3 px-4 py-4 sm:px-5">
                  {provider !== "google" ? (
                    <CreativeSlider creatives={b.creatives} />
                  ) : null}

                  {provider === "google" || b.creatives.length === 0 ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {b.campaigns
                        .filter((c) =>
                          provider ? c.provider === provider : true,
                        )
                        .slice(0, 8)
                        .map((c: ActiveCampaign) => (
                          <li
                            key={`${c.provider}:${c.campaignId}`}
                            className="rounded-md border border-panel-border bg-panel-surface-muted px-2.5 py-1 text-xs text-panel-fg"
                            title={c.sourceName}
                          >
                            {c.name}
                          </li>
                        ))}
                    </ul>
                  ) : null}

                  <p className="text-sm leading-relaxed text-panel-fg-secondary">
                    {campaignBrief(b)}
                  </p>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
