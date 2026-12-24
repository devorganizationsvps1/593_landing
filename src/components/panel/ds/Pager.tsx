import { ChevronLeft, ChevronRight } from "lucide-react";

const cell =
  "inline-flex size-9 items-center justify-center rounded-lg text-[13px] font-semibold tabular-nums transition";
const arrow = `${cell} border border-panel-border bg-panel-surface text-panel-fg-secondary hover:bg-panel-surface-muted hover:text-panel-fg disabled:opacity-40`;

/** Sayfa numaraları; bulunulan sayfanın çevresinden en çok 5 numara. */
export default function Pager({
  page,
  count,
  onPage,
}: {
  page: number;
  count: number;
  onPage: (page: number) => void;
}) {
  const size = Math.min(5, count);
  const first = Math.max(1, Math.min(page - 2, count - size + 1));
  return (
    <nav aria-label="Sayfalar" className="flex items-center gap-1.5">
      <button type="button" aria-label="Önceki sayfa" disabled={page === 1} onClick={() => onPage(page - 1)} className={arrow}>
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      {Array.from({ length: size }, (_, i) => first + i).map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`Sayfa ${n}`}
          aria-current={n === page ? "page" : undefined}
          onClick={() => onPage(n)}
          className={`${cell} ${
            n === page
              ? "bg-panel-accent-soft text-panel-accent"
              : "text-panel-fg-secondary hover:bg-panel-surface-muted"
          }`}
        >
          {n}
        </button>
      ))}
      <button type="button" aria-label="Sonraki sayfa" disabled={page === count} onClick={() => onPage(page + 1)} className={arrow}>
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </nav>
  );
}
