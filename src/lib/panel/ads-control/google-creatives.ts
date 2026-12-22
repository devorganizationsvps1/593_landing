import type {
  AdsAdContent,
  AdsAsset,
  AdsAssetGroupRow,
  AdsNetworkRow,
  AdsProductRow,
  AdsVideoRow,
} from "@/lib/integrations/google/ads-creatives";
import type { AdGoal, TenantKind } from "./core";
import type { GAdRow } from "./google-load";
import { addG, EBM_LABEL, emptyG, G_THRESHOLDS, gMetrics, type GTotals } from "./google-rules";
import type { Finding } from "./rules";

/** Google reklam formatları. Her biri kendi yapısı ve ölçütüyle okunur; formatlar birbiriyle kıyaslanmaz. */
export type GFormat = "search" | "pmax" | "shopping" | "video" | "demand_gen" | "display" | "other";

export const G_FORMAT_LABEL: Record<GFormat, string> = {
  search: "Arama",
  pmax: "Performance Max",
  shopping: "Alışveriş",
  video: "Video",
  demand_gen: "Demand Gen",
  display: "Görüntülü",
  other: "Diğer",
};

type Base = { id: string; goal: AdGoal; campaign: string; totals: GTotals; findings: Finding[] };

/** Arama, görüntülü, Demand Gen ve diğer reklamlar. */
export type GAdCreative = Base & {
  format: GFormat;
  name: string;
  adGroup: string;
  adType: string | null;
  content: AdsAdContent | null;
  assets: AdsAsset[];
};
export type GAssetGroupCreative = Base & {
  name: string;
  campaignId: string;
  adStrength: string | null;
  finalUrl: string | null;
  /** null → öğe listesi okunamadı (eksik öğe yargısı verilmez). */
  assets: AdsAsset[] | null;
};
export type GVideoCreative = Base & Pick<AdsVideoRow, "videoId" | "title" | "durationSec" | "views" | "quartiles"> & { format: GFormat };
export type GProductCreative = Base & { title: string; itemId: string; format: GFormat };

export type GoogleCreatives = {
  ads: GAdCreative[];
  assetGroups: GAssetGroupCreative[];
  videos: GVideoCreative[];
  products: GProductCreative[];
  networks: Array<AdsNetworkRow & { goal: AdGoal }>;
};

export const EMPTY_CREATIVES: GoogleCreatives = { ads: [], assetGroups: [], videos: [], products: [], networks: [] };

export type GoogleCreativesRaw = {
  contents: AdsAdContent[];
  adAssets: Map<string, AdsAsset[]>;
  assetGroups: AdsAssetGroupRow[];
  groupAssets: Map<string, AdsAsset[]> | null;
  networks: AdsNetworkRow[];
  videos: AdsVideoRow[];
  products: AdsProductRow[];
};

export function formatOf(channelType: string | null): GFormat {
  switch ((channelType ?? "").toUpperCase()) {
    case "SEARCH": return "search";
    case "PERFORMANCE_MAX": return "pmax";
    case "SHOPPING": return "shopping";
    case "VIDEO": return "video";
    case "DEMAND_GEN": return "demand_gen";
    case "DISPLAY": return "display";
    default: return "other";
  }
}

/** Google'ın öğe grubu sınırları (Performance Max asset requirements). */
export const PMAX_ASSET_SPEC = [
  { type: "HEADLINE", label: "Başlık", min: 3, max: 15 },
  { type: "LONG_HEADLINE", label: "Uzun başlık", min: 1, max: 5 },
  { type: "DESCRIPTION", label: "Açıklama", min: 2, max: 5 },
  { type: "MARKETING_IMAGE", label: "Yatay görsel", min: 1, max: 20 },
  { type: "SQUARE_MARKETING_IMAGE", label: "Kare görsel", min: 1, max: 20 },
  { type: "PORTRAIT_MARKETING_IMAGE", label: "Dikey görsel", min: 0, max: 20 },
  { type: "YOUTUBE_VIDEO", label: "Video", min: 0, max: 15 },
] as const;

const nf = (n: number, d = 1) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: d }).format(n);
const MIN_IMPR = 1000;

