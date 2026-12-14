"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import BrandCoverUpload from "@/components/panel/BrandCoverUpload";
import BrandVisibilityToggle from "@/components/panel/BrandVisibilityToggle";
import {
  brandInitials,
  resolveBrandCover,
} from "@/lib/panel/brand-logos";
import type { HealthStatus } from "@/lib/panel/mock-data";

export default function AgencyBrandCard({
  slug,
  name,
  visible,
  coverUrl,
  health,
  inactive,
  grabbing = false,
  settled = true,
}: {
  slug: string;
  name: string;
  visible: boolean;
  coverUrl: string | null;
  health: HealthStatus | null;
  inactive: boolean;
  grabbing?: boolean;
  settled?: boolean;
}) {
  const [cover, setCover] = useState(coverUrl);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  useEffect(() => {
    setCover(coverUrl);
  }, [coverUrl]);

  const media = resolveBrandCover({ slug, name, coverUrl: cover });
  const showMedia = media && media.src !== brokenSrc;
  const href = `/brands/${encodeURIComponent(slug)}`;
  const needsLook = !inactive && (health === "critical" || health === "warn");

  return (
    <div
      className={`group/card relative flex flex-col overflow-hidden rounded-panel-lg border bg-panel-surface transition ${
        grabbing
          ? "cursor-grab active:cursor-grabbing"
          : "hover:border-panel-border-strong hover:shadow-panel"
      } ${inactive ? "border-panel-border/80 opacity-80" : "border-panel-border"}`}
    >
      {/* Kapak / görünürlük — hover’da; düzenleme modunda her zaman */}
      <div
        className={`absolute right-2 top-2 z-10 flex flex-wrap justify-end gap-1 transition ${
          grabbing
            ? "pointer-events-none opacity-0"
            : "opacity-0 group-hover/card:opacity-100 focus-within:opacity-100"
        }`}
        data-no-dnd
        onPointerDown={(event) => event.stopPropagation()}
      >
        <BrandCoverUpload
          tenantSlug={slug}
          brandName={name}
          coverUrl={cover}
          variant="toolbar"
          onChanged={(next) => {
            setCover(next);
            setBrokenSrc(null);
          }}
        />
        <BrandVisibilityToggle
          tenantSlug={slug}
          visible={visible}
          variant="toolbar"
        />
      </div>

      <Link
        href={href}
        className={`group flex flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-panel-accent ${
          settled ? "" : "pointer-events-none"
        }`}
      >
        <div className="aspect-square w-full p-2.5 sm:p-3">
          <div
            className={`flex h-full w-full items-center justify-center overflow-hidden rounded-panel-md bg-panel-surface-muted transition duration-300 ${
              inactive ? "grayscale" : ""
            }`}
          >
            {showMedia ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={media.src}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setBrokenSrc(media.src)}
                className={
                  media.fit === "cover"
                    ? "h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    : "h-full w-full object-contain p-2.5 transition duration-300 group-hover:scale-[1.03] sm:p-3"
                }
              />
            ) : (
              <span className="select-none text-2xl font-semibold tracking-tight text-panel-fg-muted sm:text-3xl">
                {brandInitials(name)}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-0.5 px-3 pb-3.5 text-center">
          <div className="flex items-start justify-center gap-1.5">
            {needsLook ? (
              <span
                className="mt-[0.35rem] size-1.5 shrink-0 rounded-full bg-panel-warn"
                title="Kontrol edilecek konu var — detayda açıklama"
                aria-label="Kontrol edilecek konu var"
              />
            ) : null}
            <p className="line-clamp-2 text-xs font-semibold leading-snug tracking-tight text-panel-fg sm:text-sm">
              {name}
            </p>
          </div>
          <p className="truncate font-mono text-[11px] text-panel-fg-secondary">
            {slug}
          </p>
          {inactive ? (
            <p className="text-[11px] text-panel-fg-muted">Devre dışı</p>
          ) : null}
        </div>
      </Link>
    </div>
  );
}
