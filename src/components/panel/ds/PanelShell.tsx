"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import {
  ChartNoAxesCombined,
  Archive,
  Bell,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Gauge,
  Globe,
  History,
  Images,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Lightbulb,
  Megaphone,
  PenLine,
  NotebookPen,
  Receipt,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
  Server,
  type LucideIcon,
} from "lucide-react";
import { signOut } from "next-auth/react";
import { BrandNavIcon, isBrandNavHref } from "./BrandMarks";
import {
  isPanelNavGroup,
  staffPageTitle,
  tenantPageTitle,
  type PanelNavGroup,
  type PanelNavItem,
  type PanelNavLink,
} from "./nav-config";
import { PeriodNavIndicator } from "../period-nav/PeriodNavUi";
import HeaderQuote from "./HeaderQuote";
import HeaderClock from "./HeaderClock";
import HeaderTaskSummary from "./HeaderTaskSummary";
import AttendancePopup from "../attendance/AttendancePopup";
import dynamic from "next/dynamic";

/** Landing'deki 3B logo — yalnızca istemcide (three.js). */
const LogoOrb = dynamic(() => import("@/components/LogoOrb"), {
  ssr: false,
  loading: () => (
    <span className="block size-full rounded-full bg-panel-surface-muted" />
  ),
});

/** Üç Aylar penceresi — tarih ve localStorage'a bağlı, yalnızca istemcide. */
const ThreeMonthsPopup = dynamic(() => import("./ThreeMonthsPopup"), { ssr: false });

const PERIOD_KEYS = ["period", "start", "end", "compare"] as const;

const NAV_ICONS: Record<string, LucideIcon> = {
  "/": LayoutDashboard,
  "/budget": Receipt,
  "/brands": Building2,
  "/board": ClipboardList,
  "/kampanyalar": Megaphone,
  "/kontrol": Gauge,
  "/google-kontrol": LineChart,
  "/meta-yayin": PenLine,
  "/meta-sahipsiz": PenLine,
  "/takvim": CalendarDays,
  "/toplantilar": CalendarClock,
  "/paylasimlar": Send,
  "/hesap-analizleri": ChartNoAxesCombined,
  "/ekip": Users,
  "/vardiya": CalendarCheck,
  "/yoklama": UserCheck,
  "/performans": Gauge,
  "/bildirimler": Bell,
  "/audit": History,
  "/settings": Settings,
  "/oneriler": Lightbulb,
  "/notlar": NotebookPen,
  "/yedekler": Archive,
  "/sunucular": Server,
};

const GROUP_ICONS: Record<string, LucideIcon> = {
  "is-takibi": ClipboardList,
  reklamlar: SlidersHorizontal,
  icerik: Images,
  ekip: Users,
  "web-site-yonetimi": Globe,
  yonetim: ShieldCheck,
};

function iconFor(href: string): LucideIcon {
  return NAV_ICONS[href] ?? LayoutDashboard;
}

function groupIcon(id: string): LucideIcon {
  return GROUP_ICONS[id] ?? LayoutDashboard;
}

function brandInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toLocaleUpperCase("tr-TR"))
    .join("");
}

type ShellProps = {
  variant: "staff" | "tenant";
  nav: PanelNavItem[];
  brandName?: string;
  brandTypeLabel?: string;
  userEmail: string;
  userRoleLabel: string;
  topBarExtra?: ReactNode;
  /** Geniş sayfa (takvim gibi): içerik genişlik sınırı yok, dikey boşluk az. */
  wide?: boolean;
  children: ReactNode;
};

