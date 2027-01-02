/** Yapay zekadan gelen ziyaretlerin yolu: nereden geldi, nereye indi, sonra ne yaptı (saf hesap). */
import { cleanLandingPath, matchAiPlatform, type AiPlatformId } from "@/lib/panel/ai-search";

/** GA4 satırları, kaynak adı ham haliyle. */
export type AiVisitRows = {
  routes: Array<{
    source: string;
    landing: string;
    sessions: number;
    engaged: number;
    avgSeconds: number;
    conversions: number;
  }>;
  flows: Array<{ source: string; landing: string; page: string; views: number }>;
  events: Array<{ source: string; event: string; page: string; link: string; count: number; conversions: number }>;
  /** `at`: YYYYAAGGSSDD, mülkün saat diliminde. */
  visits: Array<{
    at: string;
    source: string;
    landing: string;
    city: string;
    device: string;
    visitor: string;
    sessions: number;
  }>;
};

export const AI_VISIT_DAYS = [7, 28, 90] as const;

export type PlatformFilter = AiPlatformId | "all";

export type AiVisitRoute = {
  landing: string;
  platforms: Array<{ id: AiPlatformId; label: string; sessions: number }>;
  sessions: number;
  engaged: number;
  /** Oturum ağırlıklı ortalama. */
  avgSeconds: number;
  conversions: number;
  /** İniş sayfası dışında görüntülenen sayfalar. */
  next: Array<{ page: string; views: number }>;
};

export type AiVisitAction = {
  platform: string;
  label: string;
  page: string;
  /** Dış bağlantı veya dosya adresi; yoksa null. */
  link: string | null;
  count: number;
  conversions: number;
};

export type AiVisit = {
  /** "2027-01-02 14:05" */
  at: string;
  platform: string;
  landing: string;
  city: string | null;
  device: string | null;
  visitor: string | null;
  sessions: number;
};

export type AiVisitReport = {
  platforms: Array<{ id: AiPlatformId; label: string; sessions: number }>;
  sessions: number;
  engaged: number;
  avgSeconds: number;
  conversions: number;
  routes: AiVisitRoute[];
  actions: AiVisitAction[];
  visits: AiVisit[];
};

/** GA4'ün kendiliğinden yazdığı, ziyaretçinin bilinçli yapmadığı olaylar. */
const PASSIVE = new Set(["page_view", "session_start", "first_visit", "user_engagement", "scroll"]);

const EVENT_LABEL: Record<string, string> = {
  click: "Dış bağlantıya tıkladı",
  file_download: "Dosya indirdi",
  form_start: "Forma başladı",
  form_submit: "Form gönderdi",
  generate_lead: "Form / talep bıraktı",
  view_search_results: "Site içinde arama yaptı",
  view_item: "Ürüne baktı",
  view_item_list: "Ürün listesine baktı",
  select_item: "Ürün seçti",
  add_to_cart: "Sepete ekledi",
  view_cart: "Sepete baktı",
  begin_checkout: "Ödemeye başladı",
  add_payment_info: "Ödeme bilgisi girdi",
  add_shipping_info: "Teslimat bilgisi girdi",
  purchase: "Satın aldı",
  video_start: "Video başlattı",
  sign_up: "Üye oldu",
  login: "Giriş yaptı",
};

const DEVICE: Record<string, string> = { mobile: "Telefon", desktop: "Bilgisayar", tablet: "Tablet" };
const VISITOR: Record<string, string> = { new: "Yeni", returning: "Tekrar gelen" };

/** GA4'ün boş değerleri. */
const known = (v: string) => (v && v !== "(not set)" && v !== "(other)" ? v : null);
const landingOf = (raw: string) => (known(raw) ? cleanLandingPath(raw) : "Bilinmiyor");
const pathOnly = (p: string) => (p.split("?")[0]!.replace(/\/+$/, "") || "/");

function atLabel(v: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(v);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : v;
}

