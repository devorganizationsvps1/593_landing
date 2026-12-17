/** Shared nav paths — no React components (safe for RSC → client props). */
import { can, type Permission } from "@/lib/panel/permissions";

export type PanelNavLink = {
  href: string;
  label: string;
  /** Platform sayfası — markada bu entegrasyon kapalıysa menüde gizlenir. */
  integration?: string;
  /** Yalnızca bu yetkiye sahip rollerde menüde görünür. */
  permission?: Permission;
};

export type PanelNavGroup = {
  id: string;
  label: string;
  children: PanelNavLink[];
};

export type PanelNavItem = PanelNavLink | PanelNavGroup;

export function isPanelNavGroup(item: PanelNavItem): item is PanelNavGroup {
  return "children" in item && Array.isArray((item as PanelNavGroup).children);
}

export const TENANT_NAV_LINKS: PanelNavLink[] = [
  { href: "/", label: "Genel bakış" },
  { href: "/meta", label: "Meta reklamları", integration: "meta" },
  { href: "/google", label: "Google reklamları", integration: "google_ads" },
  { href: "/ga4", label: "Web sitesi", integration: "ga4" },
  { href: "/gtm", label: "GTM", integration: "gtm" },
  { href: "/budget", label: "Bütçe" },
  { href: "/search-console", label: "Google arama", integration: "gsc" },
];

export const STAFF_NAV_LINKS: PanelNavItem[] = [
  { href: "/brands", label: "Markalar" },
  { href: "/board", label: "Durum" },
  { href: "/kampanyalar", label: "Kampanyalar" },
  {
    id: "reklam-kontrolleri",
    label: "Reklam Kontrolleri",
    children: [
      { href: "/kontrol", label: "Meta kontrol" },
      { href: "/google-kontrol", label: "Google kontrol" },
    ],
  },
  // Meta yayın ve sahipsiz kreatif şimdilik kapalı (/meta-yayin, /meta-sahipsiz menüde yok).
  // "Google analiz" Google kontrol ile birleşti (/google-analiz oraya yönlenir).
  { href: "/toplantilar", label: "Toplantılar" },
  { href: "/notlar", label: "Notlar" },
  { href: "/takvim", label: "Takvim" },
  { href: "/paylasimlar", label: "Paylaşımlar" },
  { href: "/ekip", label: "Ekip" },
  // /performans ve /brands/.../meta-analiz — prod şemasında Creative*/AdAnalysis*
  // yok; dağıtıma alınana kadar menüde tutma.
  { href: "/bildirimler", label: "Bildirimler" },
  { href: "/audit", label: "İşlem kaydı" },
  { href: "/oneriler", label: "Öneriler" },
  {
    id: "web-site-yonetimi",
    label: "Web site yönetimi",
    children: [
      { href: "/yedekler", label: "Yedekler" },
      { href: "/sunucular", label: "Sunucu Yönetimi", permission: "servers.manage" },
    ],
  },
  { href: "/settings", label: "Ayarlar" },
  { href: "/vardiya", label: "Shift" },
  { href: "/yoklama", label: "Yoklama", permission: "attendance.manage" },
];

function stripLinkMeta({ href, label }: PanelNavLink): PanelNavLink {
  return { href, label };
}

/** Role göre staff menüsü — yetki isteyen bağlantılar yetkisiz rolde hiç çıkmaz. */
export function staffNavLinks(role: string | null | undefined): PanelNavItem[] {
  const out: PanelNavItem[] = [];
  for (const item of STAFF_NAV_LINKS) {
    if (isPanelNavGroup(item)) {
      const children = item.children
        .filter((l) => !l.permission || can(role, l.permission))
        .map(stripLinkMeta);
      if (children.length === 0) continue;
      out.push({ id: item.id, label: item.label, children });
      continue;
    }
    if (item.permission && !can(role, item.permission)) continue;
    out.push(stripLinkMeta(item));
  }
  return out;
}

/** Leaf bağlantılara göre grupları da filtreler; boş grup düşer. */
export function filterStaffNav(
  items: PanelNavItem[],
  pred: (link: PanelNavLink) => boolean,
): PanelNavItem[] {
  const out: PanelNavItem[] = [];
  for (const item of items) {
    if (isPanelNavGroup(item)) {
      const children = item.children.filter(pred);
      if (children.length === 0) continue;
      out.push({ ...item, children });
      continue;
    }
    if (pred(item)) out.push(item);
  }
  return out;
}

const TENANT_CALENDAR_LINK: PanelNavLink = { href: "/takvim", label: "Paylaşım takvimi" };

/**
 * Markada kapatılan platformların sayfalarını menüden çıkarır; paylaşım
 * takvimi olan markalarda "Paylaşım takvimi" bağlantısını ekler.
 */
export function tenantNavLinks(
  disabled: readonly string[],
  opts: { calendar?: boolean } = {},
): PanelNavLink[] {
  const links = TENANT_NAV_LINKS.filter(
    (l) => !l.integration || !disabled.includes(l.integration),
  );
  return opts.calendar ? [...links, TENANT_CALENDAR_LINK] : links;
}

/** `/panel` rewrite önekini atar — tarayıcı yolu karşılaştırması için. */
function stripPanelPrefix(path: string): string {
  if (path === "/panel") return "/";
  return path.startsWith("/panel/") ? path.slice("/panel".length) : path;
}

function matches(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

export function staffPageTitle(rawPath: string): string {
  const path = stripPanelPrefix(rawPath);
  if (matches(path, "/board")) return "Durum tablosu";
  if (matches(path, "/kampanyalar")) return "Aktif kampanyalar";
  if (matches(path, "/google-kontrol")) return "Google Ads kontrol";
  if (matches(path, "/kontrol")) return "Meta kontrol";
  if (matches(path, "/meta-yayin")) return "Meta yayın";
  if (matches(path, "/meta-sahipsiz")) return "Sahipsiz kreatif";
  if (matches(path, "/toplantilar")) return "Toplantılar";
  if (matches(path, "/notlar")) return "Notlar";
  if (matches(path, "/takvim")) return "İçerik takvimi";
  if (matches(path, "/paylasimlar")) return "Paylaşımlar";
  if (matches(path, "/ekip")) return "Ekip";
  if (matches(path, "/vardiya")) return "Shift";
  if (matches(path, "/yoklama")) return "Yoklama";
  if (matches(path, "/performans")) return "Performans";
  if (matches(path, "/bildirimler")) return "Bildirimler";
  if (matches(path, "/settings")) return "Ayarlar";
  if (matches(path, "/oneriler")) return "Öneri kutusu";
  if (matches(path, "/audit")) return "İşlem kaydı";
  if (matches(path, "/yedekler")) return "Yedekler";
  if (matches(path, "/sunucular")) return "Sunucu Yönetimi";
  if (matches(path, "/brands/sync")) return "Veri çekimi";
  if (path.startsWith("/brands/")) return "Marka detayı";
  return "Markalar";
}

const TENANT_PAGE_TITLES: Record<string, string> = {
  "/": "Genel bakış",
  "/meta": "Meta reklamları",
  "/google": "Google reklamları",
  "/ga4": "Web sitesi",
  "/gtm": "GTM",
  "/budget": "Bütçe",
  "/search-console": "Google arama",
  "/takvim": "Paylaşım takvimi",
};

export function tenantPageTitle(rawPath: string, brandName: string): string {
  const path = stripPanelPrefix(rawPath);
  return TENANT_PAGE_TITLES[path] ?? brandName;
}
