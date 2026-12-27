"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type Slide = { title: string; body: ReactNode };

/** Bölümler arası boşluk (gap-4), px. */
const SLIDE_GAP = 16;

/** Kart altındaki bölümler: kaydırarak ya da oklarla gezilir. */
export default function CardSlider({ slides }: { slides: Slide[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const go = (i: number) => {
    const el = track.current;
    el?.scrollTo({ left: i * (el.clientWidth + SLIDE_GAP) });
  };
  const arrow =
    "flex size-7 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 hover:border-zinc-400 disabled:opacity-35 disabled:hover:border-zinc-200";
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p aria-live="polite" className="min-w-0 truncate text-xs font-semibold text-zinc-800">
          {slides[index]?.title}
        </p>
        {slides.length > 1 ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Önceki bölüm"
              disabled={index === 0}
              onClick={() => go(index - 1)}
              className={arrow}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="text-[11px] tabular-nums text-zinc-500">
              {index + 1}/{slides.length}
            </span>
            <button
              type="button"
              aria-label="Sonraki bölüm"
              disabled={index === slides.length - 1}
              onClick={() => go(index + 1)}
              className={arrow}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / (el.clientWidth + SLIDE_GAP)));
        }}
        className="mt-2 flex gap-4 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] motion-safe:scroll-smooth [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div
            key={s.title}
            role="group"
            aria-label={s.title}
            inert={i !== index}
            className="w-full shrink-0 snap-start space-y-3"
          >
            {s.body}
          </div>
        ))}
      </div>
    </div>
  );
}