export function buildAiVisits(rows: AiVisitRows, filter: PlatformFilter = "all"): AiVisitReport {
  const pick = <T extends { source: string }>(list: T[]) =>
    list.flatMap((r) => {
      const platform = matchAiPlatform(r.source);
      return platform && (filter === "all" || platform.id === filter) ? [{ ...r, platform }] : [];
    });

  // Filtre düğmeleri her zaman tüm platformları gösterir.
  const all = new Map<AiPlatformId, { id: AiPlatformId; label: string; sessions: number }>();
  for (const r of rows.routes) {
    const p = matchAiPlatform(r.source);
    if (!p) continue;
    const t = all.get(p.id) ?? { ...p, sessions: 0 };
    t.sessions += r.sessions;
    all.set(p.id, t);
  }

  const routes = new Map<string, AiVisitRoute & { seconds: number }>();
  for (const r of pick(rows.routes)) {
    const landing = landingOf(r.landing);
    const t =
      routes.get(landing) ??
      { landing, platforms: [], sessions: 0, engaged: 0, avgSeconds: 0, seconds: 0, conversions: 0, next: [] };
    t.sessions += r.sessions;
    t.engaged += r.engaged;
    t.seconds += r.avgSeconds * r.sessions;
    t.conversions += r.conversions;
    const p = t.platforms.find((x) => x.id === r.platform.id);
    if (p) p.sessions += r.sessions;
    else t.platforms.push({ ...r.platform, sessions: r.sessions });
    routes.set(landing, t);
  }
  for (const f of pick(rows.flows)) {
    const t = routes.get(landingOf(f.landing));
    const page = known(f.page);
    if (!t || !page || pathOnly(page) === pathOnly(t.landing)) continue;
    const n = t.next.find((x) => x.page === page);
    if (n) n.views += f.views;
    else t.next.push({ page, views: f.views });
  }

  const actions = new Map<string, AiVisitAction>();
  for (const e of pick(rows.events)) {
    if (PASSIVE.has(e.event)) continue;
    const page = known(e.page) ?? "Bilinmiyor";
    const link = known(e.link);
    const key = [e.platform.id, e.event, page, link].join("|");
    const t =
      actions.get(key) ??
      { platform: e.platform.label, label: EVENT_LABEL[e.event] ?? e.event, page, link, count: 0, conversions: 0 };
    t.count += e.count;
    t.conversions += e.conversions;
    actions.set(key, t);
  }

  const list = [...routes.values()].map(({ seconds, ...r }) => ({
    ...r,
    avgSeconds: r.sessions > 0 ? seconds / r.sessions : 0,
    platforms: r.platforms.sort((a, b) => b.sessions - a.sessions),
    next: r.next.sort((a, b) => b.views - a.views),
  }));
  const sum = (k: "sessions" | "engaged" | "conversions") => list.reduce((s, r) => s + r[k], 0);
  const sessions = sum("sessions");
  return {
    platforms: [...all.values()].filter((p) => p.sessions > 0).sort((a, b) => b.sessions - a.sessions),
    sessions,
    engaged: sum("engaged"),
    avgSeconds: sessions > 0 ? list.reduce((s, r) => s + r.avgSeconds * r.sessions, 0) / sessions : 0,
    conversions: sum("conversions"),
    routes: list.filter((r) => r.sessions > 0).sort((a, b) => b.sessions - a.sessions),
    actions: [...actions.values()].sort((a, b) => b.conversions - a.conversions || b.count - a.count),
    visits: pick(rows.visits).map((v) => ({
      at: atLabel(v.at),
      platform: v.platform.label,
      landing: landingOf(v.landing),
      city: known(v.city),
      device: DEVICE[v.device] ?? known(v.device),
      visitor: VISITOR[v.visitor] ?? null,
      sessions: v.sessions,
    })),
  };
}

/** 95 → "1 dk 35 sn" */
export function formatSeconds(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s} sn` : `${Math.floor(s / 60)} dk ${s % 60} sn`;
}

export function mockAiVisitRows(today: string): AiVisitRows {
  const day = today.replaceAll("-", "");
  const guide = "/sal-nasil-baglanir-rehberi";
  return {
    routes: [
      { source: "chatgpt.com", landing: `${guide}?utm_source=chatgpt.com`, sessions: 52, engaged: 39, avgSeconds: 124, conversions: 3 },
      { source: "chatgpt.com", landing: "/ipek-sal-modelleri", sessions: 41, engaged: 30, avgSeconds: 96, conversions: 4 },
      { source: "perplexity", landing: "/ipek-sal-modelleri", sessions: 14, engaged: 9, avgSeconds: 71, conversions: 1 },
      { source: "gemini.google.com", landing: "/", sessions: 8, engaged: 3, avgSeconds: 22, conversions: 0 },
    ],
    flows: [
      { source: "chatgpt.com", landing: `${guide}?utm_source=chatgpt.com`, page: guide, views: 58 },
      { source: "chatgpt.com", landing: `${guide}?utm_source=chatgpt.com`, page: "/ipek-sal-modelleri", views: 21 },
      { source: "chatgpt.com", landing: "/ipek-sal-modelleri", page: "/sepet", views: 9 },
      { source: "perplexity", landing: "/ipek-sal-modelleri", page: "/iletisim", views: 2 },
    ],
    events: [
      { source: "chatgpt.com", event: "page_view", page: guide, link: "", count: 90, conversions: 0 },
      { source: "chatgpt.com", event: "add_to_cart", page: "/ipek-sal-modelleri", link: "", count: 11, conversions: 0 },
      { source: "chatgpt.com", event: "purchase", page: "/siparis-tamam", link: "", count: 4, conversions: 4 },
      { source: "perplexity", event: "click", page: "/iletisim", link: "https://wa.me/900000000000", count: 2, conversions: 0 },
    ],
    visits: [
      { at: `${day}1142`, source: "chatgpt.com", landing: guide, city: "Istanbul", device: "mobile", visitor: "new", sessions: 1 },
      { at: `${day}1017`, source: "perplexity", landing: "/ipek-sal-modelleri", city: "Ankara", device: "desktop", visitor: "returning", sessions: 1 },
      { at: `${day}0905`, source: "gemini.google.com", landing: "/", city: "(not set)", device: "mobile", visitor: "new", sessions: 1 },
    ],
  };
}
