"use client";

import { useState } from "react";
import { brandInitials, resolveBrandCover } from "@/lib/panel/brand-logos";

/** Marka kapağı / logosu; yoksa veya yüklenemezse baş harfler. */
export default function BrandImage({
  slug,
  name,
  coverUrl,
  className,
}: {
  slug: string;
  name: string;
  coverUrl: string | null;
  className: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const media = resolveBrandCover({ slug, name, coverUrl });
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-panel-md border border-panel-border bg-white ${className}`}
    >
      {media && media.src !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={media.src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBroken(media.src)}
          className={`size-full ${media.fit === "cover" ? "object-cover" : "object-contain p-2"}`}
        />
      ) : (
        <span className="select-none text-xl font-semibold text-panel-fg-secondary" aria-hidden>
          {brandInitials(name)}
        </span>
      )}
    </span>
  );
}
