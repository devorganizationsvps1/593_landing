"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  SPECIAL_DAY_DOT,
  specialDaysOn,
  type SpecialDay,
  type SpecialDayKind,
} from "@/lib/date/special-days";

/**
 * Takvimlerde hangi özel gün gruplarının gösterileceği. Tercih tarayıcıda
 * saklanır ve içerik takvimiyle tüm tarih seçiciler arasında ortaktır.
 */

export type SpecialGroup = "official" | "religious" | "observance";

export const SPECIAL_GROUPS: Array<{ id: SpecialGroup; label: string; short: string; dot: string }> = [
  { id: "official", label: "Resmî tatiller", short: "Resmî", dot: SPECIAL_DAY_DOT.holiday },
  { id: "religious", label: "Dini günler", short: "Dini", dot: SPECIAL_DAY_DOT.religious },
  { id: "observance", label: "Özel günler", short: "Özel", dot: SPECIAL_DAY_DOT.observance },
];

const GROUP_OF: Record<SpecialDayKind, SpecialGroup> = {
  holiday: "official",
  half: "official",
  religious: "religious",
  observance: "observance",
};

export type SpecialsOf = (key: string) => SpecialDay[];

/** İpucu metni: "Ad · Ad (yarım gün)". */
export function specialLabel(list: SpecialDay[]): string {
  return list.map((s) => (s.kind === "half" ? `${s.name} (yarım gün)` : s.name)).join(" · ");
}

const STORAGE_KEY = "panel.takvim.gizliOzelGunler";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function read(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function write(next: Set<SpecialGroup>) {
  try {
    window.localStorage.setItem(STORAGE_KEY, [...next].join(","));
  } catch {
    /* gizli mod vb. — yok say */
  }
  listeners.forEach((l) => l());
}

/** Sunucuda ve ilk boyamada tüm gruplar görünür (hidrasyon güvenli). */
export function useSpecialDaysFilter() {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const hidden = useMemo(() => new Set(raw.split(",").filter(Boolean) as SpecialGroup[]), [raw]);
  const toggle = useCallback(
    (g: SpecialGroup) => {
      const next = new Set(hidden);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      write(next);
    },
    [hidden],
  );
  const showAll = useCallback(() => write(new Set()), []);
  const specialsOf = useCallback<SpecialsOf>(
    (k) =>
      hidden.size === 0 ? specialDaysOn(k) : specialDaysOn(k).filter((s) => !hidden.has(GROUP_OF[s.kind])),
    [hidden],
  );
  return { hidden, toggle, showAll, specialsOf };
}
