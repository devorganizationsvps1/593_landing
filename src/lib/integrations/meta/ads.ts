import type { TenantType } from "@prisma/client";
import { iterateYmdRanges } from "@/lib/date/tr";
import { deriveMetaKpis } from "@/lib/integrations/meta/insights";
import {
  META_INSIGHT_BASE_FIELDS,
  mapActions,
  mergeVideoActions,
} from "@/lib/integrations/meta/metrics";
import { getMetaSystemUserToken } from "@/lib/integrations/tokens";
import { graphFetch } from "@/lib/integrations/meta/graph";

const GRAPH = "https://graph.facebook.com/v21.0";

/**
 * Reklam düzeyi günlük insight: kampanya çekiminden daha küçük pencere —
 * 30 günlük ad × gün sorgusu büyük hesaplarda "Service temporarily unavailable" veriyor.
 */
const META_AD_INSIGHTS_CHUNK_DAYS = 10;

export type MetaAdCreativeRow = {
  adId: string;
  adName: string;
  adsetId: string;
  adsetName: string;
  campaignId: string;
  campaignName: string;
  status: string;
  effectiveStatus: string;
  creativeId: string;
  /** Medya değişim sinyali (image_hash). */
  imageHash: string;
  /** effective_object_story_id || object_story_id. */
  effectiveObjectStoryId: string;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  permalinkUrl: string | null;
  linkUrl: string | null;
  /** Kreatif url_tags (utm_…) — kurulum kontrolü. */
  urlTags: string | null;
  objectType: string | null;
  /** Meta Graph updated_time (ISO). */
  updatedTime: string | null;
};

export type MetaAdInsightRow = {
  date: string;
  adId: string;
  adName: string;
  campaignId: string;
  campaignName: string;
  adsetId: string;
  adsetName: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  ctr: number | null;
  cpc: number | null;
  actions: Record<string, number>;
  actionValues: Record<string, number>;
  conversions: number;
  convValue: number;
  cpa: number | null;
  roas: number | null;
};

type GraphErr = {
  message?: string;
  code?: number;
  error_subcode?: number;
  error_user_title?: string;
  error_user_msg?: string;
};

/** Meta hata gövdesi → okunur metin (kod + alt kod + kullanıcı mesajı). */
function graphErrorText(err: GraphErr | undefined, fallback: string): string {
  if (!err) return fallback;
  const parts = [err.message || fallback];
  if (err.error_user_msg) parts.push(err.error_user_msg);
  const codes = [err.code != null ? `#${err.code}` : null, err.error_subcode != null ? `sub ${err.error_subcode}` : null]
    .filter(Boolean)
    .join(" ");
  return `${parts.join(" — ")}${codes ? ` (${codes})` : ""}`;
}

function actId(metaAccountId: string): string {
  return metaAccountId.startsWith("act_")
    ? metaAccountId
    : `act_${metaAccountId}`;
}

type GraphCreative = {
  id?: string;
  name?: string;
  thumbnail_url?: string;
  image_url?: string;
  image_hash?: string;
  object_type?: string;
  link_url?: string;
  url_tags?: string;
  effective_object_story_id?: string;
  object_story_id?: string;
  /** Public Instagram post URL when the creative is an IG media/boost. */
  instagram_permalink_url?: string;
  effective_instagram_media_id?: string;
  object_story_spec?: {
    link_data?: { link?: string; image_hash?: string; picture?: string };
    video_data?: { image_url?: string; video_id?: string; image_hash?: string };
    page_id?: string;
  };
};

type GraphAd = {
  id?: string;
  name?: string;
  status?: string;
  effective_status?: string;
  campaign_id?: string;
  adset_id?: string;
  campaign?: { id?: string; name?: string };
  adset?: { id?: string; name?: string };
  creative?: GraphCreative;
  updated_time?: string;
  /** Ads Manager preview — NOT the public post; avoid for “open published”. */
  preview_shareable_link?: string;
};

