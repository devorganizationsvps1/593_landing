/** Shared nav paths — no React components (safe for RSC → client props). */
import { insightsOpenToStaff, type InsightsUser } from "@/lib/social-insights/access";
import { can, type Permission } from "@/lib/panel/permissions";

export type PanelNavLink = {
  href: string;
  label: string;
  /** Platform sayfası — markada bu entegrasyon kapalıysa menüde gizlenir. */
  integration?: string;
  /** Yalnızca bu yetkiye sahip rollerde menüde görünür. */
  permission?: Permission;
  /** Canlıda yalnız yöneticinin ve izinli ekip üyelerinin menüsünde görünür (bkz. social-insights/access.ts). */
  insightsOnly?: boolean;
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
  { href: "/search-console", label: "SEO - GEO", integration: "gsc" },
  { href: "/gtm", label: "GTM", integration: "gtm" },
  { href: "/budget", label: "Bütçe" },
];

export const STAFF_NAV_LINKS: PanelNavItem[] = [
  { href: "/brands", label: "Markalar" },
  {
    id: "is-takibi",
    label: "İş takibi",
    children: [
      { href: "/board", label: "Durum" },
      { href: "/toplantilar", label: "Toplantılar" },
      { href: "/notlar", label: "Notlar" },
    ],
  },
  {
    id: "reklamlar",
    label: "Reklamlar",
    children: [
      { href: "/kampanyalar", label: "Kampanyalar" },
      { href: "/kontrol", label: "Meta kontrol" },
      { href: "/google-kontrol", label: "Google kontrol" },
    ],
  },
  // Meta yayın ve sahipsiz kreatif şimdilik kapalı (/meta-yayin, /meta-sahipsiz menüde yok).
  // "Google analiz" Google kontrol ile birleşti (/google-analiz oraya yönlenir).
  {
    id: "icerik",
    label: "İçerik",
    children: [
      { href: "/takvim", label: "Takvim" },
      { href: "/paylasimlar", label: "Paylaşımlar" },
      { href: "/hesap-analizleri", label: "Hesap analizleri", insightsOnly: true },
    ],
  },
  {
    id: "ekip",
    label: "Ekip",
    children: [
      { href: "/ekip", label: "Ekip üyeleri" },
      { href: "/vardiya", label: "Shift" },
      { href: "/yoklama", label: "Yoklama", permission: "attendance.manage" },
      { href: "/oneriler", label: "Öneriler" },
    ],
  },
  // /performans ve /brands/.../meta-analiz — prod şemasında Creative*/AdAnalysis*
  // yok; dağıtıma alınana kadar menüde tutma.
  {
    id: "web-site-yonetimi",
    label: "Web site yönetimi",
    children: [
      { href: "/yedekler", label: "Yedekler" },
      { href: "/sunucular", label: "Sunucu Yönetimi", permission: "servers.manage" },
    ],
  },
  {
    id: "yonetim",
    label: "Yönetim",
    children: [
      { href: "/bildirimler", label: "Bildirimler", permission: "notifications.manage" },
      { href: "/audit", label: "İşlem kaydı" },
      { href: "/settings", label: "Ayarlar" },
    ],
  },
];

function stripLinkMeta({ href, label }: PanelNavLink): PanelNavLink {
  return { href, label };
}

/** Role göre staff menüsü — yetki isteyen bağlantılar yetkisiz rolde hiç çıkmaz. */
export function staffNavLinks(role: string | null | undefined, user?: InsightsUser | null): PanelNavItem[] {
  const visible = (l: PanelNavLink) => (!l.permission || can(role, l.permission)) && (!l.insightsOnly || insightsOpenToStaff({ ...user, role }));
  return filterStaffNav(STAFF_NAV_LINKS, visible).map((item) =>
    isPanelNavGroup(item)
      ? { ...item, children: item.children.map(stripLinkMeta) }
      : stripLinkMeta(item),
  );
}

/**
 * Leaf bağlantılara göre grupları da filtreler; boş grup düşer, tek bağlantı
 * kalan grup başlıksız düz bağlantıya döner.
 */
export function filterStaffNav(
  items: PanelNavItem[],
  pred: (link: PanelNavLink) => boolean,
): PanelNavItem[] {
  const out: PanelNavItem[] = [];
  for (const item of items) {
    if (isPanelNavGroup(item)) {
      const children = item.children.filter(pred);
      if (children.length === 1) out.push(children[0]);
      else if (children.length > 1) out.push({ ...item, children });
      continue;
    }
    if (pred(item)) out.push(item);
  }
  return out;
}

const TENANT_CALENDAR_LINK: PanelNavLink = { href: "/takvim", label: "Paylaşım takvimi" };
/** Müşterinin kendi sosyal hesabını bağlayıp paylaşım yaptığı sayfa. */
const TENANT_PUBLISHING_LINK: PanelNavLink = { href: "/paylasimlar", label: "Paylaşımlar" };

/**
 * Markada kapatılan platformların sayfalarını menüden çıkarır; paylaşım
 * takvimi olan markalarda "Paylaşım takvimi", Instagram / YouTube hesabı bağlı
 * olanlarda "Hesap analizleri" bağlantısını ekler. "Paylaşımlar" her markada vardır.
 */
export function tenantNavLinks(
  disabled: readonly string[],
  opts: { calendar?: boolean; insights?: boolean } = {},
): PanelNavLink[] {
  const links = TENANT_NAV_LINKS.filter(
    (l) => !l.integration || !disabled.includes(l.integration),
  );
  if (opts.insights) links.push({ href: "/hesap-analizleri", label: "Hesap analizleri" });
  return [...links, ...(opts.calendar ? [TENANT_CALENDAR_LINK] : []), TENANT_PUBLISHING_LINK];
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
  if (matches(path, "/hesap-analizleri")) return "Hesap analizleri";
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
  "/search-console": "SEO - GEO",
  "/takvim": "Paylaşım takvimi",
  "/hesap-analizleri": "Hesap analizleri",
  "/paylasimlar": "Paylaşımlar",
};

export function tenantPageTitle(rawPath: string, brandName: string): string {
  const path = stripPanelPrefix(rawPath);
  return TENANT_PAGE_TITLES[path] ?? brandName;
}
