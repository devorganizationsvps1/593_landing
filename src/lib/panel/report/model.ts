/**
 * Müşteri raporunun içeriği (saf hesap): kutular, kanallar, türüne göre
 * kampanyalar ve öne çıkan reklamlar. Uyarı ve öneri üretmez.
 */
import type { ControlSnapshot } from "@/lib/panel/ads-control/load";
import {
  resolveStructure,
  resultKindOf,
  type AdDestination,
  type AdGoal,
  type TenantKind,
} from "@/lib/panel/ads-control/core";
import { buildHighlights, type Highlight } from "@/lib/panel/brand-highlights";
import { formatConv, formatLead, formatNumber, formatRate } from "@/lib/panel/format";
import { costPerLead, displayCampaignName, metaLeads } from "@/lib/panel/metrics/lead";
import type { MockCampaignMetric } from "@/lib/panel/mock-data";
import type { ChannelId, ChannelView, PresentationModel } from "@/lib/panel/presentation";

export type ReportMetric = { label: string; value: string };
export type ReportKpi = ReportMetric & { note: string };
export type ReportChannel = {
  id: ChannelId;
  name: string;
  /** Kanal verisi alınamadıysa false; rakam yerine not yazılır. */
  known: boolean;
  spend: number;
  results: number;
  cells: string[];
};
export type ReportRow = { name: string; spend: number; spendText: string; cells: string[] };
export type ReportGroup = {
  key: string;
  channel: ChannelId;
  title: string;
  spend: number;
  spendText: string;
  columns: string[];
  rows: ReportRow[];
};
export type ReportAd = {
  name: string;
  campaign: string;
  type: string;
  isVideo: boolean;
  imageUrl: string | null;
  link: string | null;
  metrics: ReportMetric[];
};
export type ReportData = {
  brand: string;
  typeLabel: string;
  from: string;
  to: string;
  lead: boolean;
  kpis: ReportKpi[];
  channels: ReportChannel[];
  channelColumns: string[];
  totalSpendText: string;
  resultLabel: string;
  daily: { label: string; current: number; previous: number | null }[];
  dailyNote: string | null;
  highlights: Highlight[];
  groups: ReportGroup[];
  ads: ReportAd[];
  comment: string;
};

const NONE = "—";
const ROWS_PER_GROUP = 5;
export const REPORT_AD_LIMIT = 6;
/** Satış reklamlarının yanında trafik / bilinirlik reklamına ayrılan yer. */
const VISIT_AD_SLOTS = 2;

export function reportMoney(value: number, currency: string, digits = 0): string {
  return `${formatNumber(value, digits)} ${currency.toUpperCase() === "TRY" ? "TL" : currency.toUpperCase()}`;
}

/** Küçük birim maliyetler (tıklama, ziyaret) kuruşuyla yazılır. */
function unitCost(spend: number, count: number, currency: string): string {
  if (count <= 0) return NONE;
  const cost = spend / count;
  return reportMoney(cost, currency, cost < 100 ? 2 : 0);
}

function versus(current: number, previous: number, text: string): string {
  if (!(previous > 0)) return "";
  const d = Math.round(((current - previous) / previous) * 100);
  return `Önceki dönem ${text}${d === 0 ? "" : ` (${d > 0 ? "+" : "-"}%${formatNumber(Math.abs(d))})`}`;
}

/** Kampanyanın / reklamın hangi sonuçla okunacağı. */
export type ResultType =
  | "sales"
  | "message"
  | "form"
  | "lead"
  | "visit"
  | "click"
  | "profile"
  | "reach"
  | "conversion"
  | "googleClick";

type Raw = { spend: number; count: number; value: number; impr: number; clicks: number; sales: number };

const COLUMNS: Record<ResultType, string[]> = {
  sales: ["Satış", "Satış maliyeti", "Reklam getirisi"],
  message: ["Mesaj", "Mesaj maliyeti", "Tıklama oranı"],
  form: ["Form", "Form maliyeti", "Tıklama oranı"],
  lead: ["Lead", "Lead maliyeti", "Tıklama oranı"],
  visit: ["Site ziyareti", "Ziyaret maliyeti", "Tıklama oranı"],
  click: ["Tıklama", "Tıklama maliyeti", "Tıklama oranı"],
  profile: ["Profil tıklaması", "Tıklama maliyeti", "Tıklama oranı"],
  reach: ["Gösterim", "1.000 gösterim", "Tıklama"],
  conversion: ["Dönüşüm", "Dönüşüm maliyeti", "Tıklama oranı"],
  googleClick: ["Tıklama", "Tıklama maliyeti", "Tıklama oranı"],
};

