"use client";

import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Bell,
  ChartNoAxesColumn,
  Images,
  Layers,
  LayoutGrid,
  Link2,
  Megaphone,
  Settings,
  Sparkles,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type BrandDetailTabId =
  | "genel"
  | "kampanyalar"
  | "hesaplar"
  | "performans"
  | "butce"
  | "uyarilar"
  | "icerik"
  | "geo"
  | "baglanti"
  | "ayarlar";

type TabDef = {
  id: BrandDetailTabId;
  label: string;
  badge?: number | null;
};

const ICONS: Record<BrandDetailTabId, LucideIcon> = {
  genel: LayoutGrid,
  kampanyalar: Megaphone,
  hesaplar: Link2,
  performans: ChartNoAxesColumn,
  butce: Wallet,
  uyarilar: Bell,
  icerik: Images,
  geo: Sparkles,
  baglanti: Layers,
  ayarlar: Settings,
};

/** Sekme içindeki bir bölüme giden adresler. */
const SECTION_TAB: Record<string, BrandDetailTabId> = { rapor: "icerik" };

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

  // Metin: veri yenilenince dizi değişir ama sekmeler aynıysa yeniden kaydırılmaz.
  const ids = tabs.map((t) => t.id).join(" ");

  const syncHash = useCallback(() => {
    const hash = window.location.hash.slice(1);
    const id = SECTION_TAB[hash] ?? hash;
    if (!id || !ids.split(" ").includes(id)) return;
    setActive(id as BrandDetailTabId);
    // Bölüm sekmeyle birlikte çizildiği için kaydırma bir sonraki karede yapılır.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .getElementById(SECTION_TAB[hash] ? hash : "marka-sekmeleri")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      ),
    );
  }, [ids]);

  useEffect(() => {
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [syncHash]);

  function select(id: BrandDetailTabId) {
    setActive(id);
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
        id="marka-sekmeleri"
        className="flex scroll-mt-20 gap-1 overflow-x-auto border-y border-panel-border py-2"
        role="tablist"
        aria-label="Marka bölümleri"
      >
        {tabs.map((t) => {
          const Icon = ICONS[t.id];
          const on = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-panel-md px-3.5 text-sm font-semibold transition ${
                on ? "bg-panel-accent text-white" : "text-panel-fg hover:bg-panel-surface-muted"
              }`}
              onClick={() => select(t.id)}
            >
              <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              {t.label}
              {t.badge != null && t.badge > 0 ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    on ? "bg-white text-panel-accent" : "bg-panel-accent text-white"
                  }`}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={active} className="scroll-mt-24 space-y-5">
        {panels[active] ?? null}
      </div>
    </div>
  );
}