function extractLinkUrl(creative: GraphCreative | undefined): string | null {
  if (!creative) return null;
  if (creative.link_url) return creative.link_url;
  const link = creative.object_story_spec?.link_data?.link;
  if (link) return link;
  return null;
}

/**
 * Public place where the creative runs (Facebook / Instagram post).
 * Never prefer preview_shareable_link — that opens Business Manager.
 */
function extractPermalink(
  _ad: GraphAd,
  creative: GraphCreative | undefined,
): string | null {
  if (!creative) return null;
  if (creative.instagram_permalink_url) {
    return creative.instagram_permalink_url;
  }
  const storyId =
    creative.effective_object_story_id || creative.object_story_id;
  if (storyId) {
    // pageId_postId — public facebook.com URL (incl. many unpublished/dark posts)
    return `https://www.facebook.com/${storyId}`;
  }
  if (creative.effective_instagram_media_id) {
    return `https://www.instagram.com/p/${creative.effective_instagram_media_id}/`;
  }
  return null;
}

/**
 * Ads + creatives — two-phase to avoid Meta "reduce the amount of data":
 * 1) List ads with creative id only (small pages)
 * 2) Batch-fetch creative thumbnails/links by id
 */
export async function fetchMetaAdsWithCreatives(opts: {
  metaAccountId: string;
}): Promise<MetaAdCreativeRow[]> {
  const token = getMetaSystemUserToken();
  const account = actId(opts.metaAccountId);

  const listFields = [
    "id",
    "name",
    "status",
    "effective_status",
    "campaign_id",
    "campaign{name}",
    "adset_id",
    "adset{name}",
    "updated_time",
    "preview_shareable_link",
    "creative{id}",
  ].join(",");

  // Yapı + durum: arşiv/silinmiş hariç (PAUSED dahil). Kreatif medya yalnızca
  // ACTIVE için çekilir — yükü sınırlamak için.
  const filtering = JSON.stringify([
    {
      field: "effective_status",
      operator: "NOT_IN",
      value: ["DELETED", "ARCHIVED"],
    },
  ]);

  type Listed = {
    ad: GraphAd;
    creativeId: string;
  };
  const listed: Listed[] = [];
  let limit = 50;

  for (let attempt = 0; attempt < 2; attempt++) {
    listed.length = 0;
    const params = new URLSearchParams({
      access_token: token,
      fields: listFields,
      limit: String(limit),
      filtering,
    });
    let url: string | null = `${GRAPH}/${account}/ads?${params}`;
    let failed = false;

    while (url) {
      const { res, json: rawJson } = await graphFetch(url);
      const json = rawJson as {
        data?: GraphAd[];
        paging?: { next?: string };
        error?: GraphErr;
      };
      if (!res.ok || json.error) {
        const msg = graphErrorText(json.error, `Meta ads ${res.status} for ${account}`);
        if (/reduce the amount of data/i.test(msg) && limit > 15) {
          limit = 15;
          failed = true;
          break;
        }
        throw new Error(msg);
      }
      for (const ad of json.data ?? []) {
        if (!ad.id) continue;
        listed.push({ ad, creativeId: ad.creative?.id || "" });
      }
      url = json.paging?.next ?? null;
    }
    if (!failed) break;
  }

  const creativeIds = [
    ...new Set(
      listed
        .filter((x) => {
          const eff = (x.ad.effective_status || x.ad.status || "").toUpperCase();
          return eff === "ACTIVE";
        })
        .map((x) => x.creativeId)
        .filter(Boolean),
    ),
  ];
  const creativeById = new Map<string, GraphCreative>();

  // Meta allows ?ids=a,b,c — keep batches small
  const CREATIVE_BATCH = 20;
  for (let i = 0; i < creativeIds.length; i += CREATIVE_BATCH) {
    const batch = creativeIds.slice(i, i + CREATIVE_BATCH);
    const params = new URLSearchParams({
      access_token: token,
      ids: batch.join(","),
      // Varsayılan thumbnail 64×64 — tam boy görseli olmayan (IG gönderisi,
      // video) kreatifler kartta bulanık/boş kalıyordu.
      thumbnail_width: "720",
      thumbnail_height: "720",
      // image_hash → full-res via adimages; thumbnail_url is often ~64–128px (blurry when stretched)
          fields:
            "id,thumbnail_url,image_url,image_hash,object_type,link_url,url_tags,effective_object_story_id,object_story_id,instagram_permalink_url,effective_instagram_media_id,object_story_spec{link_data{image_hash,picture,link},video_data{image_url,image_hash}}",
    });
    const { json: rawJson } = await graphFetch(`${GRAPH}/?${params}`);
    const json = rawJson as Record<string, unknown>;
    if (json.error && typeof json.error === "object") {
      const err = json.error as GraphErr;
      // object_story_spec'siz yeniden dene: gövde çok büyükse ("reduce the amount
      // of data") veya Advantage+ kreatiflerde Graph'ın bilinen hatası
      // (#100 sub 2446211, asset_feed_spec ↔ object_story_spec çakışması).
      if (
        /reduce the amount of data/i.test(err.message || "") ||
        err.error_subcode === 2446211 ||
        err.code === 100
      ) {
        const light = new URLSearchParams({
          access_token: token,
          ids: batch.join(","),
          thumbnail_width: "720",
          thumbnail_height: "720",
          fields:
            "id,thumbnail_url,image_url,image_hash,object_type,link_url,url_tags,effective_object_story_id,object_story_id,instagram_permalink_url,effective_instagram_media_id",
        });
        const res2 = await fetch(`${GRAPH}/?${light}`);
        const json2 = (await res2.json()) as Record<string, unknown>;
        if (json2.error && typeof json2.error === "object") {
          throw new Error(
            `Kreatif batch: ${graphErrorText(json2.error as GraphErr, `Meta creatives batch failed for ${account}`)}`,
          );
        }
        for (const id of batch) {
          const c = json2[id] as GraphCreative | undefined;
          if (c) creativeById.set(id, c);
        }
        continue;
      }
      throw new Error(
        `Kreatif batch: ${graphErrorText(err, `Meta creatives batch failed for ${account}`)}`,
      );
    }
    for (const id of batch) {
      const c = json[id] as GraphCreative | undefined;
      if (c) creativeById.set(id, c);
    }
  }

  // Resolve image_hash → full-size CDN URL (not the tiny thumbnail_url)
  const hashes = new Set<string>();
  for (const c of creativeById.values()) {
    if (c.image_hash) hashes.add(c.image_hash);
    const linkHash = c.object_story_spec?.link_data?.image_hash;
    if (linkHash) hashes.add(linkHash);
    const videoHash = c.object_story_spec?.video_data?.image_hash;
    if (videoHash) hashes.add(videoHash);
  }
  const fullUrlByHash = await fetchMetaAdImageUrls({
    metaAccountId: opts.metaAccountId,
    token,
    hashes: [...hashes],
  });

  return listed.map(({ ad, creativeId }) => {
    const creative = creativeId ? creativeById.get(creativeId) : undefined;
    const hash =
      creative?.image_hash ||
      creative?.object_story_spec?.link_data?.image_hash ||
      creative?.object_story_spec?.video_data?.image_hash ||
      "";
    const fullFromHash = hash ? fullUrlByHash.get(hash) : null;
    const picture = creative?.object_story_spec?.link_data?.picture || null;
    const videoStill =
      creative?.object_story_spec?.video_data?.image_url || null;
    // Prefer full-res; thumbnail_url last (blurry when card-sized)
    const imageUrl =
      fullFromHash ||
      creative?.image_url ||
      picture ||
      videoStill ||
      null;
    const thumbnailUrl = creative?.thumbnail_url || null;
    const storyId =
      creative?.effective_object_story_id || creative?.object_story_id || "";
    return {
      adId: ad.id!,
      adName: ad.name || "(unnamed)",
      adsetId: ad.adset_id || ad.adset?.id || "",
      adsetName: ad.adset?.name || "",
      campaignId: ad.campaign_id || ad.campaign?.id || "",
      campaignName: ad.campaign?.name || "",
      status: ad.status || "",
      effectiveStatus: ad.effective_status || ad.status || "",
      creativeId,
      imageHash: hash,
      effectiveObjectStoryId: storyId,
      thumbnailUrl,
      imageUrl,
      permalinkUrl: extractPermalink(ad, creative),
      linkUrl: extractLinkUrl(creative),
      urlTags: creative?.url_tags || null,
      objectType: creative?.object_type || null,
      updatedTime: ad.updated_time || null,
    };
  });
}