function cellsOf(type: ResultType, r: Raw, currency: string): string[] {
  const ctr = r.impr > 0 ? formatRate((r.clicks / r.impr) * 100) : NONE;
  if (type === "sales")
    return [
      formatConv(r.count),
      unitCost(r.spend, r.count, currency),
      r.spend > 0 && r.value > 0 ? `${formatNumber(r.value / r.spend, 2)}x` : NONE,
    ];
  if (type === "reach") return [formatNumber(r.impr), unitCost(r.spend * 1000, r.impr, currency), formatNumber(r.clicks)];
  if (type === "click" || type === "profile" || type === "googleClick")
    return [formatNumber(r.clicks), unitCost(r.spend, r.clicks, currency), ctr];
  return [type === "conversion" ? formatConv(r.count) : formatLead(r.count), unitCost(r.spend, r.count, currency), ctr];
}

type Structure = { goal: AdGoal; destination: AdDestination; resultKind: TenantKind; mixed: boolean };

function metaType(s: Structure): ResultType {
  if (s.goal === "traffic") return "click";
  if (s.goal === "profile") return "profile";
  if (s.goal === "other") return "reach";
  if (s.resultKind === "ecommerce") return "sales";
  if (s.mixed) return "lead";
  if (s.destination === "messaging") return "message";
  if (s.destination === "form") return "form";
  return "lead";
}

const META_TITLE: Partial<Record<ResultType, string>> = {
  sales: "Satış reklamları",
  message: "Mesaj reklamları",
  form: "Form reklamları",
  lead: "Lead reklamları",
  visit: "Site trafiği reklamları",
  click: "Site trafiği reklamları",
  profile: "Instagram profil reklamları",
  reach: "Bilinirlik ve etkileşim reklamları",
};

const GOOGLE_TITLE: Record<string, string> = {
  SEARCH: "Google Arama reklamları",
  PERFORMANCE_MAX: "Google Performance Max",
  SHOPPING: "Google Alışveriş reklamları",
  DISPLAY: "Google Görüntülü reklamlar",
  VIDEO: "YouTube video reklamları",
  DEMAND_GEN: "Google Demand Gen",
};

type Entry = { name: string; raw: Raw };
type Bucket = { key: string; channel: ChannelId; title: string; type: ResultType; entries: Entry[] };

const emptyRaw = (): Raw => ({ spend: 0, count: 0, value: 0, impr: 0, clicks: 0, sales: 0 });
const sumRaw = (rows: Raw[]): Raw =>
  rows.reduce((t, r) => {
    for (const k of Object.keys(t) as (keyof Raw)[]) t[k] += r[k];
    return t;
  }, emptyRaw());

function toGroup(b: Bucket, currency: string): ReportGroup {
  const entries = [...b.entries].sort((x, y) => y.raw.spend - x.raw.spend);
  const shown = entries.length > ROWS_PER_GROUP ? entries.slice(0, ROWS_PER_GROUP - 1) : entries;
  const rest = entries.slice(shown.length);
  const rows = rest.length
    ? [...shown, { name: `Diğer ${rest.length} kampanya`, raw: sumRaw(rest.map((e) => e.raw)) }]
    : shown;
  const spend = sumRaw(entries.map((e) => e.raw)).spend;
  const columns = [...COLUMNS[b.type]];
  // Trafik reklamından gelen satış gizlenmez: toplam satış bu tabloyla tutar.
  const withSales = b.type !== "sales" && rows.some((r) => r.raw.sales > 0);
  if (withSales) columns[2] = "Satış";
  return {
    key: b.key,
    channel: b.channel,
    title: b.title,
    spend,
    spendText: reportMoney(spend, currency),
    columns,
    rows: rows.map((r) => {
      const cells = cellsOf(b.type, r.raw, currency);
      if (withSales) cells[2] = formatConv(r.raw.sales);
      return { name: r.name, spend: r.raw.spend, spendText: reportMoney(r.raw.spend, currency), cells };
    }),
  };
}