/** Arama reklamı: metin çeşitliliği, sabitleme, reklam gücü ve onay. */
export function searchAdFindings(content: AdsAdContent, assets: AdsAsset[]): Finding[] {
  const out: Finding[] = [];
  const h = content.headlines.length;
  const d = content.descriptions.length;
  if (content.adStrength === "POOR")
    out.push({ code: "g-rsa-strength", severity: "warning", title: "Reklam gücü zayıf", action: "Anahtar kelimeleri içeren, birbirinden farklı başlıklar eklenir." });
  if (h > 0 && h < 8)
    out.push({ code: "g-rsa-headlines", severity: "info", title: `${h}/15 başlık kullanılıyor`, action: "Fayda, fiyat, güven ve çağrı içeren farklı başlıklar eklenir." });
  if (d > 0 && d < 3)
    out.push({ code: "g-rsa-descriptions", severity: "info", title: `${d}/4 açıklama kullanılıyor`, action: "Eksik açıklamalar tamamlanır." });
  const pinned = content.headlines.filter((x) => x.pinned).length;
  if (pinned > 0 && pinned === h)
    out.push({ code: "g-rsa-pinned", severity: "warning", title: "Tüm başlıklar sabitlenmiş", action: "Zorunlu olmayan sabitlemeler kaldırılır; Google kombinasyon deneyemiyor." });
  const low = assets.filter((a) => a.label === "LOW").length;
  if (low > 0)
    out.push({ code: "g-asset-low", severity: "warning", title: `Google ${low} öğeyi "düşük" performanslı işaretledi`, action: "Düşük işaretli metinler yenisiyle değiştirilir." });
  return out;
}

function approvalFinding(content: AdsAdContent): Finding[] {
  if (content.approval === "DISAPPROVED")
    return [{ code: "g-ad-disapproved", severity: "critical", title: "Reklam onaylanmadı", action: "Politika ihlali Google Ads'te incelenir, düzeltilip yeniden gönderilir." }];
  if (content.approval === "APPROVED_LIMITED")
    return [{ code: "g-ad-limited", severity: "info", title: "Reklam sınırlı onaylı", action: "Politika nedeni kontrol edilir; bazı aramalarda gösterilmeyebilir." }];
  return [];
}

/** Öğe grubu: eksik öğe türleri. Logo ve işletme adı kampanyaya bağlı olabildiği için yargılanmaz. */
export function assetGroupFindings(g: Pick<AdsAssetGroupRow, "adStrength" | "primaryStatus">, assets: AdsAsset[] | null): Finding[] {
  const out: Finding[] = [];
  if (g.primaryStatus === "NOT_ELIGIBLE")
    out.push({ code: "g-ag-not-eligible", severity: "critical", title: "Öğe grubu yayınlanamıyor", action: "Onay durumu ve kampanya durumu Google Ads'te kontrol edilir." });
  if (g.primaryStatus === "LIMITED")
    out.push({ code: "g-ag-limited", severity: "warning", title: "Öğe grubu sınırlı yayında", action: "Politika nedeniyle kısıtlanan öğeler değiştirilir." });
  if (!assets) return out;
  if (assets.length === 0) {
    out.push({ code: "g-ag-feed-only", severity: "info", title: "Öğe eklenmemiş; yalnızca ürün feed'i kullanılıyor olabilir", action: "YouTube ve Görüntülü Ağ'da da görünmek isteniyorsa metin, görsel ve video eklenir." });
    return out;
  }
  if (g.adStrength === "POOR")
    out.push({ code: "g-ag-strength", severity: "warning", title: "Öğe grubunun reklam gücü zayıf", action: "Eksik öğe türleri tamamlanır, birbirine benzeyen metinler çeşitlendirilir." });
  const count = (t: string) => assets.filter((a) => a.fieldType === t).length;
  const below = PMAX_ASSET_SPEC.filter((s) => count(s.type) < s.min);
  if (below.length > 0)
    out.push({ code: "g-ag-required", severity: "warning", title: `Zorunlu öğe eksik: ${below.map((s) => s.label.toLocaleLowerCase("tr")).join(", ")}`, action: "En az sayıya tamamlanır." });
  if (count("YOUTUBE_VIDEO") === 0)
    out.push({ code: "g-ag-no-video", severity: "warning", title: "Video yok", action: "En az 10 saniyelik yatay ve dikey video eklenir; yoksa Google görsellerden otomatik video üretebilir." });
  if (count("PORTRAIT_MARKETING_IMAGE") === 0)
    out.push({ code: "g-ag-no-portrait", severity: "info", title: "Dikey (4:5) görsel yok", action: "Mobil yerleşimler için dikey görsel eklenir." });
  return out;
}