/** Full-resolution image URLs for creative image_hash values. */
async function fetchMetaAdImageUrls(opts: {
  metaAccountId: string;
  token: string;
  hashes: string[];
}): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!opts.hashes.length) return out;
  const account = actId(opts.metaAccountId);
  const HASH_BATCH = 40;
  for (let i = 0; i < opts.hashes.length; i += HASH_BATCH) {
    const batch = opts.hashes.slice(i, i + HASH_BATCH);
    const params = new URLSearchParams({
      access_token: opts.token,
      hashes: JSON.stringify(batch),
      fields: "hash,url,permalink_url,width,height",
    });
    const { res, json: rawJson } = await graphFetch(`${GRAPH}/${account}/adimages?${params}`);
    const json = rawJson as {
      data?: Array<{
        hash?: string;
        url?: string;
        permalink_url?: string;
      }>;
      error?: { message?: string };
    };
    if (!res.ok || json.error) {
      console.warn(
        "Meta adimages:",
        json.error?.message || res.status,
      );
      continue;
    }
    for (const row of json.data ?? []) {
      const url = row.url || row.permalink_url;
      if (row.hash && url) out.set(row.hash, url);
    }
  }
  return out;
}

/**
 * Paid ad-level insights for the lookback window (chunked).
 */
export async function fetchMetaAdInsights(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
}): Promise<MetaAdInsightRow[]> {
  const rows: MetaAdInsightRow[] = [];
  for (const range of iterateYmdRanges(
    opts.from,
    opts.to,
    META_AD_INSIGHTS_CHUNK_DAYS,
  )) {
    const chunk = await fetchMetaAdInsightsChunk({
      metaAccountId: opts.metaAccountId,
      from: range.from,
      to: range.to,
      tenantType: opts.tenantType,
    });
    rows.push(...chunk);
  }
  return rows;
}

