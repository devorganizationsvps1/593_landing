"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

export type ListboxOption = {
  value: string;
  label: string;
  /** Solda gösterilen 24px görsel: logo, avatar, renk noktası… */
  leading?: ReactNode;
  /** Listede görünür ama seçilemez. */
  disabled?: boolean;
};

/** Bu sayıdan fazla seçenek varsa listenin üstünde arama çıkar. */
const SEARCH_THRESHOLD = 7;

const fold = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Yerel `<select>` yerine panel tasarımına uyan açılır liste.
 * `pill`: araç çubuğu filtresi — boşken etiket, seçiliyken değer koyu hapta.
 * `field`: form alanı — görünümü `className` belirler.
 * `value` verilmezse kendi durumunu tutar; `name` ile forma gizli alan ekler.
 * Klavye: ↑ ↓ Home End gezinir, Enter seçer, Esc kapatır.
 */
export default function FilterListbox({
  label,
  value: valueProp,
  defaultValue,
  name,
  onChange,
  options,
  variant = "pill",
  emptyLabel,
  placeholder,
  className = "",
  disabled,
}: {
  /** Erişilebilir ad; `pill` görünümünde boşken hapta da yazar. */
  label: string;
  value?: string;
  /** Denetimsiz kullanımda başlangıç değeri. */
  defaultValue?: string;
  /** Verilirse seçim, form gönderimi için gizli alana yazılır. */
  name?: string;
  onChange?: (value: string) => void;
  options: ListboxOption[];
  /** `pill`: araç çubuğu filtresi · `field`: form alanı (tam genişlik). */
  variant?: "pill" | "field";
  /** Boş seçim satırının metni; `null` ise boş seçim sunulmaz. */
  emptyLabel?: string | null;
  /** Seçim yokken tetikleyicide görünen metin (varsayılan: etiket / boş seçim metni). */
  placeholder?: string;
  /** `field` görünümünde tetikleyiciye eklenen alan sınıfları. */
  className?: string;
  disabled?: boolean;
}) {
  const emptyText =
    emptyLabel === undefined ? `Tüm ${label.toLocaleLowerCase("tr")} seçenekleri` : emptyLabel;
  const [inner, setInner] = useState(defaultValue ?? "");
  const value = valueProp ?? inner;
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const selected = options.find((o) => o.value === value) ?? null;
  const active = selected != null;

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) anchor.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={active ? `${label}: ${selected.label}` : `${label}: ${variant === "pill" ? "tümü" : (emptyText ?? "seçilmedi")}`}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={
          variant === "field"
            ? `inline-flex max-w-full cursor-pointer items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${className}`
            : `inline-flex h-8 max-w-[13rem] cursor-pointer items-center gap-1.5 rounded-full pr-2 text-xs font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-zinc-300 ${
                active && selected.leading ? "pl-1" : "pl-3"
              } ${
                active
                  ? "bg-[#141111] text-white"
                  : open
                    ? "bg-zinc-200/70 text-zinc-900"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200/70 hover:text-zinc-900"
              }`
        }
      >
        {variant === "field" ? (
          <>
            {active && selected.leading ? (
              // Görsel alan yüksekliğini büyütmesin.
              <span className="-my-0.5 flex shrink-0">{selected.leading}</span>
            ) : null}
            <span className={`min-w-0 flex-1 truncate ${active ? "" : "text-zinc-400"}`}>
              {active ? selected.label : (placeholder ?? emptyText ?? label)}
            </span>
            <ChevronDown
              className={`size-4 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}
              aria-hidden
            />
          </>
        ) : (
          <>
            {active ? selected.leading : null}
            <span className="truncate">{active ? selected.label : (placeholder ?? label)}</span>
            <ChevronDown
              className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""} ${
                active ? "text-white/70" : "text-zinc-400"
              }`}
              aria-hidden
            />
          </>
        )}
      </button>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {open ? (
        <ListboxPopover
          anchor={anchor}
          label={label}
          value={value}
          options={options}
          emptyText={emptyText}
          matchAnchorWidth={variant === "field"}
          onPick={(v) => {
            setInner(v);
            onChange?.(v);
            close();
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function ListboxPopover({
  anchor,
  label,
  value,
  options,
  emptyText,
  matchAnchorWidth,
  onPick,
  onClose,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  label: string;
  value: string;
  options: ListboxOption[];
  emptyText: string | null;
  matchAnchorWidth: boolean;
  onPick: (value: string) => void;
  onClose: (refocus?: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const searchable = options.length > SEARCH_THRESHOLD;
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number } | null>(null);

  // İlk satır boş seçimdir (filtreyi / alanı temizler); aramada gizlenir.
  const rows = useMemo<ListboxOption[]>(() => {
    const q = fold(query.trim());
    if (q) return options.filter((o) => fold(o.label).includes(q));
    return emptyText == null ? options : [{ value: "", label: emptyText }, ...options];
  }, [options, query, emptyText]);

  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value) + (emptyText == null ? 0 : 1)),
  );
  const current = Math.min(activeIndex, rows.length - 1);

  // Konum: tetikleyicinin altı; sığmazsa üstü. Kaydırma / boyutta güncellenir.
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const gap = 6;
      let top = a.bottom + gap;
      if (top + h > window.innerHeight - 8 && a.top - gap - h > 8) top = a.top - gap - h;
      const left = Math.max(8, Math.min(a.left, window.innerWidth - w - 8));
      setPos({ top, left, minWidth: matchAnchorWidth ? Math.max(a.width, 176) : 272 });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, rows.length, matchAnchorWidth]);

  useEffect(() => {
    (inputRef.current ?? listRef.current)?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Alttaki pencere kapanmasın.
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [anchor, onClose]);

  // Klavyeyle gezinilen satır görünür kalsın.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${current}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [current]);

  function onKeyDown(e: ReactKeyboardEvent) {
    const last = rows.length - 1;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex(current >= last ? 0 : current + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(current <= 0 ? last : current - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(last);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = rows[current];
      if (row && !row.disabled) onPick(row.value);
    } else if (e.key === "Tab") {
      onClose(false);
    }
  }

  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;
  const activeId = rows.length > 0 ? optionId(current) : undefined;

  return createPortal(
    <div
      ref={ref}
      onKeyDown={onKeyDown}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, minWidth: pos?.minWidth }}
      className="fixed z-[900] flex w-max max-w-[min(24rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_12px_40px_-12px_rgba(20,17,17,0.25)]"
    >
      {searchable ? (
        <label className="relative flex items-center border-b border-zinc-100 p-2">
          <Search className="pointer-events-none absolute left-4.5 size-3.5 text-zinc-400" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={activeId}
            aria-label={`${label} ara`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={`${label} ara`}
            autoComplete="off"
            spellCheck={false}
            className="h-8 w-full rounded-full border border-transparent bg-zinc-100 pl-8 pr-3 text-xs text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-zinc-300 focus:bg-white"
          />
        </label>
      ) : null}
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        tabIndex={searchable ? -1 : 0}
        aria-activedescendant={searchable ? undefined : activeId}
        className="max-h-80 overflow-y-auto overscroll-contain p-1.5 outline-none"
      >
        {rows.map((o, i) => {
          const isSelected = o.value === value;
          const isActive = i === current;
          return (
            <li
              key={o.value || "__all"}
              id={optionId(i)}
              role="option"
              aria-selected={isSelected}
              aria-disabled={o.disabled || undefined}
              data-index={i}
              onMouseMove={() => {
                if (!isActive) setActiveIndex(i);
              }}
              onClick={() => {
                if (!o.disabled) onPick(o.value);
              }}
              className={`flex items-center ${o.disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"} gap-2.5 rounded-xl px-2 py-1.5 text-[13px] transition-colors ${
                isActive ? "bg-zinc-100" : ""
              } ${isSelected ? "font-semibold text-[#141111]" : "text-zinc-700"} ${
                o.value === "" ? "text-zinc-500" : ""
              }`}
            >
              {o.leading ?? null}
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {isSelected ? <Check className="size-4 shrink-0 text-[#e91825]" aria-hidden /> : null}
            </li>
          );
        })}
        {rows.length === 0 ? (
          <li role="presentation" className="px-2 py-6 text-center text-xs text-zinc-400">
            Sonuç yok
          </li>
        ) : null}
      </ul>
    </div>,
    document.body,
  );
}
