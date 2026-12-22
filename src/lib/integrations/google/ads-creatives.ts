import {
  adsSearch,
  applyCounted,
  CAMPAIGN_IN_PERIOD,
  countedConversionsByKey,
  METRIC_SELECT,
  metricsFromRow,
  type AdsTenantType,
  type MetricsFields,
} from "./ads";

/**
 * Google reklam içerikleri (salt okunur GAQL). Her format kendi kaynağından okunur:
 * arama/görüntülü → reklam + öğeleri, PMax → öğe grubu, video → video, alışveriş → ürün.
 */

type Range = { customerId: string; from: string; to: string };
type RangeWithType = Range & { tenantType: AdsTenantType };
type Metrics = ReturnType<typeof metricsFromRow>;

export type AdsText = { text: string; pinned: string | null };
export type AdsAdContent = {
  adId: string;
  adStrength: string | null;
  approval: string | null;
  finalUrl: string | null;
  paths: string[];
  headlines: AdsText[];
  descriptions: AdsText[];
  /** Görüntülü reklamın görselleri; öğe görünümü bu türü desteklemez, metrikleri yoktur. */
  images: string[];
};
export type AdsAsset = {
  id: string;
  fieldType: string;
  text: string | null;
  imageUrl: string | null;
  videoId: string | null;
  /** BEST / GOOD / LOW… — Google vermediyse null. */
  label: string | null;
  /** Dönemde metrik satırı yoksa 0. Bir gösterimde çok öğe sunulur; satırlar toplanmaz. */
  impr: number;
  clicks: number;
};
export type AdsAssetGroupRow = Metrics & {
  id: string;
  name: string;
  campaignId: string;
  campaign: string;
  adStrength: string | null;
  primaryStatus: string | null;
  finalUrl: string | null;
};
export type AdsNetworkRow = { campaignId: string; network: string; spend: number; impr: number; clicks: number };
export type AdsVideoRow = Metrics & {
  id: string;
  videoId: string;
  title: string;
  durationSec: number | null;
  adId: string;
  campaignId: string;
  campaign: string;
  channelType: string | null;
  views: number;
  /** Gösterimlerin videonun %25/50/75/100'üne ulaşma oranı (%). */
  quartiles: [number, number, number, number] | null;
};
export type AdsProductRow = Metrics & {
  id: string;
  itemId: string;
  title: string;
  campaignId: string;
  campaign: string;
  channelType: string | null;
};

type TextJson = { text?: string; pinnedField?: string };
type AssetJson = {
  resourceName?: string;
  id?: string;
  name?: string;
  textAsset?: { text?: string };
  imageAsset?: { fullSize?: { url?: string } };
  youtubeVideoAsset?: { youtubeVideoId?: string; youtubeVideoTitle?: string };
};
type Row = {
  campaign?: { id?: string; name?: string; advertisingChannelType?: string };
  adGroupAd?: {
    adStrength?: string;
    policySummary?: { approvalStatus?: string };
    ad?: {
      id?: string;
      finalUrls?: string[];
      responsiveSearchAd?: { headlines?: TextJson[]; descriptions?: TextJson[]; path1?: string; path2?: string };
      responsiveDisplayAd?: {
        headlines?: TextJson[];
        descriptions?: TextJson[];
        marketingImages?: Array<{ asset?: string }>;
        squareMarketingImages?: Array<{ asset?: string }>;
      };
      imageAd?: { imageUrl?: string };
      demandGenMultiAssetAd?: { headlines?: TextJson[]; descriptions?: TextJson[] };
    };
  };
  adGroupAdAssetView?: { fieldType?: string; performanceLabel?: string };
  assetGroup?: { id?: string; name?: string; adStrength?: string; primaryStatus?: string; finalUrls?: string[] };
  assetGroupAsset?: { resourceName?: string; fieldType?: string };
  asset?: AssetJson;
  video?: { id?: string; title?: string; durationMillis?: string };
  segments?: { adNetworkType?: string; productItemId?: string; productTitle?: string };
  metrics?: MetricsFields & {
    videoTrueviewViews?: string;
    videoQuartileP25Rate?: number;
    videoQuartileP50Rate?: number;
    videoQuartileP75Rate?: number;
    videoQuartileP100Rate?: number;
  };
};

const ASSET_SELECT = `
  asset.id,
  asset.name,
  asset.text_asset.text,
  asset.image_asset.full_size.url,
  asset.youtube_video_asset.youtube_video_id,
  asset.youtube_video_asset.youtube_video_title
`;

const known = (v: string | undefined): string | null =>
  v && !["UNSPECIFIED", "UNKNOWN", "NOT_APPLICABLE"].includes(v) ? v : null;