const nameOf = (raw: string) => displayCampaignName(raw) || raw;

/** Harcaması olan bütün kampanyalar (durdurulanlar dahil), türüne göre gruplu. */
export function reportGroups(opts: {
  meta: MockCampaignMetric[];
  google: MockCampaignMetric[];
  snapshot: ControlSnapshot | null;
  googleTypes: Map<string, string>;
  ecommerce: boolean;
  /** Google dönüşümüne sayfa ziyareti karışıyor: tıklamayla okunur. */
  googleClicksOnly: boolean;
  currency: string;
}): ReportGroup[] {
  const { ecommerce, currency } = opts;
  const tenantKind: TenantKind = ecommerce ? "ecommerce" : "lead";
  const known = new Map((opts.snapshot?.campaigns ?? []).map((c) => [c.id, c]));
  const buckets = new Map<string, Bucket>();
  const put = (key: string, b: Omit<Bucket, "key" | "entries">, e: Entry) => {
    const bucket = buckets.get(key) ?? { ...b, key, entries: [] };
    bucket.entries.push(e);
    buckets.set(key, bucket);
  };

  const visits = new Map<Entry, number>();
  for (const c of opts.meta) {
    if (c.spend <= 0) continue;
    const row = known.get(c.campaignId ?? c.campaign);
    let s: Structure;
    if (row) s = { goal: row.goal, destination: row.destination, resultKind: row.resultKind, mixed: row.structure.mixed };
    else {
      const st = resolveStructure({ objective: c.objective, name: c.campaign, conversions: c.conv });
      const parts = { formLeads: c.formLeads ?? 0, messagingStarts: c.messages ?? 0 };
      s = {
        ...st,
        resultKind: resultKindOf({ ...st, ...parts, name: c.campaign, tenantKind, purchases: ecommerce ? c.conv : 0 }),
        mixed: false,
      };
    }
    const type = metaType(s);
    const count =
      type === "sales"
        ? ecommerce ? c.conv : (row?.totals.purchases ?? 0)
        : type === "message"
          ? (c.messages ?? 0)
          : type === "form"
            ? (c.formLeads ?? 0)
            : metaLeads({ messages: c.messages, formLeads: c.formLeads, conv: ecommerce ? 0 : c.conv });
    const entry: Entry = {
      name: nameOf(c.campaign),
      raw: {
        spend: c.spend,
        count,
        value: c.convValue,
        impr: c.impr,
        clicks: c.clicks,
        sales: ecommerce && type !== "sales" ? c.conv : 0,
      },
    };
    // Ziyaret sayısı reklam kayıtlarından gelir; kayıt eksikse tıklama kullanılır.
    if (type === "click" && row && !s.mixed && row.totals.lpv > 0 && row.totals.spend >= c.spend * 0.95)
      visits.set(entry, row.totals.lpv);
    put(`meta-${type}`, { channel: "meta", title: META_TITLE[type]!, type }, entry);
  }
  const traffic = buckets.get("meta-click");
  if (traffic?.entries.every((e) => visits.has(e))) {
    traffic.type = "visit";
    for (const e of traffic.entries) e.raw.count = visits.get(e)!;
  }

  for (const c of opts.google) {
    if (c.spend <= 0) continue;
    const channelType = opts.googleTypes.get(c.campaignId ?? "") ?? "";
    const title = GOOGLE_TITLE[channelType];
    const awareness = (channelType === "DISPLAY" || channelType === "VIDEO") && c.conv <= 0;
    const type: ResultType = awareness
      ? "reach"
      : opts.googleClicksOnly
        ? "googleClick"
        : ecommerce && channelType !== "SEARCH"
          ? "sales"
          : "conversion";
    put(
      `google-${title ? channelType : "other"}-${type}`,
      { channel: "google", title: title ?? "Google Ads", type },
      {
        name: nameOf(c.campaign),
        raw: { spend: c.spend, count: c.conv, value: c.convValue, impr: c.impr, clicks: c.clicks, sales: 0 },
      },
    );
  }
  return [...buckets.values()].map((b) => toGroup(b, currency)).sort((a, b) => b.spend - a.spend);
}

