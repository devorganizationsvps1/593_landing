"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type SectionTab = { id: string; label: string; count?: number; content: ReactNode };

/** Bölüm içi sekmeler. Ok tuşlarıyla gezilir; kapalı sekmenin seçimleri korunur. */
export default function SectionTabs({ label, tabs }: { label: string; tabs: SectionTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const base = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(e: KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + tabs.length) % tabs.length;
    setActive(tabs[next]!.id);
    refs.current[next]?.focus();
  }

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-panel-border">
        {tabs.map((t, i) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${base}-${t.id}-tab`}
              aria-selected={on}
              aria-controls={`${base}-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setActive(t.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ads-accent)] ${
                on
                  ? "border-[var(--ads-accent)] font-semibold text-[var(--ads-accent)]"
                  : "border-transparent text-panel-fg-secondary hover:text-panel-fg"
              }`}
            >
              {t.label}
              {t.count != null ? (
                <span className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${on ? "bg-[var(--ads-soft)]" : "bg-zinc-100 text-zinc-600"}`}>
                  {t.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`${base}-${t.id}`} aria-labelledby={`${base}-${t.id}-tab`} hidden={t.id !== active}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