async function fetchMetaAdInsightsChunk(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
}): Promise<MetaAdInsightRow[]> {
  const token = getMetaSystemUserToken();
  const account = actId(opts.metaAccountId);

  const fields = [
    "ad_id",
    "ad_name",
    "adset_id",
    "adset_name",
    "campaign_id",
    "campaign_name",
    ...META_INSIGHT_BASE_FIELDS,
  ].join(",");

  const params = new URLSearchParams({
    access_token: token,
    level: "ad",
    time_increment: "1",
    // Ads Manager ile aynı: reklam setinin kendi atıf ayarı (varsayılan 7g tık / 1g görüntüleme değil)
    use_unified_attribution_setting: "true",
    time_range: JSON.stringify({ since: opts.from, until: opts.to }),
    fields,
    limit: "500",
  });

  const rows: MetaAdInsightRow[] = [];
  let url: string | null = `${GRAPH}/${account}/insights?${params}`;

  while (url) {
    const { res, json: rawJson } = await graphFetch(url);
    const json = rawJson as {
      data?: Array<{
        date_start?: string;
        ad_id?: string;
        ad_name?: string;
        adset_id?: string;
        adset_name?: string;
        campaign_id?: string;
        campaign_name?: string;
        spend?: string;
        impressions?: string;
        reach?: string;
        clicks?: string;
        ctr?: string;
        cpc?: string;
        actions?: Array<{ action_type?: string; value?: string }>;
        action_values?: Array<{ action_type?: string; value?: string }>;
        video_play_actions?: Array<{ action_type?: string; value?: string }>;
        video_thruplay_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p25_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p50_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p75_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p100_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
      }>;
      paging?: { next?: string };
      error?: { message?: string };
    };

    if (!res.ok || json.error) {
      throw new Error(
        json.error?.message ||
          `Meta ad insights ${res.status} for ${account} (${opts.from}…${opts.to})`,
      );
    }

    for (const row of json.data ?? []) {
      if (!row.ad_id) continue;
      const spend = Number(row.spend ?? 0);
      const actions = mergeVideoActions(mapActions(row.actions), row);
      const actionValues = mapActions(row.action_values);
      const kpis = deriveMetaKpis(opts.tenantType, actions, actionValues, spend);

      rows.push({
        date: row.date_start || opts.from,
        adId: row.ad_id,
        adName: row.ad_name || "(unnamed)",
        campaignId: row.campaign_id || "",
        campaignName: row.campaign_name || "",
        adsetId: row.adset_id || "",
        adsetName: row.adset_name || "",
        spend,
        impressions: Number(row.impressions ?? 0),
        reach: Number(row.reach ?? 0),
        clicks: Number(row.clicks ?? 0),
        ctr: row.ctr != null ? Number(row.ctr) : null,
        cpc: row.cpc != null ? Number(row.cpc) : null,
        actions,
        actionValues,
        conversions: kpis.conversions,
        convValue: kpis.convValue,
        cpa: kpis.cpa,
        roas: kpis.roas,
      });
    }

    url = json.paging?.next ?? null;
  }

  return rows;
}

