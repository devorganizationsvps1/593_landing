import { btnSecondary } from "@/components/panel/ds/buttons";
import { GEO_STATUS, type GeoDiscoveryView, type GeoStatus } from "@/lib/panel/geo-queries";

export type DiscoveryState = GeoDiscoveryView | "loading" | "error";

const TONE = {
  good: "bg-emerald-50 text-emerald-700",
  info: "bg-sky-50 text-sky-700",
  bad: "bg-red-50 text-red-700",
  warn: "bg-amber-50 text-amber-800",
  plain: "bg-zinc-100 text-zinc-600",
} as const;

export function StatusTag({ status }: { status: GeoStatus }) {
  const s = GEO_STATUS[status];
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[s.tone]}`}>
      {s.label}
    </span>
  );
}

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-panel-border bg-panel-surface p-4 text-sm text-panel-fg-secondary">
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" className={btnSecondary} onClick={onRetry}>
        Tekrar dene
      </button>
    </div>
  );
}

/** "https://site.com/a?b" → "/a?b" */
export function pagePath(page: string): string {
  try {
    const u = new URL(page);
    return decodeURI(u.pathname) + u.search;
  } catch {
    return page;
  }
}