/** Dönemin öne çıkan Meta reklamları; aynı görsel ve amaç tek kart. */
export function reportAds(snapshot: ControlSnapshot | null): ReportAd[] {
  if (!snapshot?.brand) return [];
  const currency = snapshot.brand.currency;
  const campaignName = new Map(snapshot.campaigns.map((c) => [c.id, c.name]));
  type Card = { ad: ControlSnapshot["ads"][number]; type: ResultType; raw: Raw; lpv: number; allLpv: boolean };
  const cards = new Map<string, Card>();
  // Reklamlar harcamaya göre sıralı gelir: kart adı en çok harcayanınki olur.
  for (const ad of snapshot.ads) {
    const t = ad.totals;
    if (t.spend <= 0) continue;
    const type = metaType({ ...ad, mixed: false });
    const clicks = t.linkClicks > 0 ? t.linkClicks : t.clicks;
    const key = `${ad.thumbnailUrl ?? ad.id}|${type}`;
    const card = cards.get(key) ?? { ad, type, raw: emptyRaw(), lpv: 0, allLpv: true };
    card.raw = sumRaw([
      card.raw,
      { spend: t.spend, count: type === "sales" || ad.goal === "sales" ? t.conversions : 0, value: t.convValue, impr: t.impressions, clicks, sales: 0 },
    ]);
    card.lpv += t.lpv;
    card.allLpv &&= t.lpv > 0;
    cards.set(key, card);
  }
  const all = [...cards.values()];
  const byResult = all
    .filter((c) => c.ad.goal === "sales" && c.raw.count > 0)
    .sort((a, b) => b.raw.count - a.raw.count || a.raw.spend - b.raw.spend);
  const byClick = all
    .filter((c) => c.ad.goal !== "sales" && c.raw.clicks > 0)
    .sort((a, b) => b.raw.clicks - a.raw.clicks);
  const visitCount = Math.min(byClick.length, Math.max(VISIT_AD_SLOTS, REPORT_AD_LIMIT - byResult.length));
  const picked = [...byResult.slice(0, REPORT_AD_LIMIT - visitCount), ...byClick.slice(0, visitCount)];

  return picked.map(({ ad, type: base, raw, lpv, allLpv }) => {
    const type: ResultType = base === "click" && allLpv ? "visit" : base;
    const r = type === "visit" ? { ...raw, count: lpv } : raw;
    const cells = cellsOf(type, r, currency);
    const labels = COLUMNS[type];
    return {
      name: ad.name,
      campaign: nameOf(campaignName.get(ad.campaignId ?? "") ?? ad.parent),
      type: META_TITLE[base]!.replace(/ reklamları$/, ""),
      isVideo: ad.format === "video",
      imageUrl: ad.thumbnailUrl,
      link: ad.permalinkUrl && /^https:\/\//.test(ad.permalinkUrl) ? ad.permalinkUrl : null,
      metrics: [
        { label: labels[0]!, value: cells[0]! },
        { label: labels[1]!, value: cells[1]! },
        { label: "Harcama", value: reportMoney(r.spend, currency) },
        { label: labels[2]!, value: cells[2]! },
      ],
    };
  });
}

