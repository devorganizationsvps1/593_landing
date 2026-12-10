import type { ReactNode } from "react";
import type { Finding, Severity } from "@/lib/panel/ads-control/rules";
import { formatNumber } from "@/lib/panel/format";

/** Meta ve Google kontrol ekranlarının ortak parçaları (salt görüntü). */

export const pct = (v: number | null, d = 2) =>
  v == null ? "–" : `${formatNumber(v, d)}%`;
export const dash = (v: number | null, f: (n: number) => string) =>
  v == null ? "–" : f(v);

export const SEVERITY_DOT: Record<Severity, string> = {
  critical: "bg-red-500",
  warning: "bg-amber-500",
  info: "bg-sky-400",
  positive: "bg-emerald-500",
};

/** Kural kitabı teşhisleri: EĞER → TEŞHİS → AKSİYON. */
export function Findings({
  items,
  fallback,
}: {
  items: Finding[];
  fallback?: { reasons: string[] };
}) {
  if (items.length === 0) {
    if (fallback && fallback.reasons.length > 0) {
      return <span className="text-[11px] text-zinc-500">{fallback.reasons.join(" · ")}</span>;
    }
    return <span className="text-zinc-300">–</span>;
  }
  return (
    <ul className="min-w-[280px] max-w-[460px] space-y-1.5">
      {items.map((f) => (
        <li key={f.code} className="flex gap-2 text-[11px] leading-snug">
          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[f.severity]}`} />
          <span>
            <span className="font-medium text-zinc-800">{f.title}</span>
            <span className="block text-zinc-500">→ {f.action}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Delta({
  cur,
  prev,
  inverse,
}: {
  cur: number | null;
  prev: number | null;
  inverse?: boolean;
}) {
  if (cur == null || prev == null || prev === 0) return null;
  const ch = ((cur - prev) / prev) * 100;
  if (Math.abs(ch) < 0.5) return null;
  const bad = inverse ? ch > 0 : ch < 0;
  return (
    <span className={`ml-1 text-[11px] ${bad ? "text-red-600" : "text-emerald-600"}`}>
      {ch > 0 ? "▲" : "▼"}
      {formatNumber(Math.abs(ch), 0)}%
    </span>
  );
}

export function Stat({
  label,
  value,
  delta,
}: {
  label: string;
  value: string;
  delta?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 text-base font-semibold tabular-nums">
        {value}
        {delta}
      </p>
    </div>
  );
}

export function Th({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <th
      className={`whitespace-nowrap px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-zinc-500 ${right ? "text-right" : "text-left"}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <td className={`px-3 py-2 align-top tabular-nums ${right ? "text-right" : "text-left"}`}>
      {children}
    </td>
  );
}
