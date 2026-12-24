import { ArrowDown, ArrowUp, LayoutGrid, Search, Wallet, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Ga4Mark, GoogleAdsMark, GtmMark, MetaMark } from "@/components/panel/ds/BrandMarks";

/** Marka panelinin küçük ortak parçaları (Meta / Google kontrol görünümüyle aynı dil). */

export type BrandTheme = "home" | "meta" | "google" | "web" | "seo" | "gtm" | "budget";

const META_PURPLE = "#7C3AED";

/** Sayfa başlığı ve vurgu rengi. Parçalar `--ads-accent` / `--ads-soft` okur. */
const THEME: Record<BrandTheme, { title: string; sub: string; accent: string; soft: string; icon?: LucideIcon }> = {
  home: { title: "Genel bakış", sub: "Tüm reklam kanallarınızın özeti", accent: "#1C2057", soft: "#EEF0FA", icon: LayoutGrid },
  meta: { title: "Meta reklamları", sub: "Facebook ve Instagram performansınız", accent: "#6D28D9", soft: "#F4EFFE" },
  google: { title: "Google reklamları", sub: "Google Ads performansınız", accent: "#1A66E0", soft: "#EDF4FF" },
  web: { title: "Web sitesi", sub: "Ziyaretçileriniz ve geldikleri kanallar", accent: "#15803D", soft: "#ECFDF3" },
  seo: { title: "SEO - GEO", sub: "Google arama ve yapay zeka görünürlüğünüz", accent: "#1A66E0", soft: "#EDF4FF", icon: Search },
  gtm: { title: "GTM", sub: "Google Tag Manager konteyneri ve site doğrulaması", accent: "#1A66E0", soft: "#EDF4FF" },
  budget: { title: "Bütçe", sub: "Harcamanızın kanallara dağılımı", accent: "#1C2057", soft: "#EEF0FA", icon: Wallet },
};

/**
 * Marka panelinde Meta her yerde mor. Google kendi sayfasında mavi, Meta ile aynı
 * grafikteyken turuncu: mor ile mavi renk körlüğünde ayırt edilemiyor (ΔE 2,8).
 */
export function themeStyle(theme: BrandTheme): CSSProperties {
  const t = THEME[theme];
  return {
    "--ads-accent": t.accent,
    "--ads-soft": t.soft,
    "--panel-meta": META_PURPLE,
    ...(theme === "google" ? { "--panel-google": "#1A73E8" } : {}),
    // Halka dilimleri: aynı beş renk, mavi ile mor hiçbir zaman art arda gelmez.
    "--cat-1": theme === "meta" ? META_PURPLE : "#1877F2",
    "--cat-2": "#E37400",
    "--cat-4": theme === "meta" ? "#1877F2" : META_PURPLE,
  } as CSSProperties;
}

function Mark({ theme }: { theme: BrandTheme }) {
  if (theme === "google") return <GoogleAdsMark className="size-12 shrink-0" />;
  if (theme === "web") return <Ga4Mark className="size-12 shrink-0" />;
  if (theme === "gtm") return <GtmMark className="size-12 shrink-0" />;
  const { icon: Icon, accent } = THEME[theme];
  return (
    <span
      className="flex size-14 shrink-0 items-center justify-center rounded-2xl text-white"
      style={{ background: theme === "meta" ? META_PURPLE : accent }}
      aria-hidden
    >
      {Icon ? <Icon className="size-7" strokeWidth={1.9} /> : <MetaMark className="size-9 [&>path]:fill-white" />}
    </span>
  );
}

/** Dar ekranda başlık üst çubukta yazdığı için burada gizlenir. */
export function BrandPageHeader({ theme, right }: { theme: BrandTheme; right?: ReactNode }) {
  const t = THEME[theme];
  return (
    <div className={`${right ? "flex" : "hidden lg:flex"} flex-wrap items-center justify-between gap-4`}>
      <div className="hidden items-center gap-4 lg:flex">
        <Mark theme={theme} />
        <div>
          <h2 className="text-[28px] font-bold leading-tight tracking-tight text-panel-fg">{t.title}</h2>
          <p className="text-sm text-panel-fg-secondary">{t.sub}</p>
        </div>
      </div>
      {right}
    </div>
  );
}

/** Yüzde değişim rozeti; ok gerçek yönü, renk iyi / kötüyü gösterir. */
export function DeltaPill({
  value,
  invert,
  neutral,
}: {
  value: number | null | undefined;
  /** Artış kötü (maliyet). */
  invert?: boolean;
  /** Yönsüz metrik (harcama) — gri. */
  neutral?: boolean;
}) {
  if (value == null || !Number.isFinite(value)) return null;
  const up = value > 0;
  const tone =
    neutral || value === 0
      ? "bg-zinc-100 text-zinc-600"
      : up !== Boolean(invert)
        ? "bg-emerald-50 text-emerald-700"
        : "bg-red-50 text-red-700";
  const Arrow = up ? ArrowUp : ArrowDown;
  const pct = new Intl.NumberFormat("tr-TR", {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value / 100);
  return (
    <span
      title="Önceki döneme göre"
      className={`inline-flex w-fit items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${tone}`}
    >
      {pct}
      {value === 0 ? null : <Arrow className="size-3" strokeWidth={2.5} aria-hidden />}
    </span>
  );
}

/** Filtre / sıralama hapı; seçili olan sayfanın vurgu renginde. */
export function accentChip(active: boolean): string {
  return `inline-flex min-h-8 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ads-accent)] ${
    active
      ? "border-[var(--ads-accent)] bg-[var(--ads-soft)] text-[var(--ads-accent)]"
      : "border-panel-border bg-white text-panel-fg hover:border-zinc-300"
  }`;
}