/** Sonuç yargısı: yalnızca satış hedefinde ve yalnızca aynı formattaki akranlarla. */
export function outcomeFindings(opts: {
  totals: GTotals;
  goal: AdGoal;
  /** Aynı format + hedefteki tüm satırlar (kendisi dahil). */
  peers: GTotals[];
  kind: TenantKind;
  refCpa: number | null;
  noun: string;
  action: string;
}): Finding[] {
  if (opts.goal !== "sales") return [];
  const { totals: t, noun, action } = opts;
  const m = gMetrics(t);
  const multiple = G_THRESHOLDS.closeCpaMultiple;
  if (t.conv <= 0) {
    return opts.refCpa != null && opts.refCpa > 0 && t.cost >= opts.refCpa * multiple
      ? [{ code: "g-cr-no-conv", severity: "critical", title: `${noun} ${EBM_LABEL} eşiğinin ${multiple} katını harcadı, dönüşüm yok`, action }]
      : [];
  }
  if (opts.peers.length < 2) return [];
  const sum = emptyG();
  for (const p of opts.peers) addG(sum, p);
  const avg = gMetrics(sum);
  if (opts.kind === "ecommerce" && avg.roas != null && avg.roas > 0) {
    const ratio = (m.roas ?? 0) / avg.roas;
    return ratio <= 0.6
      ? [{ code: "g-cr-roas-low", severity: "warning", title: `${noun} ROAS'ı aynı türün ortalamasının %${nf(ratio * 100, 0)}'i`, action }]
      : [];
  }
  return m.cpa != null && avg.cpa != null && avg.cpa > 0 && m.cpa >= avg.cpa * 1.5
    ? [{ code: "g-cr-ebm-high", severity: "warning", title: `${noun} ${EBM_LABEL}'si aynı türün ${nf(m.cpa / avg.cpa)} katı`, action }]
    : [];
}

/** Video: CTR değil, izlenme oranı ve ilk çeyrek kaybı. */
export function videoFindings(v: Pick<AdsVideoRow, "impr" | "views" | "quartiles">, peers: Array<Pick<AdsVideoRow, "impr" | "views" | "quartiles">>): Finding[] {
  if (v.impr < MIN_IMPR) return [];
  const out: Finding[] = [];
  // Atlanamayan ve bumper reklamlarda TrueView izlenmesi yazılmaz; oran yargılanmaz.
  const skippable = peers.filter((p) => p.views > 0);
  if (v.views > 0 && skippable.length > 1) {
    const avg = skippable.reduce((s, p) => s + p.views, 0) / skippable.reduce((s, p) => s + p.impr, 0);
    const own = v.views / v.impr;
    if (own < avg * 0.6)
      out.push({ code: "g-video-view-rate", severity: "warning", title: `İzlenme oranı %${nf(own * 100)}, video ortalaması %${nf(avg * 100)}`, action: "İlk 5 saniye yeniden kurgulanır: marka ve vaat en başta verilir." });
  }
  if (v.quartiles && v.quartiles[0] < 50)
    out.push({ code: "g-video-early-drop", severity: "info", title: `Gösterimlerin yalnızca %${nf(v.quartiles[0], 0)}'i videonun ilk çeyreğini geçiyor`, action: "Açılış sahnesi kısaltılır; daha kısa bir sürüm denenir." });
  return out;
}

const toT = (r: { spend: number; impr: number; clicks: number; conv: number; convValue: number }): GTotals => ({
  cost: r.spend, impr: r.impr, clicks: r.clicks, conv: r.conv, convValue: r.convValue,
});

const PARENT_SEP = " › ";