export default function PanelShell({
  variant,
  nav,
  brandName,
  brandTypeLabel,
  userEmail,
  userRoleLabel,
  topBarExtra,
  wide = false,
  children,
}: ShellProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const drawerId = useId();
  // Layout client geçişlerinde yeniden render edilmez — başlık burada, URL'den.
  const pageTitle =
    variant === "staff"
      ? staffPageTitle(pathname)
      : tenantPageTitle(pathname, brandName ?? "");

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    close();
  }, [pathname, close]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("panel-drawer-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("panel-drawer-open");
    };
  }, [open, close]);

  return (
    <div className="panel-root flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-panel-border bg-panel-surface lg:flex ${
          variant === "tenant" ? "w-[var(--panel-sidebar-w-tenant)]" : "w-[var(--panel-sidebar-w)]"
        }`}
      >
        <div className="flex h-full min-h-0 flex-col">
          <SidebarChrome
            variant={variant}
            nav={nav}
            brandName={brandName}
            brandTypeLabel={brandTypeLabel}
            userEmail={userEmail}
            userRoleLabel={userRoleLabel}
          />
        </div>
      </aside>

      <PeriodNavIndicator />

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
          <button
            type="button"
            aria-label="Menüyü kapat"
            className="absolute inset-0 bg-panel-fg/40"
            onClick={close}
          />
          <aside
            id={drawerId}
            className="absolute inset-y-0 left-0 flex w-[min(var(--panel-sidebar-w),88vw)] flex-col border-r border-panel-border bg-panel-surface shadow-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Navigasyon"
          >
            <div className="flex shrink-0 items-center justify-end border-b border-panel-border px-3 py-2">
              <button
                type="button"
                onClick={close}
                className="rounded-panel-btn p-2 text-panel-fg-secondary hover:bg-panel-surface-muted hover:text-panel-fg"
                aria-label="Kapat"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <SidebarChrome
                variant={variant}
                nav={nav}
                brandName={brandName}
                brandTypeLabel={brandTypeLabel}
                userEmail={userEmail}
                userRoleLabel={userRoleLabel}
              />
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[var(--panel-header-h)] shrink-0 items-center gap-3 border-b border-panel-border bg-panel-surface/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <button
            type="button"
            className="rounded-panel-btn p-2 text-panel-fg-secondary hover:bg-panel-surface-muted hover:text-panel-fg lg:hidden"
            aria-expanded={open}
            aria-controls={drawerId}
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5" aria-hidden />
            <span className="sr-only">Menü</span>
          </button>
          <h1 className="sr-only">{pageTitle}</h1>
          {/* Marka panelinde dar ekranda sayfa başlığı yalnız burada görünür; geniş ekranda söz gelir. */}
          {variant === "tenant" ? (
            <p className="mr-auto truncate text-sm font-semibold text-panel-fg lg:hidden">
              {pageTitle}
            </p>
          ) : null}
          <HeaderQuote
            className={variant === "tenant" ? "mr-auto hidden flex-1 lg:block" : "mr-auto flex-1"}
          />
          {/* Görev özeti ajansın iç işidir; müşteriye gösterilmez. */}
          {variant === "staff" ? <HeaderTaskSummary /> : null}
          <HeaderClock />
          {variant === "staff" ? <ThreeMonthsPopup /> : null}
          {variant === "staff" ? <AttendancePopup /> : null}
          {topBarExtra ? (
            <div className="hidden items-center gap-2 md:flex">{topBarExtra}</div>
          ) : null}
        </header>

        <main
          className={
            wide
              ? "flex-1 px-3 py-3 sm:px-4 sm:py-4"
              : "flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
          }
        >
          <div
            className={
              wide
                ? "w-full"
                : "mx-auto w-full max-w-[var(--panel-content-max)] space-y-6 sm:space-y-8"
            }
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function SidebarChrome({
  variant,
  nav,
  brandName,
  brandTypeLabel,
  userEmail,
  userRoleLabel,
}: {
  variant: "staff" | "tenant";
  nav: PanelNavItem[];
  brandName?: string;
  brandTypeLabel?: string;
  userEmail: string;
  userRoleLabel: string;
}) {
  return (
    <>
      <div className="flex h-[var(--panel-header-h)] shrink-0 items-center border-b border-panel-border px-5">
        {variant === "staff" ? (
          <div className="flex min-w-0 items-center gap-3">
            <div className="size-10 shrink-0" aria-hidden>
              <LogoOrb />
            </div>
            <p className="truncate font-logo text-[15px] font-bold leading-none tracking-[-0.02em] text-panel-fg">
              593 E-MARKETİNG
            </p>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-panel-btn bg-panel-surface-muted text-[11px] font-semibold text-panel-fg-secondary"
            >
              {brandInitials(brandName ?? "")}
            </span>
            <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-panel-fg" title={brandName}>
              {brandName}
            </p>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Ana menü">
        <SidebarNav items={nav} />
      </nav>

      <div className="mt-auto border-t border-panel-border px-4 py-4">
        <p className="truncate text-xs font-medium text-panel-fg" title={userEmail}>{userEmail}</p>
        <p className="mt-0.5 text-[11px] text-panel-fg-muted">{userRoleLabel}</p>
        <button
          type="button"
          onClick={async () => {
            await signOut({ redirect: false });
            window.location.assign("/login");
          }}
          className="mt-3 inline-flex w-full items-center gap-2 rounded-panel-btn px-2.5 py-2 text-xs font-medium text-panel-fg-secondary transition hover:bg-panel-surface-muted hover:text-panel-fg"
        >
          <LogOut className="size-3.5" aria-hidden />
          Çıkış
        </button>
      </div>
    </>
  );
}

function pathActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname === "/panel";
  return (
    pathname === href ||
    pathname === `/panel${href}` ||
    pathname.startsWith(`${href}/`) ||
    pathname.startsWith(`/panel${href}/`)
  );
}

function SidebarNav({ items }: { items: PanelNavItem[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const periodQs = (() => {
    const q = new URLSearchParams();
    for (const k of PERIOD_KEYS) {
      const v = searchParams.get(k);
      if (v) q.set(k, v);
    }
    const s = q.toString();
    return s ? `?${s}` : "";
  })();

  // Aynı anda tek grup açık: varsayılan bulunulan sayfanın grubu; elle
  // aç/kapa seçimi yalnızca o sayfada geçerli, sayfa değişince sıfırlanır.
  const activeGroupId =
    items.filter(isPanelNavGroup).find((g) => g.children.some((c) => pathActive(pathname, c.href)))
      ?.id ?? null;
  const [manual, setManual] = useState<{ pathname: string; id: string | null } | null>(null);
  const openGroupId = manual?.pathname === pathname ? manual.id : activeGroupId;

  return (
    <ul className="space-y-1">
      {items.map((item) =>
        isPanelNavGroup(item) ? (
          <SidebarNavGroup
            key={item.id}
            group={item}
            pathname={pathname}
            open={openGroupId === item.id}
            onToggle={() =>
              setManual({ pathname, id: openGroupId === item.id ? null : item.id })
            }
          />
        ) : (
          <SidebarNavLink
            key={item.href}
            item={item}
            pathname={pathname}
            periodQs={periodQs}
          />
        ),
      )}
    </ul>
  );
}

function SidebarNavLink({
  item,
  pathname,
  periodQs,
  nested = false,
}: {
  item: PanelNavLink;
  pathname: string;
  periodQs: string;
  nested?: boolean;
}) {
  const active = pathActive(pathname, item.href);
  const keepPeriod =
    item.href === "/" ||
    item.href === "/meta" ||
    item.href === "/google" ||
    item.href === "/ga4" ||
    item.href === "/budget";
  const href = keepPeriod ? `${item.href}${periodQs}` : item.href;
  const brand = isBrandNavHref(item.href);
  const Icon = iconFor(item.href);

  return (
    <li>
      <Link
        href={href}
        className={[
          "relative flex items-center gap-3 rounded-panel-md text-sm font-medium transition",
          nested ? "px-3 py-2" : "px-3 py-2.5",
          active
            ? "bg-panel-accent-soft text-panel-accent before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-panel-accent"
            : "text-panel-fg-secondary hover:bg-panel-surface-muted hover:text-panel-fg",
        ].join(" ")}
        aria-current={active ? "page" : undefined}
      >
        {brand ? (
          <BrandNavIcon href={item.href} className="size-[18px] shrink-0" />
        ) : (
          <Icon
            className="size-4 shrink-0"
            aria-hidden
            strokeWidth={active ? 2.25 : 1.75}
          />
        )}
        {item.label}
      </Link>
    </li>
  );
}

function SidebarNavGroup({
  group,
  pathname,
  open,
  onToggle,
}: {
  group: PanelNavGroup;
  pathname: string;
  open: boolean;
  onToggle: () => void;
}) {
  const childActive = group.children.some((c) => pathActive(pathname, c.href));
  const panelId = useId();
  const Icon = groupIcon(group.id);

  return (
    <li>
      <button
        type="button"
        className={[
          "relative flex w-full items-center gap-3 rounded-panel-md px-3 py-2.5 text-left text-sm font-medium transition",
          childActive
            ? "text-panel-accent"
            : "text-panel-fg-secondary hover:bg-panel-surface-muted hover:text-panel-fg",
        ].join(" ")}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <Icon
          className="size-4 shrink-0"
          aria-hidden
          strokeWidth={childActive ? 2.25 : 1.75}
        />
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        <ChevronDown
          className={[
            "size-3.5 shrink-0 text-panel-fg-muted transition-transform",
            open ? "rotate-0" : "-rotate-90",
          ].join(" ")}
          aria-hidden
        />
      </button>
      {open ? (
        <ul id={panelId} className="mt-0.5 space-y-0.5 border-l border-panel-border ml-4 pl-1">
          {group.children.map((child) => (
            <SidebarNavLink
              key={child.href}
              item={child}
              pathname={pathname}
              periodQs=""
              nested
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
