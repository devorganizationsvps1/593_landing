"use client";

import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { chipClass } from "@/components/panel/ds/buttons";

export type BrandDetailTabId =
  | "genel"
  | "butce"
  | "uyarilar"
  | "icerik"
  | "baglanti"
  | "ayarlar";

type TabDef = {
  id: BrandDetailTabId;
  label: string;
  badge?: number | null;
};

const HASH_MAP: Record<string, BrandDetailTabId> = {
  "#uyarilar": "uyarilar",
  "#ayarlar": "ayarlar",
  "#butce": "butce",
  "#icerik": "icerik",
  "#baglanti": "baglanti",
  "#genel": "genel",
};

/**
 * Marka detay — tek seferde bir bölüm. Hash (#uyarilar, #ayarlar) ile açılır.
 */
export default function BrandDetailTabs({
  tabs,
  panels,
  defaultTab = "genel",
}: {
  tabs: TabDef[];
  panels: Partial<Record<BrandDetailTabId, ReactNode>>;
  defaultTab?: BrandDetailTabId;
}) {
  const [active, setActive] = useState<BrandDetailTabId>(defaultTab);

  const syncHash = useCallback(() => {
    if (typeof window === "undefined") return;
    const fromHash = HASH_MAP[window.location.hash];
    if (fromHash && tabs.some((t) => t.id === fromHash)) {
      setActive(fromHash);
    }
  }, [tabs]);

  useEffect(() => {
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [syncHash]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (active === "uyarilar" || active === "ayarlar") {
      requestAnimationFrame(() => {
        document.getElementById(active)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }, [active]);

  function select(id: BrandDetailTabId) {
    setActive(id);
    if (typeof window === "undefined") return;
    if (id === "genel") {
      if (window.location.hash) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
      }
      return;
    }
    window.history.replaceState(null, "", `#${id}`);
  }

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap gap-1.5 border-b border-panel-border pb-3"
        role="tablist"
        aria-label="Marka bölümleri"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active === t.id}
            className={chipClass(active === t.id)}
            onClick={() => select(t.id)}
          >
            {t.label}
            {t.badge != null && t.badge > 0 ? (
              <span className="ml-1 rounded-full bg-panel-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={active} className="scroll-mt-24 space-y-5">
        {panels[active] ?? null}
      </div>
    </div>
  );
}
