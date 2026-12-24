import { ChevronDown, type LucideIcon } from "lucide-react";
import type { SelectHTMLAttributes } from "react";

/** Solunda ikon olan 44px yerel seçim kutusu (kontrol ekranlarının filtre satırı). */
export default function SelectBox({
  icon: Icon,
  className = "",
  children,
  ...props
}: { icon: LucideIcon } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-zinc-600" aria-hidden />
      <select
        {...props}
        className="h-11 w-full cursor-pointer appearance-none truncate rounded-xl border border-zinc-200 bg-white pl-10 pr-10 text-sm font-medium text-zinc-900 shadow-panel transition hover:border-zinc-300 disabled:cursor-wait disabled:opacity-60"
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" aria-hidden />
    </span>
  );
}