const during = (r: Range) => `segments.date BETWEEN '${r.from}' AND '${r.to}'`;

async function rowsOf(customerId: string, query: string): Promise<Row[]> {
  const { json } = await adsSearch({ customerId, query });
  return (json.results ?? []) as Row[];
}

const texts = (list: TextJson[] | undefined): AdsText[] =>
  (list ?? []).flatMap((t) => (t.text ? [{ text: t.text, pinned: known(t.pinnedField) }] : []));

function assetOf(row: Row, fieldType: string | undefined): Omit<AdsAsset, "label" | "impr" | "clicks"> {
  const a = row.asset;
  return {
    id: a?.id ?? "",
    fieldType: fieldType ?? "UNKNOWN",
    text: a?.textAsset?.text ?? a?.youtubeVideoAsset?.youtubeVideoTitle ?? null,
    imageUrl: a?.imageAsset?.fullSize?.url ?? null,
    videoId: a?.youtubeVideoAsset?.youtubeVideoId ?? null,
  };
}

/** Reklam metni, reklam gücü ve onay durumu. */
export async function fetchAdContents(r: Range): Promise<AdsAdContent[]> {
  const rows = await rowsOf(r.customerId, `
    SELECT
      ad_group_ad.ad.id,
      ad_group_ad.ad_strength,
      ad_group_ad.policy_summary.approval_status,
      ad_group_ad.ad.final_urls,
      ad_group_ad.ad.responsive_search_ad.headlines,
      ad_group_ad.ad.responsive_search_ad.descriptions,
      ad_group_ad.ad.responsive_search_ad.path1,
      ad_group_ad.ad.responsive_search_ad.path2,
      ad_group_ad.ad.responsive_display_ad.headlines,
      ad_group_ad.ad.responsive_display_ad.descriptions,
      ad_group_ad.ad.responsive_display_ad.marketing_images,
      ad_group_ad.ad.responsive_display_ad.square_marketing_images,
      ad_group_ad.ad.image_ad.image_url,
      ad_group_ad.ad.demand_gen_multi_asset_ad.headlines,
      ad_group_ad.ad.demand_gen_multi_asset_ad.descriptions,
      metrics.cost_micros
    FROM ad_group_ad
    WHERE ${during(r)}
      AND ${CAMPAIGN_IN_PERIOD}
      AND ad_group_ad.status != 'REMOVED'
    ORDER BY metrics.cost_micros DESC
    LIMIT 100
  `);
  const imageRefs = (row: Row): string[] => {
    const rda = row.adGroupAd?.ad?.responsiveDisplayAd;
    return [...(rda?.marketingImages ?? []), ...(rda?.squareMarketingImages ?? [])].flatMap((i) =>
      i.asset && /^customers\/\d+\/assets\/\d+$/.test(i.asset) ? [i.asset] : [],
    );
  };
  const refs = [...new Set(rows.flatMap(imageRefs))];
  const urlByRef = new Map<string, string>();
  if (refs.length > 0) {
    const images = await rowsOf(r.customerId, `
      SELECT asset.resource_name, asset.image_asset.full_size.url
      FROM asset
      WHERE asset.resource_name IN (${refs.map((x) => `'${x}'`).join(",")})
    `);
    for (const { asset } of images) {
      const url = asset?.imageAsset?.fullSize?.url;
      if (asset?.resourceName && url) urlByRef.set(asset.resourceName, url);
    }
  }
  return rows.flatMap((row) => {
    const ad = row.adGroupAd?.ad;
    if (!ad?.id) return [];
    const body = ad.responsiveSearchAd ?? ad.responsiveDisplayAd ?? ad.demandGenMultiAssetAd;
    return [{
      adId: ad.id,
      adStrength: known(row.adGroupAd?.adStrength),
      approval: known(row.adGroupAd?.policySummary?.approvalStatus),
      finalUrl: ad.finalUrls?.[0] ?? null,
      paths: [ad.responsiveSearchAd?.path1, ad.responsiveSearchAd?.path2].filter((p): p is string => !!p),
      headlines: texts(body?.headlines),
      descriptions: texts(body?.descriptions),
      images: [ad.imageAd?.imageUrl, ...imageRefs(row).map((x) => urlByRef.get(x))].filter((u): u is string => !!u),
    }];
  });
}

