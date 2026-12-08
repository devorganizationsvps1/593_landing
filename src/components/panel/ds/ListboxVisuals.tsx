import { brandInitials, resolveBrandCover } from "@/lib/panel/brand-logos";
import { avatarTone } from "@/components/panel/TeamPlatformIcon";

/** Açılır liste satırlarının solundaki 24px görseller. */

/** Marka logosu (kapak ya da statik logo); yoksa baş harfler. */
export function BrandLogo({
  name,
  slug,
  coverUrl,
}: {
  name: string;
  slug: string;
  coverUrl?: string | null;
}) {
  const cover = resolveBrandCover({ slug, name, coverUrl });
  return (
    <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-zinc-100 ring-1 ring-zinc-200/70">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover.src}
          alt=""
          loading="lazy"
          draggable={false}
          className={
            cover.fit === "cover" ? "h-full w-full object-cover" : "h-full w-full bg-white object-contain p-0.5"
          }
        />
      ) : (
        <span className="text-[9px] font-bold text-zinc-500">{brandInitials(name)}</span>
      )}
    </span>
  );
}

/** Profil fotoğrafı; yoksa renkli baş harfler. */
export function PersonAvatar({
  id,
  name,
  avatarUrl,
}: {
  id: string;
  name: string;
  avatarUrl?: string | null;
}) {
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={avatarUrl} alt="" loading="lazy" draggable={false} className="size-6 shrink-0 rounded-full object-cover" />
    );
  }
  return (
    <span
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${avatarTone(id)}`}
    >
      {name.trim().slice(0, 2).toUpperCase() || "?"}
    </span>
  );
}

/** Renk / durum noktası — görselsiz seçeneklerle aynı hizada durur. */
export function ColorDot({ className = "", color }: { className?: string; color?: string }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center" aria-hidden>
      <span className={`size-2.5 rounded-full ${className}`} style={color ? { backgroundColor: color } : undefined} />
    </span>
  );
}