export function buildGoogleCreatives(
  raw: GoogleCreativesRaw,
  ctx: {
    ads: GAdRow[];
    goalOf: (campaignId: string, campaign: string) => AdGoal;
    kind: TenantKind;
    refCpa: number | null;
  },
): GoogleCreatives {
  const { goalOf, kind, refCpa } = ctx;
  const contentById = new Map(raw.contents.map((c) => [c.adId, c]));
  const videoAdIds = new Set(raw.videos.map((v) => v.adId));
  const productFormats = new Set(raw.products.map((p) => formatOf(p.channelType)));

  // Ürün ve video verisi geldiyse aynı harcama reklam satırı olarak ikinci kez gösterilmez.
  const ads: GAdCreative[] = ctx.ads.flatMap((ad) => {
    const format = formatOf(ad.channelType);
    if (format === "shopping" && productFormats.has("shopping")) return [];
    if (format === "video" && videoAdIds.has(ad.id)) return [];
    const content = contentById.get(ad.id) ?? null;
    const assets = raw.adAssets.get(ad.id) ?? [];
    const i = ad.parent.indexOf(PARENT_SEP);
    return [{
      id: ad.id,
      format,
      goal: ad.goal,
      name: ad.name,
      campaign: i < 0 ? ad.parent : ad.parent.slice(0, i),
      adGroup: i < 0 ? "" : ad.parent.slice(i + PARENT_SEP.length),
      adType: ad.adType,
      totals: ad.totals,
      content,
      assets,
      findings: [
        ...(content ? approvalFinding(content) : []),
        ...ad.findings,
        ...(content && format === "search" ? searchAdFindings(content, assets) : []),
      ],
    }];
  });

  const peersOf = <R extends { campaignId: string; campaign: string }>(rows: R[], same: (r: R) => boolean, goal: AdGoal) =>
    rows.filter((r) => same(r) && goalOf(r.campaignId, r.campaign) === goal);

  const assetGroups = raw.assetGroups.map((g): GAssetGroupCreative => {
    const goal = goalOf(g.campaignId, g.campaign);
    const assets = raw.groupAssets ? (raw.groupAssets.get(g.id) ?? []) : null;
    return {
      id: g.id, name: g.name, goal, campaign: g.campaign, campaignId: g.campaignId,
      adStrength: g.adStrength, finalUrl: g.finalUrl, totals: toT(g), assets,
      findings: [
        ...outcomeFindings({
          totals: toT(g), goal, kind, refCpa, noun: "Öğe grubu",
          peers: peersOf(raw.assetGroups, () => true, goal).map(toT),
          action: "Kitle sinyali, arama temaları ve açılış sayfası kontrol edilir; zayıf öğeler yenilenir.",
        }),
        ...assetGroupFindings(g, assets),
      ],
    };
  });

  const adById = new Map(ctx.ads.map((a) => [a.id, a]));
  const videos = raw.videos.map((v): GVideoCreative => {
    const goal = goalOf(v.campaignId, v.campaign);
    const same = peersOf(raw.videos, (x) => x.channelType === v.channelType, goal);
    const content = contentById.get(v.adId);
    return {
      id: v.id, format: formatOf(v.channelType), goal, campaign: v.campaign, totals: toT(v),
      videoId: v.videoId, title: v.title, durationSec: v.durationSec, views: v.views, quartiles: v.quartiles,
      findings: [
        ...(content ? approvalFinding(content) : []),
        ...(adById.get(v.adId)?.findings ?? []),
        ...videoFindings(v, same),
      ],
    };
  });

  const products = raw.products.map((p): GProductCreative => {
    const goal = goalOf(p.campaignId, p.campaign);
    return {
      id: p.id, title: p.title, itemId: p.itemId, format: formatOf(p.channelType), goal, campaign: p.campaign, totals: toT(p),
      findings: outcomeFindings({
        totals: toT(p), goal, kind, refCpa, noun: "Ürün",
        peers: peersOf(raw.products, (x) => x.channelType === p.channelType, goal).map(toT),
        action: "Fiyat, stok, başlık ve görsel kontrol edilir; verimsizse ayrı kampanyaya alınır veya hariç tutulur.",
      }),
    };
  });

  return {
    ads, assetGroups, videos, products,
    networks: raw.networks.map((n) => ({ ...n, goal: goalOf(n.campaignId, "") })),
  };
}