/** Reklam kimliği → başlık, açıklama ve görsellerin tek tek performansı. */
export async function fetchAdAssets(r: Range): Promise<Map<string, AdsAsset[]>> {
  const rows = await rowsOf(r.customerId, `
    SELECT
      ad_group_ad.ad.id,
      ad_group_ad_asset_view.field_type,
      ad_group_ad_asset_view.performance_label,
      ${ASSET_SELECT},
      metrics.impressions,
      metrics.clicks
    FROM ad_group_ad_asset_view
    WHERE ${during(r)}
      AND ${CAMPAIGN_IN_PERIOD}
    ORDER BY metrics.impressions DESC
    LIMIT 1500
  `);
  const out = new Map<string, AdsAsset[]>();
  for (const row of rows) {
    const adId = row.adGroupAd?.ad?.id;
    if (!adId) continue;
    const view = row.adGroupAdAssetView;
    out.set(adId, [
      ...(out.get(adId) ?? []),
      {
        ...assetOf(row, view?.fieldType),
        label: known(view?.performanceLabel),
        impr: Number(row.metrics?.impressions ?? 0),
        clicks: Number(row.metrics?.clicks ?? 0),
      },
    ]);
  }
  return out;
}

export async function fetchAssetGroups(r: RangeWithType): Promise<AdsAssetGroupRow[]> {
  const rows = (await rowsOf(r.customerId, `
    SELECT
      campaign.id,
      campaign.name,
      asset_group.id,
      asset_group.name,
      asset_group.ad_strength,
      asset_group.primary_status,
      asset_group.final_urls,
      ${METRIC_SELECT}
    FROM asset_group
    WHERE ${during(r)}
      AND ${CAMPAIGN_IN_PERIOD}
      AND asset_group.status != 'REMOVED'
    ORDER BY metrics.cost_micros DESC
    LIMIT 100
  `)).map((row) => ({
    id: row.assetGroup?.id ?? "",
    name: row.assetGroup?.name ?? "(öğe grubu)",
    campaignId: row.campaign?.id ?? "",
    campaign: row.campaign?.name ?? "(kampanya)",
    adStrength: known(row.assetGroup?.adStrength),
    primaryStatus: known(row.assetGroup?.primaryStatus),
    finalUrl: row.assetGroup?.finalUrls?.[0] ?? null,
    ...metricsFromRow(row.metrics),
  }));
  if (rows.length === 0) return rows;
  const counted = await countedConversionsByKey({
    ...r,
    resource: "asset_group",
    selectKeys: ["asset_group.id"],
    extraWhere: "",
    keyOf: (raw) => (raw as Row).assetGroup?.id ?? null,
  });
  return applyCounted(rows, counted, (x) => x.id);
}

/**
 * Öğe grubu kimliği → bağlı tüm öğeler. Envanter tarih filtresiz okunur ki hiç
 * gösterilmeyen öğe "eksik" sayılmasın; metrikler ayrı sorgudan eklenir.
 */
export async function fetchAssetGroupAssets(r: Range): Promise<Map<string, AdsAsset[]>> {
  const [links, stats] = await Promise.all([
    rowsOf(r.customerId, `
      SELECT asset_group.id, asset_group_asset.resource_name, asset_group_asset.field_type, ${ASSET_SELECT}
      FROM asset_group_asset
      WHERE asset_group_asset.status = 'ENABLED'
        AND asset_group.status != 'REMOVED'
        AND ${CAMPAIGN_IN_PERIOD}
    `),
    rowsOf(r.customerId, `
      SELECT asset_group_asset.resource_name, metrics.impressions, metrics.clicks
      FROM asset_group_asset
      WHERE ${during(r)}
        AND ${CAMPAIGN_IN_PERIOD}
    `),
  ]);
  const byLink = new Map(stats.map((s) => [s.assetGroupAsset?.resourceName, s.metrics]));
  const out = new Map<string, AdsAsset[]>();
  for (const row of links) {
    const groupId = row.assetGroup?.id;
    if (!groupId) continue;
    const m = byLink.get(row.assetGroupAsset?.resourceName);
    out.set(groupId, [
      ...(out.get(groupId) ?? []),
      {
        ...assetOf(row, row.assetGroupAsset?.fieldType),
        label: null,
        impr: Number(m?.impressions ?? 0),
        clicks: Number(m?.clicks ?? 0),
      },
    ]);
  }
  return out;
}

/** PMax harcamasının ağlara dağılımı (Arama, YouTube, Görüntülü…). */
export async function fetchPmaxNetworks(r: Range): Promise<AdsNetworkRow[]> {
  const rows = await rowsOf(r.customerId, `
    SELECT campaign.id, segments.ad_network_type, metrics.cost_micros, metrics.impressions, metrics.clicks
    FROM campaign
    WHERE ${during(r)}
      AND ${CAMPAIGN_IN_PERIOD}
      AND campaign.advertising_channel_type = 'PERFORMANCE_MAX'
  `);
  return rows.map((row) => {
    const m = metricsFromRow(row.metrics);
    return {
      campaignId: row.campaign?.id ?? "",
      network: row.segments?.adNetworkType ?? "UNKNOWN",
      spend: m.spend,
      impr: m.impr,
      clicks: m.clicks,
    };
  });
}

