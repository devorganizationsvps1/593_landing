import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Markalar listesi ve marka detayının ortak parçaları. */

export const TYPE_LABEL = { ecommerce: "E-ticaret", lead: "Lead" } as const;

/** 1536 px ve üstünde dört kart yan yana. */
export const BRAND_GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

export function StatCard({
  icon: Icon,
  tone,
  label,
  value,
  note,
  title,
  highlight = false,
  compact = false,
}: {
  icon: LucideIcon;
  /** Simge kutusunun zemin ve çizgi rengi. */
  tone: string;
  label: string;
  value: string;
  note?: ReactNode;
  title?: string;
  highlight?: boolean;
  /** Dar sütunda (marka sayfası) küçük simge ve rakam. */
  compact?: boolean;
}) {
  return (
    <div
      title={title}
      className={`flex items-center ${compact ? "gap-3" : "gap-4"} rounded-panel-lg border border-panel-border p-4 shadow-panel ${
        highlight ? "bg-gradient-to-br from-red-50 to-white" : "bg-panel-surface"
      }`}
    >
      <span className={`hidden shrink-0 items-center justify-center rounded-2xl sm:flex ${compact ? "size-11" : "size-14"} ${tone}`} aria-hidden>
        <Icon className={compact ? "size-6" : "size-7"} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] font-medium text-panel-fg">{label}</dt>
        <dd className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className={`${compact ? "text-[23px]" : "text-[26px]"} font-bold leading-none tracking-tight tabular-nums text-panel-fg`}>{value}</span>
          {note}
        </dd>
      </div>
    </div>
  );
}

export function StatusPill({
  tone,
  children,
  title,
}: {
  tone: "ok" | "warn" | "muted";
  children: ReactNode;
  title?: string;
}) {
  const [box, dot] = {
    ok: ["bg-emerald-50 text-emerald-700", "bg-emerald-600"],
    warn: ["bg-amber-50 text-amber-800", "bg-amber-500"],
    muted: ["bg-zinc-100 text-zinc-600", "bg-zinc-400"],
  }[tone];
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${box}`}
    >
      <span className={`size-2 rounded-full ${dot}`} aria-hidden />
      {children}
    </span>
  );
}

/** Eksen ve etiket taşımayan küçük eğilim çizgisi; çekilmemiş günler (null) çizilmez. */
export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const w = 64;
  const h = 26;
  const known = values.flatMap((v, i) => (v == null ? [] : [{ v, i }]));
  if (known.length < 2) {
    return <span className="whitespace-nowrap text-[11px] text-panel-fg-secondary" title={label}>Grafik verisi yok</span>;
  }
  const max = Math.max(...known.map((p) => p.v), 0);
  const flat = max <= 0;
  const points = known
    .map(({ v, i }) => {
      const x = (i / (values.length - 1)) * (w - 4) + 2;
      const y = flat ? h - 6 : h - 3 - (Math.max(v, 0) / max) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="h-7 w-16 shrink-0">
      <title>{label}</title>
      <polyline
        points={points}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={flat ? "stroke-zinc-300" : "stroke-emerald-600"}
      />
    </svg>
  );
}