export type MetaAdsetInsightRow = {
  date: string;
  adsetId: string;
  adsetName: string;
  campaignId: string;
  campaignName: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  ctr: number | null;
  cpc: number | null;
  actions: Record<string, number>;
  actionValues: Record<string, number>;
  conversions: number;
  convValue: number;
  cpa: number | null;
  roas: number | null;
};

export async function fetchMetaAdsetInsights(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
}): Promise<MetaAdsetInsightRow[]> {
  const rows: MetaAdsetInsightRow[] = [];
  for (const range of iterateYmdRanges(
    opts.from,
    opts.to,
    META_AD_INSIGHTS_CHUNK_DAYS,
  )) {
    rows.push(
      ...(await fetchMetaAdsetInsightsChunk({
        metaAccountId: opts.metaAccountId,
        from: range.from,
        to: range.to,
        tenantType: opts.tenantType,
      })),
    );
  }
  return rows;
}

async function fetchMetaAdsetInsightsChunk(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
}): Promise<MetaAdsetInsightRow[]> {
  const token = getMetaSystemUserToken();
  const account = actId(opts.metaAccountId);
  const fields = [
    "adset_id",
    "adset_name",
    "campaign_id",
    "campaign_name",
    ...META_INSIGHT_BASE_FIELDS,
  ].join(",");

  const params = new URLSearchParams({
    access_token: token,
    level: "adset",
    time_increment: "1",
    // Ads Manager ile aynı: reklam setinin kendi atıf ayarı (varsayılan 7g tık / 1g görüntüleme değil)
    use_unified_attribution_setting: "true",
    time_range: JSON.stringify({ since: opts.from, until: opts.to }),
    fields,
    limit: "500",
  });

  const rows: MetaAdsetInsightRow[] = [];
  let url: string | null = `${GRAPH}/${account}/insights?${params}`;

  while (url) {
    const { res, json: rawJson } = await graphFetch(url);
    const json = rawJson as {
      data?: Array<{
        date_start?: string;
        adset_id?: string;
        adset_name?: string;
        campaign_id?: string;
        campaign_name?: string;
        spend?: string;
        impressions?: string;
        reach?: string;
        clicks?: string;
        ctr?: string;
        cpc?: string;
        actions?: Array<{ action_type?: string; value?: string }>;
        action_values?: Array<{ action_type?: string; value?: string }>;
        video_play_actions?: Array<{ action_type?: string; value?: string }>;
        video_thruplay_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p25_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p50_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p75_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
        video_p100_watched_actions?: Array<{
          action_type?: string;
          value?: string;
        }>;
      }>;
      paging?: { next?: string };
      error?: { message?: string };
    };

    if (!res.ok || json.error) {
      throw new Error(
        json.error?.message ||
          `Meta adset insights ${res.status} for ${account} (${opts.from}…${opts.to})`,
      );
    }

    for (const row of json.data ?? []) {
      if (!row.adset_id) continue;
      const spend = Number(row.spend ?? 0);
      const actions = mergeVideoActions(mapActions(row.actions), row);
      const actionValues = mapActions(row.action_values);
      const kpis = deriveMetaKpis(opts.tenantType, actions, actionValues, spend);
      rows.push({
        date: row.date_start || opts.from,
        adsetId: row.adset_id,
        adsetName: row.adset_name || "(unnamed)",
        campaignId: row.campaign_id || "",
        campaignName: row.campaign_name || "",
        spend,
        impressions: Number(row.impressions ?? 0),
        reach: Number(row.reach ?? 0),
        clicks: Number(row.clicks ?? 0),
        ctr: row.ctr != null ? Number(row.ctr) : null,
        cpc: row.cpc != null ? Number(row.cpc) : null,
        actions,
        actionValues,
        conversions: kpis.conversions,
        convValue: kpis.convValue,
        cpa: kpis.cpa,
        roas: kpis.roas,
      });
    }
    url = json.paging?.next ?? null;
  }
  return rows;
}