export async function fetchVideos(r: RangeWithType): Promise<AdsVideoRow[]> {
  const key = (row: Row) => `${row.video?.id ?? ""}~${row.adGroupAd?.ad?.id ?? ""}`;
  const rows = (await rowsOf(r.customerId, `
    SELECT
      video.id,
      video.title,
      video.duration_millis,
      ad_group_ad.ad.id,
      campaign.id,
      campaign.name,
      campaign.status,
      campaign.advertising_channel_type,
      ${METRIC_SELECT},
      metrics.video_trueview_views,
      metrics.video_quartile_p25_rate,
      metrics.video_quartile_p50_rate,
      metrics.video_quartile_p75_rate,
      metrics.video_quartile_p100_rate
    FROM video
    WHERE ${during(r)}
      AND ${CAMPAIGN_IN_PERIOD}
    ORDER BY metrics.cost_micros DESC
    LIMIT 100
  `)).map((row) => {
    const m = row.metrics;
    const q = [m?.videoQuartileP25Rate, m?.videoQuartileP50Rate, m?.videoQuartileP75Rate, m?.videoQuartileP100Rate]
      .map((v) => Number(v ?? 0) * 100) as [number, number, number, number];
    return {
      id: key(row),
      videoId: row.video?.id ?? "",
      title: row.video?.title || "(adsız video)",
      durationSec: row.video?.durationMillis ? Math.round(Number(row.video.durationMillis) / 1000) : null,
      adId: row.adGroupAd?.ad?.id ?? "",
      campaignId: row.campaign?.id ?? "",
      campaign: row.campaign?.name ?? "(kampanya)",
      channelType: row.campaign?.advertisingChannelType ?? null,
      views: Number(m?.videoTrueviewViews ?? 0),
      quartiles: q[0] > 0 ? q : null,
      ...metricsFromRow(m),
    };
  });
  if (rows.length === 0) return rows;
  const counted = await countedConversionsByKey({
    ...r,
    resource: "video",
    selectKeys: ["video.id", "ad_group_ad.ad.id"],
    extraWhere: "",
    keyOf: (raw) => key(raw as Row),
  });
  return applyCounted(rows, counted, (x) => x.id);
}

/** Alışveriş ve ürün feed'li PMax: ürün bazında performans. */
export async function fetchProducts(r: RangeWithType): Promise<AdsProductRow[]> {
  const key = (row: Row) => `${row.campaign?.id ?? ""}~${row.segments?.productItemId ?? ""}`;
  const rows = (await rowsOf(r.customerId, `
    SELECT
      segments.product_item_id,
      segments.product_title,
      campaign.id,
      campaign.name,
      campaign.status,
      campaign.advertising_channel_type,
      ${METRIC_SELECT}
    FROM shopping_performance_view
    WHERE ${during(r)}
      AND ${CAMPAIGN_IN_PERIOD}
    ORDER BY metrics.cost_micros DESC
    LIMIT 150
  `)).map((row) => ({
    id: key(row),
    itemId: row.segments?.productItemId ?? "",
    title: row.segments?.productTitle || row.segments?.productItemId || "(ürün)",
    campaignId: row.campaign?.id ?? "",
    campaign: row.campaign?.name ?? "(kampanya)",
    channelType: row.campaign?.advertisingChannelType ?? null,
    ...metricsFromRow(row.metrics),
  }));
  // Başlığı dönem içinde değişen ürün iki satır gelir; tek üründe birleştir.
  const merged = new Map<string, AdsProductRow>();
  for (const row of rows) {
    const p = merged.get(row.id);
    if (!p) merged.set(row.id, { ...row });
    else {
      p.spend += row.spend;
      p.impr += row.impr;
      p.clicks += row.clicks;
      p.conv += row.conv;
      p.convValue += row.convValue;
    }
  }
  const list = [...merged.values()];
  if (list.length === 0) return list;
  const counted = await countedConversionsByKey({
    ...r,
    resource: "shopping_performance_view",
    selectKeys: ["campaign.id", "segments.product_item_id"],
    extraWhere: "",
    keyOf: (raw) => key(raw as Row),
  });
  return applyCounted(list, counted, (x) => x.id);
}