export function buildReportData(opts: {
  model: PresentationModel;
  from: string;
  to: string;
  metaCampaigns: MockCampaignMetric[];
  googleCampaigns: MockCampaignMetric[];
  snapshot: ControlSnapshot | null;
  googleTypes: Map<string, string>;
  comment: string;
  /** Markanın hesabı olmayan kanallar; verisi de yoksa raporda hiç geçmez. */
  unusedChannels?: ChannelId[];
}): ReportData {
  const { snapshot } = opts;
  const spent = (rows: MockCampaignMetric[], channel: ChannelView) =>
    channel.status === "unknown" ? [] : rows.filter((c) => c.spend > 0);
  // Panel yalnız yayındaki kampanyaları listeler; raporda durdurulanlar da var ki toplam tutsun.
  const model: PresentationModel = {
    ...opts.model,
    meta: { ...opts.model.meta, campaigns: spent(opts.metaCampaigns, opts.model.meta) },
    google: { ...opts.model.google, campaigns: spent(opts.googleCampaigns, opts.model.google) },
  };
  const { currency, prev, meta, google } = model;
  const lead = model.tenantType !== "ecommerce";
  const money = (v: number) => reportMoney(v, currency);
  const count = lead ? formatLead : formatConv;
  const none = meta.status === "unknown" && google.status === "unknown";
  const resultLabel = lead ? "Lead" : "Satış";
  const clicksOnly = lead && model.googlePageVisits > 0;

  const kpi = (label: string, value: string | null, note: string): ReportKpi => ({
    label,
    value: none || value == null ? NONE : value,
    note: none ? "" : note,
  });
  const revenue = model.totalRevenue ?? 0;
  const roas = model.totalSpend > 0 && revenue > 0 ? revenue / model.totalSpend : null;
  const prevRoas = prev.spend > 0 ? (prev.revenue ?? 0) / prev.spend : 0;
  const cost = lead
    ? meta.status === "unknown" ? null : costPerLead(meta.spend, meta.conv)
    : costPerLead(model.totalSpend, model.totalConv);
  const prevCost = (lead ? costPerLead(meta.prevSpend, meta.prevConv) : costPerLead(prev.spend, prev.conv)) ?? 0;

  const kpis = [
    kpi("Toplam reklam harcaması", money(model.totalSpend), versus(model.totalSpend, prev.spend, money(prev.spend))),
    kpi(
      lead ? "Toplam lead" : "Toplam satış",
      count(model.totalConv),
      model.convComparable ? versus(model.totalConv, prev.conv, count(prev.conv)) : "",
    ),
    kpi(
      lead ? "Meta lead maliyeti" : "Satış maliyeti",
      cost == null ? null : money(cost),
      cost == null ? "" : versus(cost, prevCost, money(prevCost)),
    ),
    lead
      ? kpi("Toplam tıklama", formatNumber(model.totalClicks), versus(model.totalClicks, prev.clicks, formatNumber(prev.clicks)))
      : kpi(
          "Reklam getirisi",
          roas == null ? null : `${formatNumber(roas, 2)}x`,
          roas == null ? "" : `1 TL reklama ${formatNumber(roas, 2)} TL satış`.replaceAll("TL", currency === "TRY" ? "TL" : currency) +
            (prevRoas > 0 ? ` · önceki ${formatNumber(prevRoas, 2)}x` : ""),
        ),
  ];

  const unused = (c: ChannelView) => c.status === "unknown" && (opts.unusedChannels ?? []).includes(c.id);
  const channels = [meta, google].filter((c) => !unused(c)).map((c): ReportChannel => ({
    id: c.id,
    name: c.id === "meta" ? "Meta" : "Google",
    known: c.status !== "unknown",
    spend: c.spend,
    results: c.conv,
    cells: [
      money(c.spend),
      count(c.conv),
      c.costPerResult == null ? NONE : money(c.costPerResult),
      formatNumber(c.clicks),
      formatRate(c.ctr),
    ],
  }));

  return {
    brand: model.brand,
    typeLabel: lead ? "Lead / form" : "E-ticaret",
    from: opts.from,
    to: opts.to,
    lead,
    kpis,
    channels,
    channelColumns: ["Harcama", resultLabel, `${resultLabel} maliyeti`, "Tıklama", "Tıklama oranı"],
    totalSpendText: money(model.totalSpend),
    resultLabel,
    daily: model.series.map((p, i) => ({ label: p.label, current: p.conv, previous: model.prevSeries[i]?.conv ?? null })),
    dailyNote: clicksOnly ? "Günlük çubuklarda sayfa ziyareti dönüşümleri de vardır; toplam lead'e dahil değildir." : null,
    // Google dönüşümüne ziyaret karışıyorsa "en çok lead getiren kampanya" güvenilir değildir.
    highlights: none ? [] : buildHighlights(model)
          .filter((h) => h.key !== "best" || !clicksOnly)
          // Raporun yazı tipinde ₺ işareti yok.
          .map((h) => ({ ...h, detail: h.detail.replace(/₺\s?([\d.,]+)/g, "$1 TL") })),
    groups: reportGroups({
      meta: meta.campaigns,
      google: google.campaigns,
      snapshot,
      googleTypes: opts.googleTypes,
      ecommerce: !lead,
      googleClicksOnly: clicksOnly,
      currency,
    }),
    ads: meta.status === "unknown" ? [] : reportAds(snapshot),
    comment: opts.comment.trim(),
  };
}