export type MetaBreakdownRow = {
  date: string;
  breakdown:
    | "placement"
    | "device"
    | "age"
    | "gender"
    | "region"
    | "country"
    | "hour";
  key: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  conversions: number;
  convValue: number;
};

type BreakdownKind = MetaBreakdownRow["breakdown"];

/** Reklam seti düzeyinde kırılım satırı (kontrol ekranındaki reklam seti filtresi). */
export type MetaAdsetBreakdownRow = MetaBreakdownRow & {
  adsetId: string;
  linkClicks: number;
  lpv: number;
};

/**
 * Reklam seti düzeyinde çekilen kırılımlar. Bölge ve saat bilinçli olarak yok:
 * set × bölge / saat satır sayısı çok büyür ve Meta bu ikisinde site dışı dönüşüm vermez.
 */
export const ADSET_BREAKDOWN_KINDS = ["age", "gender", "placement", "device"] as const;
export type AdsetBreakdownKind = (typeof ADSET_BREAKDOWN_KINDS)[number];

const BREAKDOWN_PARAM: Record<BreakdownKind, string> = {
  placement: "publisher_platform",
  device: "impression_device",
  age: "age",
  gender: "gender",
  region: "region",
  country: "country",
  hour: "hourly_stats_aggregated_by_advertiser_time_zone",
};

/** "13:00:00 - 13:59:59" → "13" (saat anahtarı, hesap saat dilimi). */
function hourKey(raw: string | undefined): string {
  const m = /^(\d{2})/.exec(raw ?? "");
  return m ? m[1] : "unknown";
}

