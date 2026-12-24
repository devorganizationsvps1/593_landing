"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import BrandCard from "@/components/panel/brands/BrandCard";
import { BRAND_GRID } from "@/components/panel/brands/brand-parts";
import type { BrandDirectoryRow } from "@/lib/panel/brand-directory";

const JIGGLE = ["brand-jiggle", "brand-jiggle brand-jiggle-b", "brand-jiggle brand-jiggle-c"] as const;

const dropAnimation: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0.4" } } }),
};

/** İki markanın yerini değiştirir. */
function swap(list: BrandDirectoryRow[], a: string, b: string): BrandDirectoryRow[] {
  const from = list.findIndex((row) => row.slug === a);
  const to = list.findIndex((row) => row.slug === b);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** Kart sırasını sürükleyerek değiştirme. Yalnızca aynı durumdaki markalar verilir. */
export default function BrandArrangeGrid({ brands }: { brands: BrandDirectoryRow[] }) {
  const router = useRouter();
  const [items, setItems] = useState(brands);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const active = items.find((row) => row.slug === activeSlug);

  async function persist(next: BrandDirectoryRow[], previous: BrandDirectoryRow[]) {
    setError(null);
    try {
      const res = await fetch("/api/panel/tenants/order", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slugs: next.map((row) => row.slug) }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "Sıra kaydedilemedi");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sıra kaydedilemedi");
      setItems(previous);
    }
  }

  function onDragEnd({ active: dragged, over }: DragEndEvent) {
    setActiveSlug(null);
    if (!over) return;
    const next = swap(items, String(dragged.id), String(over.id).slice("drop:".length));
    if (next === items) return;
    setItems(next);
    void persist(next, items);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-panel-fg-secondary">
        Kartı sürükleyip başka bir kartın üzerine bırakın; ikisi yer değiştirir ve sıra hemen kaydedilir.
      </p>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={(e) => setActiveSlug(String(e.active.id))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveSlug(null)}
      >
        <ul className={BRAND_GRID}>
          {items.map((row, i) => (
            <Slot key={row.slug} brand={row} index={i} />
          ))}
        </ul>
        <DragOverlay dropAnimation={dropAnimation}>
          {active ? (
            <div className="rotate-1 shadow-xl shadow-zinc-900/10">
              <BrandCard brand={active} arranging />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function Slot({ brand, index }: { brand: BrandDirectoryRow; index: number }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: brand.slug });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `drop:${brand.slug}` });
  return (
    <li
      ref={setDropRef}
      className={`rounded-[1.35rem] border-2 border-dashed p-1 transition ${
        isOver && !isDragging ? "border-panel-accent bg-panel-accent-soft" : "border-zinc-300"
      }`}
    >
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`${brand.name}, ${index + 1}. sırada`}
        className={`h-full touch-manipulation ${isDragging ? "opacity-25" : JIGGLE[index % JIGGLE.length]}`}
        style={isDragging ? undefined : { animationDelay: `${(index % 7) * -40}ms` }}
      >
        <BrandCard brand={brand} arranging />
      </div>
    </li>
  );
}
