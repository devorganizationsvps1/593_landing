import type { CSSProperties, ReactNode } from "react";
import { formatYmdTr } from "@/lib/date/tr";
import { formatLift, type ScoredPost } from "@/lib/social-insights/analyze";
import type { BrandImage, InsightPlatform, InsightPost } from "@/lib/social-insights/types";
import SafeImage from "./SafeImage";

export const IG_GRADIENT = "linear-gradient(45deg,#FEDA75,#FA7E1E 25%,#D62976 55%,#962FBF 80%,#4F5BD5)";

export function platformStyle(platform: InsightPlatform): CSSProperties {
  return (platform === "instagram"
    ? { "--ads-accent": "#B4246B", "--ads-soft": "#FCEFF5" }
    : { "--ads-accent": "#C00000", "--ads-soft": "#FDF0F0" }) as CSSProperties;
}

export function SampleNotice() {
  return (
    <p className="rounded-panel-md bg-panel-surface-muted px-4 py-2 text-xs text-panel-fg-secondary">
      Hesaplar ve sayılar örnektir. Bir marka Instagram veya YouTube hesabını bağlayınca burada kendi verisi görünür.
    </p>
  );
}

/** Profil fotoğrafı → Markalar panelindeki görsel → baş harfler. */
export function Avatar({ name, src, brandImage, platform, className }: { name: string; src: string | null; brandImage: BrandImage | null; platform: InsightPlatform; className: string }) {
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toLocaleUpperCase("tr-TR");
  return (
    <span className={`block shrink-0 rounded-full ${platform === "instagram" ? "p-[3px]" : ""} ${className}`} style={platform === "instagram" ? { background: IG_GRADIENT } : undefined} aria-hidden>
      <span className={`flex size-full items-center justify-center overflow-hidden rounded-full bg-[#2B3A35] font-semibold text-white [container-type:size] ${platform === "instagram" ? "border-[3px] border-white" : ""}`}>
        <SafeImage
          src={src}
          className="size-full object-cover"
          fallback={
            <SafeImage
              src={brandImage?.src ?? null}
              className={`size-full ${brandImage?.fit === "contain" ? "bg-white object-contain p-[12%]" : "object-cover"}`}
              fallback={<span className="text-[34cqw]">{initials}</span>}
            />
          }
        />
      </span>
    </span>
  );
}

const COVERS = [
  ["#2F4A43", "#F2EBDD"], ["#D9C7A7", "#33291B"], ["#8C3B24", "#FBEDE4"], ["#C9D3CC", "#22332C"],
  ["#1F2A3A", "#E9E4D8"], ["#E3A94F", "#33230A"], ["#6D7A52", "#F6F3E6"], ["#EADFD3", "#5B2E1E"],
] as const;

/** Kapak görseli; yoksa başlığı taşıyan düz renkli kapak çizilir. */
export function Cover({ post, className = "" }: { post: InsightPost; className?: string }) {
  const n = [...post.title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const [bg, fg] = COVERS[n % COVERS.length]!;
  const drawn = (
    <span className={`flex size-full [container-type:inline-size] ${n % 3 === 1 ? "items-center" : "items-start"} ${className}`} style={{ background: bg, color: fg }} aria-hidden>
      <span className="w-full p-[9cqw] pt-[17cqw] text-left text-[max(10px,10.5cqw)] font-semibold leading-[1.12] tracking-tight [text-wrap:balance]">{post.title}</span>
    </span>
  );
  return <SafeImage src={post.thumbUrl} lazy className={`size-full object-cover ${className}`} fallback={drawn} />;
}

/** Kapağı gönderinin kendi sayfasına bağlar; panelde video oynatılmaz. */
export function PostLink({ post, platform, className, children }: { post: InsightPost; platform: InsightPlatform; className: string; children: ReactNode }) {
  if (!post.url) return <div className={className}>{children}</div>;
  const site = platform === "youtube" ? "YouTube" : "Instagram";
  return (
    <a
      href={post.url}
      target="_blank"
      rel="noopener noreferrer"
      title={`${site}'da aç`}
      aria-label={`${post.title}: ${site}'da aç (yeni sekme)`}
      className={`${className} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ads-accent)]`}
    >
      {children}
    </a>
  );
}

/** "Normalin 3,4 katı" — yalnız tutan içerikte dolu, diğerlerinde sade. */
export function LiftBadge({ post, long = false }: { post: ScoredPost; long?: boolean }) {
  if (post.lift == null) return long ? <span className="text-xs text-panel-fg-secondary">Yeni paylaşıldı, henüz değerlendirilmedi</span> : null;
  if (!post.winner && !long) return null;
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${post.winner ? "bg-[var(--ads-accent)] text-white" : "bg-zinc-100 text-zinc-700"}`}>
      {long ? `Normalin ${formatLift(post.lift)} katı` : `${formatLift(post.lift)}x`}
    </span>
  );
}

/** Gönderi reklamda kullanıldıysa kapaktaki işaret. */
export function AdBadge({ post }: { post: InsightPost }) {
  if (!post.ad) return null;
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${post.ad.active ? "bg-emerald-700 text-white" : "bg-white text-zinc-800"}`}>
      {post.ad.active ? "Reklamda" : "Reklama çıktı"}
    </span>
  );
}

export const dateTr = (iso: string) => formatYmdTr(new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(0, 10));
export const timeTr = (iso: string) => new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(11, 16);
export const durationTr = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export const compactTr = (n: number | null) => n == null ? "—" : new Intl.NumberFormat("tr-TR", { notation: n >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);

export function Count({ value, label }: { value: ReactNode; label: string }) {
  return (
    <span className="flex flex-col items-center text-sm text-panel-fg-secondary sm:flex-row sm:gap-1.5 sm:text-base">
      <strong className="font-semibold tabular-nums text-panel-fg">{value}</strong> {label}
    </span>
  );
}