export async function fetchMetaBreakdownInsights(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
}): Promise<MetaBreakdownRow[]> {
  const kinds: BreakdownKind[] = [
    "placement",
    "device",
    "age",
    "gender",
    "region",
    "country",
    "hour",
  ];
  const out: MetaBreakdownRow[] = [];
  for (const kind of kinds) {
    for (const range of iterateYmdRanges(
      opts.from,
      opts.to,
      META_AD_INSIGHTS_CHUNK_DAYS,
    )) {
      try {
        out.push(
          ...(await fetchMetaBreakdownChunk({
            metaAccountId: opts.metaAccountId,
            from: range.from,
            to: range.to,
            tenantType: opts.tenantType,
            kind,
          })),
        );
      } catch (err) {
        // Bir kırılım patlarsa diğerlerini yine çek (hesapta breakdown yoksa vs.)
        console.warn(
          `Meta breakdown ${kind} ${range.from}…${range.to}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }
  return out;
}

/**
 * Yaş / cinsiyet / yerleşim / cihaz kırılımını reklam seti düzeyinde çeker.
 * `okKinds`: tüm aralıkları hatasız dönen kırılımlar — yazan taraf yalnızca bunların
 * penceresini yeniler (yarım çekim mevcut veriyi silmesin).
 */
export async function fetchMetaAdsetBreakdownInsights(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
}): Promise<{ rows: MetaAdsetBreakdownRow[]; okKinds: AdsetBreakdownKind[] }> {
  const rows: MetaAdsetBreakdownRow[] = [];
  const okKinds: AdsetBreakdownKind[] = [];
  for (const kind of ADSET_BREAKDOWN_KINDS) {
    const part: MetaAdsetBreakdownRow[] = [];
    let failed = false;
    for (const range of iterateYmdRanges(opts.from, opts.to, META_AD_INSIGHTS_CHUNK_DAYS)) {
      try {
        part.push(
          ...(await fetchMetaBreakdownChunk({
            metaAccountId: opts.metaAccountId,
            from: range.from,
            to: range.to,
            tenantType: opts.tenantType,
            kind,
            level: "adset",
          })),
        );
      } catch (err) {
        failed = true;
        console.warn(
          `Meta adset breakdown ${kind} ${range.from}…${range.to}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
    if (!failed) {
      okKinds.push(kind);
      rows.push(...part);
    }
  }
  return { rows, okKinds };
}

async function fetchMetaBreakdownChunk(opts: {
  metaAccountId: string;
  from: string;
  to: string;
  tenantType: TenantType;
  kind: BreakdownKind;
  /** Varsayılan hesap geneli; "adset" → satırlar reklam seti kimliğiyle gelir. */
  level?: "account" | "adset";
}): Promise<MetaAdsetBreakdownRow[]> {
  const token = getMetaSystemUserToken();
  const account = actId(opts.metaAccountId);
  const level = opts.level ?? "account";
  const fields = [
    ...(level === "adset" ? ["adset_id"] : []),
    "spend",
    "impressions",
    "reach",
    "clicks",
    "actions",
    "action_values",
  ].join(",");

  const params = new URLSearchParams({
    access_token: token,
    level,
    time_increment: "1",
    // Ads Manager ile aynı: reklam setinin kendi atıf ayarı (varsayılan 7g tık / 1g görüntüleme değil)
    use_unified_attribution_setting: "true",
    time_range: JSON.stringify({ since: opts.from, until: opts.to }),
    breakdowns: JSON.stringify([BREAKDOWN_PARAM[opts.kind]]),
    fields,
    limit: "500",
  });

  const rows: MetaAdsetBreakdownRow[] = [];
  let url: string | null = `${GRAPH}/${account}/insights?${params}`;

  while (url) {
    const { res, json: rawJson } = await graphFetch(url);
    const json = rawJson as {
      data?: Array<{
        date_start?: string;
        adset_id?: string;
        publisher_platform?: string;
        impression_device?: string;
        age?: string;
        gender?: string;
        region?: string;
        country?: string;
        hourly_stats_aggregated_by_advertiser_time_zone?: string;
        spend?: string;
        impressions?: string;
        reach?: string;
        clicks?: string;
        actions?: Array<{ action_type?: string; value?: string }>;
        action_values?: Array<{ action_type?: string; value?: string }>;
      }>;
      paging?: { next?: string };
      error?: { message?: string };
    };

    if (!res.ok || json.error) {
      throw new Error(
        json.error?.message ||
          `Meta breakdown ${opts.kind} ${res.status} (${opts.from}…${opts.to})`,
      );
    }

    for (const row of json.data ?? []) {
      const key =
        opts.kind === "placement"
          ? row.publisher_platform || "unknown"
          : opts.kind === "device"
            ? row.impression_device || "unknown"
            : opts.kind === "gender"
              ? row.gender || "unknown"
              : opts.kind === "region"
                ? row.region || "unknown"
                : opts.kind === "country"
                  ? row.country || "unknown"
                  : opts.kind === "hour"
                    ? hourKey(row.hourly_stats_aggregated_by_advertiser_time_zone)
                    : row.age || "unknown";
      const spend = Number(row.spend ?? 0);
      const actions = mapActions(row.actions);
      const actionValues = mapActions(row.action_values);
      const kpis = deriveMetaKpis(opts.tenantType, actions, actionValues, spend);
      rows.push({
        date: row.date_start || opts.from,
        breakdown: opts.kind,
        key,
        adsetId: row.adset_id || "",
        spend,
        impressions: Number(row.impressions ?? 0),
        reach: Number(row.reach ?? 0),
        clicks: Number(row.clicks ?? 0),
        linkClicks: Number(actions.link_click ?? 0),
        lpv: Number(actions.landing_page_view ?? 0),
        conversions: kpis.conversions,
        convValue: kpis.convValue,
      });
    }
    url = json.paging?.next ?? null;
  }
  return rows;
}

export type MetaCreativeMedia = {
  imageHash: string;
  effectiveObjectStoryId: string;
  /** Tercih sırasıyla denenecek görsel bağlantıları. */
  urls: string[];
  permalinkUrl: string | null;
  objectType: string | null;
};

/** Tek kreatifin görseli — reklamı durmuş / arşivlenmiş olsa da kimlikle okunur. */
export async function fetchMetaCreativeMedia(opts: {
  metaAccountId: string;
  creativeId: string;
  /** Kayıtlı image_hash — kreatif yanıtında gelmeyebilir ama tam boy görseli verir. */
  imageHash?: string;
}): Promise<MetaCreativeMedia> {
  const token = getMetaSystemUserToken();
  const params = new URLSearchParams({
    access_token: token,
    thumbnail_width: "720",
    thumbnail_height: "720",
    fields:
      "id,thumbnail_url,image_url,image_hash,object_type,effective_object_story_id,object_story_id,instagram_permalink_url,effective_instagram_media_id",
  });
  const { res, json } = await graphFetch<GraphCreative & { error?: GraphErr }>(
    `${GRAPH}/${encodeURIComponent(opts.creativeId)}?${params}`,
  );
  if (!res.ok || json.error) {
    throw new Error(graphErrorText(json.error, `Meta creative ${res.status}`));
  }
  const imageHash = json.image_hash || "";
  const hashes = [...new Set([opts.imageHash, imageHash].filter((h): h is string => Boolean(h)))];
  const full = await fetchMetaAdImageUrls({ metaAccountId: opts.metaAccountId, token, hashes });
  return {
    imageHash,
    effectiveObjectStoryId: json.effective_object_story_id || json.object_story_id || "",
    urls: [...hashes.map((h) => full.get(h)), json.image_url, json.thumbnail_url].filter(
      (u): u is string => Boolean(u),
    ),
    permalinkUrl: extractPermalink({}, json),
    objectType: json.object_type || null,
  };
}

/** Listede gelmeyen (arşiv / silinmiş) reklamın durumu ve kreatif kimliği. */
export async function fetchMetaAdStub(
  adId: string,
): Promise<{ status: string; effectiveStatus: string; creativeId: string }> {
  const params = new URLSearchParams({
    access_token: getMetaSystemUserToken(),
    fields: "id,status,effective_status,creative{id}",
  });
  const { res, json } = await graphFetch<GraphAd & { error?: GraphErr }>(
    `${GRAPH}/${encodeURIComponent(adId)}?${params}`,
  );
  if (!res.ok || json.error) {
    throw new Error(graphErrorText(json.error, `Meta ad ${res.status}`));
  }
  return {
    status: json.status || "",
    effectiveStatus: json.effective_status || json.status || "",
    creativeId: json.creative?.id || "",
  };
}
