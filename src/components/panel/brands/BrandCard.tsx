"use client";

import { Coins, Ellipsis, Megaphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import BrandCoverUpload from "@/components/panel/BrandCoverUpload";
import ActionMenu from "@/components/panel/ds/ActionMenu";
import BrandImage from "@/components/panel/brands/BrandImage";
import { Sparkline, StatusPill, TYPE_LABEL } from "@/components/panel/brands/brand-parts";
import type { BrandDirectoryRow } from "@/lib/panel/brand-directory";
import { campaignCountText } from "@/lib/panel/campaign-status";
import { formatTry } from "@/lib/panel/format";

export default function BrandCard({
  brand,
  arranging = false,
}: {
  brand: BrandDirectoryRow;
  /** Sıralama modunda kart yalnızca sürüklenir. */
  arranging?: boolean;
}) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const href = `/brands/${encodeURIComponent(brand.slug)}`;
  const ads = campaignCountText(brand.campaigns);
  const missing = brand.spendMissing.map((p) => (p === "meta" ? "Meta" : "Google")).join(" ve ");
  const needsLook = brand.visible && (brand.health === "critical" || brand.health === "warn");

  async function toggleVisible() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/panel/tenant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantSlug: brand.slug, visible: !brand.visible }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Güncellenemedi");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Güncellenemedi");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article
      className={`relative flex h-full flex-col rounded-panel-lg border border-panel-border bg-panel-surface p-3.5 shadow-panel transition ${
        arranging ? "cursor-grab select-none active:cursor-grabbing" : "hover:border-panel-border-strong hover:shadow-panel-md"
      }`}
    >
      <div className="flex gap-3.5">
        <BrandImage
          slug={brand.slug}
          name={brand.name}
          coverUrl={brand.coverUrl}
          className={`size-[84px] ${brand.visible ? "" : "opacity-60 grayscale"}`}
        />
        <div className="min-w-0 flex-1 py-0.5">
          <h2 className={`text-[15px] font-bold leading-snug text-panel-fg ${arranging ? "" : "pr-9"}`}>
            {arranging ? (
              <span className="line-clamp-2">{brand.name}</span>
            ) : (
              // Bağlantının alanı kartın tamamını kaplar; menü üstte kalır.
              <Link
                href={href}
                title={brand.slug}
                className="line-clamp-2 after:absolute after:inset-0 after:rounded-panel-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-panel-accent"
              >
                {brand.name}
              </Link>
            )}
          </h2>
          <p className="mt-0.5 truncate text-[13px] text-panel-fg-secondary">
            {brand.type ? TYPE_LABEL[brand.type] : brand.slug}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StatusPill tone={brand.visible ? "ok" : "muted"}>{brand.visible ? "Aktif" : "Devre dışı"}</StatusPill>
            {needsLook ? (
              <span
                role="img"
                aria-label="Kontrol edilecek konu var"
                title="Kontrol edilecek konu var, ayrıntısı marka sayfasında"
                className="size-2.5 rounded-full bg-panel-warn"
              />
            ) : null}
          </div>
        </div>
      </div>

      {arranging ? null : (
        <div className="absolute right-3 top-3 z-10">
          <ActionMenu
            label={`İşlemler: ${brand.name}`}
            disabled={saving}
            items={[
              { label: "Marka sayfası", href },
              { label: "Ayarlar", href: `${href}#ayarlar` },
              { label: brand.coverUrl ? "Kapağı değiştir" : "Kapak ekle", run: () => picker.current?.click() },
              {
                label: brand.visible ? "Devre dışı bırak" : "Aktifleştir",
                danger: brand.visible,
                run: () => void toggleVisible(),
              },
            ]}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-panel-border bg-panel-surface text-panel-fg transition hover:bg-panel-surface-muted disabled:opacity-40"
          >
            <Ellipsis className="size-4" aria-hidden />
          </ActionMenu>
        </div>
      )}
      <BrandCoverUpload
        tenantSlug={brand.slug}
        brandName={brand.name}
        coverUrl={brand.coverUrl}
        variant="menu"
        pickerRef={picker}
      />
      {error ? <p role="alert" className="mt-2 text-xs text-red-700">{error}</p> : null}

      <dl className="mt-3.5 flex items-center gap-3 border-t border-panel-border pt-3">
        <Figure icon={Megaphone} label="Aktif reklam" value={ads.value} title={ads.title} />
        <span className="h-7 w-px shrink-0 bg-panel-border" aria-hidden />
        <Figure
          icon={Coins}
          label="Aylık harcama"
          value={brand.spend == null ? "Veri yok" : formatTry(brand.spend, brand.currency)}
          title={
            brand.spend == null
              ? "Bu ay için harcama verisi alınamadı"
              : `Bu ay Meta + Google harcaması${missing ? `. ${missing} verisi alınamadı, tutara dahil değil` : ""}`
          }
        />
        <div className="ml-auto">
          <Sparkline values={brand.trend} label="Son 14 tam günün günlük harcaması" />
        </div>
      </dl>
    </article>
  );
}

function Figure({
  icon: Icon,
  label,
  value,
  title,
}: {
  icon: typeof Coins;
  label: string;
  value: string;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2" title={title}>
      <Icon className="size-[18px] shrink-0 text-panel-fg" strokeWidth={1.75} aria-hidden />
      <div className="flex flex-col-reverse">
        <dt className="whitespace-nowrap text-[11px] leading-tight text-panel-fg-secondary">{label}</dt>
        <dd className="whitespace-nowrap text-sm font-bold leading-tight tabular-nums text-panel-fg">{value}</dd>
      </div>
    </div>
  );
}
