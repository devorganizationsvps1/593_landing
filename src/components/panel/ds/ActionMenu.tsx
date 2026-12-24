"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

export type ActionMenuItem = {
  label: string;
  danger?: boolean;
  /** Bağlantı satırı; `external` yeni sekmede açar. */
  href?: string;
  external?: boolean;
  run?: () => void;
};

/** Düğmeye bağlı işlem menüsü (klavye: oklar, Home/End, Esc). */
export default function ActionMenu({
  label,
  items,
  disabled,
  className,
  children,
}: {
  /** Düğmenin erişilebilir adı. */
  label: string;
  items: ActionMenuItem[];
  disabled?: boolean;
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) anchor.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={className}
      >
        {children}
      </button>
      {open ? <MenuPopover anchor={anchor} items={items} onClose={close} /> : null}
    </>
  );
}

function MenuPopover({
  anchor,
  items,
  onClose,
}: {
  anchor: RefObject<HTMLButtonElement | null>;
  items: ActionMenuItem[];
  onClose: (refocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // Kapsayıcı kayabildiği için menü gövdeye çizilir; sığmazsa üste açılır.
  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const el = ref.current;
    if (!a || !el) return;
    const below = a.bottom + 4;
    const top =
      below + el.offsetHeight > window.innerHeight - 8
        ? Math.max(8, a.top - 4 - el.offsetHeight)
        : below;
    setPos({ top, left: Math.max(8, a.right - el.offsetWidth) });
  }, [anchor]);

  const placed = pos != null;
  useEffect(() => {
    if (placed) ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose(false);
    };
    const dismiss = () => onClose(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? "visible" : "hidden" }}
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          onClose(true);
          return;
        }
        const nodes = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = nodes.indexOf(document.activeElement as HTMLElement);
        const next =
          e.key === "ArrowDown" ? i + 1
          : e.key === "ArrowUp" ? i - 1
          : e.key === "Home" ? 0
          : e.key === "End" ? -1
          : null;
        if (next == null) return;
        e.preventDefault();
        nodes.at(next % nodes.length)?.focus();
      }}
      className="fixed z-[900] w-max min-w-44 max-w-72 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-[0_12px_40px_-12px_rgba(20,17,17,0.25)]"
    >
      {items.map((item) => {
        const props = {
          role: "menuitem",
          tabIndex: -1,
          className: `block w-full rounded-lg px-2.5 py-2 text-left text-[13px] font-medium outline-none ${
            item.danger
              ? "text-red-700 hover:bg-red-50 focus:bg-red-50"
              : "text-zinc-700 hover:bg-zinc-100 focus:bg-zinc-100"
          }`,
          onClick: () => {
            onClose(true);
            item.run?.();
          },
        };
        if (!item.href) {
          return (
            <button key={item.label} type="button" {...props}>
              {item.label}
            </button>
          );
        }
        return item.external ? (
          <a key={item.label} href={item.href} target="_blank" rel="noreferrer" {...props}>
            {item.label}
          </a>
        ) : (
          <Link key={item.label} href={item.href} {...props}>
            {item.label}
          </Link>
        );
      })}
    </div>,
    document.body,
  );
}
