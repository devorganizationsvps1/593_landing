/**
 * Kreatif görsel arşivi — Meta bağlantıları birkaç günde öldüğü için küçültülmüş
 * kopya veritabanında tutulur: yayından kalktıktan sonra 30 gün, en iyi 10'a
 * girenler süresiz. Meta tarafında yalnızca okuma yapılır.
 */
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import {
  fetchMetaAdStub,
  fetchMetaCreativeMedia,
  type MetaAdCreativeRow,
} from "@/lib/integrations/meta/ads";
import { normalizeCreativeIdentity } from "@/lib/panel/meta-creative-period";
import {
  CREATIVE_IMAGE_KEEP_DAYS,
  creativeMediaKey,
  rankTopCreatives,
  topCreativeRange,
  type AdInfo,
  type AdVersion,
  type RankedCreative,
} from "@/lib/panel/top-creatives";

const DAY_MS = 86_400_000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const MAX_EDGE = 640;
const PARALLEL = 5;

export type TopCreative = RankedCreative & {
  imageUrl: string | null;
  permalinkUrl: string | null;
  isVideo: boolean;
};

export function creativeImageUrl(id: string): string {
  return `/api/panel/creative-images/${id}`;
}

/** Yalnızca Meta'nın görsel sunucuları (başka adrese istek atılmaz). */
export function isMetaMediaUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" && /(^|\.)(fbcdn\.net|facebook\.com|cdninstagram\.com)$/.test(u.hostname)
    );
  } catch {
    return false;
  }
}

async function downloadWebp(urls: string[]): Promise<Buffer | null> {
  for (const url of urls) {
    if (!isMetaMediaUrl(url)) continue;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) continue;
      if (Number(res.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) continue;
      const source = Buffer.from(await res.arrayBuffer());
      if (source.length > MAX_SOURCE_BYTES) continue;
      return await sharp(source)
        .rotate()
        .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer();
    } catch {
      // Bağlantı ölmüş ya da bozuk görsel: sıradaki adres denenir.
    }
  }
  return null;
}

async function storeImage(tenantId: string, mediaKey: string, urls: string[], now: Date) {
  const webp = await downloadWebp(urls);
  if (!webp) return false;
  const data = new Uint8Array(webp);
  await prisma.metaCreativeImage.upsert({
    where: { tenantId_mediaKey: { tenantId, mediaKey } },
    create: { tenantId, mediaKey, data, sizeBytes: data.length, lastSeenAt: now },
    update: { data, sizeBytes: data.length, lastSeenAt: now },
  });
  return true;
}

async function inParallel<T>(items: T[], run: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
    }),
  );
}

/**
 * Yayındaki kreatiflerin görselini saklar, süresi dolanları siler.
 * Yalnızca reklam listesi başarıyla çekildikten sonra çağrılır; yoksa Meta
 * kesintisinde canlı görseller de "görülmedi" sayılıp silinirdi.
 */
export async function archiveActiveCreatives(
  tenantId: string,
  ads: MetaAdCreativeRow[],
  now = new Date(),
): Promise<void> {
  const byKey = new Map<string, string[]>();
  for (const ad of ads) {
    const urls = [ad.imageUrl, ad.thumbnailUrl].filter((u): u is string => Boolean(u));
    const key = creativeMediaKey(normalizeCreativeIdentity(ad));
    if (key && urls.length > 0 && !byKey.has(key)) byKey.set(key, urls);
  }
  const stored = new Set(
    (
      await prisma.metaCreativeImage.findMany({
        where: { tenantId, mediaKey: { in: [...byKey.keys()] } },
        select: { mediaKey: true },
      })
    ).map((r) => r.mediaKey),
  );
  await prisma.metaCreativeImage.updateMany({
    where: { tenantId, mediaKey: { in: [...stored] } },
    data: { lastSeenAt: now },
  });
  await inParallel(
    [...byKey].filter(([key]) => !stored.has(key)),
    async ([key, urls]) => {
      await storeImage(tenantId, key, urls, now);
    },
  );
  await prisma.metaCreativeImage.deleteMany({
    where: {
      tenantId,
      pinnedAt: null,
      lastSeenAt: { lt: new Date(now.getTime() - CREATIVE_IMAGE_KEEP_DAYS * DAY_MS) },
    },
  });
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

async function rankForTenant(tenantId: string, todayYmd: string): Promise<RankedCreative[]> {
  const range = topCreativeRange(todayYmd);
  const rows = await prisma.metaAdInsight.findMany({
    where: { tenantId, date: { gte: ymdToUtcDate(range.from), lte: ymdToUtcDate(range.to) } },
    select: {
      date: true,
      adId: true,
      adName: true,
      campaignName: true,
      spend: true,
      impressions: true,
      conversions: true,
      convValue: true,
    },
  });
  const adIds = [...new Set(rows.map((r) => r.adId))];
  const [ads, periods] = await Promise.all([
    // META_AD_QUERY: ALL — kapanmış reklamın kreatifi de listelenir.
    prisma.metaAd.findMany({
      where: { tenantId, adId: { in: adIds } },
      select: {
        adId: true,
        creativeId: true,
        imageHash: true,
        effectiveObjectStoryId: true,
        effectiveStatus: true,
      },
    }),
    prisma.metaAdCreativePeriod.findMany({
      where: { tenantId, adId: { in: adIds } },
      orderBy: { validFrom: "desc" },
      select: {
        adId: true,
        creativeId: true,
        imageHash: true,
        effectiveObjectStoryId: true,
        validFrom: true,
        validTo: true,
      },
    }),
  ]);
  const adInfo = new Map<string, AdInfo>(
    ads.map((a) => [
      a.adId,
      { ...normalizeCreativeIdentity(a), active: a.effectiveStatus.toUpperCase() === "ACTIVE" },
    ]),
  );
  const versions = new Map<string, AdVersion[]>();
  for (const p of periods) {
    const list = versions.get(p.adId) ?? [];
    list.push({
      ...normalizeCreativeIdentity(p),
      validFrom: ymd(p.validFrom),
      validTo: p.validTo ? ymd(p.validTo) : null,
    });
    versions.set(p.adId, list);
  }
  return rankTopCreatives({
    rows: rows.map((r) => ({
      date: ymd(r.date),
      adId: r.adId,
      adName: r.adName,
      campaignName: r.campaignName,
      spend: Number(r.spend),
      impressions: r.impressions,
      conversions: Number(r.conversions ?? 0),
      convValue: Number(r.convValue ?? 0),
    })),
    ads: adInfo,
    versions,
  });
}

/** Reklamı hiç kaydedilmemiş (arşiv / silinmiş) kreatifin kimliğini Meta'dan bulur. */
async function recoverMissingAd(tenantId: string, c: RankedCreative): Promise<string> {
  const stub = await fetchMetaAdStub(c.adId);
  const row = await prisma.metaAdInsight.findFirst({
    where: { tenantId, adId: c.adId },
    orderBy: { date: "desc" },
    select: { adName: true, adsetId: true, adsetName: true, campaignId: true, campaignName: true },
  });
  await prisma.metaAd.upsert({
    where: { tenantId_adId: { tenantId, adId: c.adId } },
    create: { tenantId, adId: c.adId, ...row, ...stub },
    update: { creativeId: stub.creativeId },
  });
  return stub.creativeId;
}

/** Bulunan görsel kimliğini, boş kalan kayıtlara işler (dolu alan ezilmez). */
async function fillIdentity(
  tenantId: string,
  creativeId: string,
  media: Awaited<ReturnType<typeof fetchMetaCreativeMedia>>,
) {
  const { imageHash, effectiveObjectStoryId, permalinkUrl, objectType } = media;
  const base = { tenantId, creativeId };
  await prisma.$transaction([
    ...(imageHash
      ? [
          prisma.metaAd.updateMany({ where: { ...base, imageHash: "" }, data: { imageHash } }),
          prisma.metaAdCreativePeriod.updateMany({ where: { ...base, imageHash: "" }, data: { imageHash } }),
        ]
      : []),
    ...(effectiveObjectStoryId
      ? [
          prisma.metaAd.updateMany({
            where: { ...base, effectiveObjectStoryId: "" },
            data: { effectiveObjectStoryId },
          }),
          prisma.metaAdCreativePeriod.updateMany({
            where: { ...base, effectiveObjectStoryId: "" },
            data: { effectiveObjectStoryId },
          }),
        ]
      : []),
    ...(permalinkUrl
      ? [prisma.metaAd.updateMany({ where: { ...base, permalinkUrl: null }, data: { permalinkUrl } })]
      : []),
    ...(objectType
      ? [prisma.metaAd.updateMany({ where: { ...base, objectType: null }, data: { objectType } })]
      : []),
  ]);
}

/** Son 90 günün en iyi 10 kreatifinin görselini tamamlar ve kalıcı işaretler. */
export async function pinTopCreatives(
  tenant: { id: string; metaAccountId: string },
  now = new Date(),
): Promise<{ top: number; missing: number }> {
  const today = istanbulYmd(now);
  const storedKeys = async (keys: string[]) =>
    new Set(
      (
        await prisma.metaCreativeImage.findMany({
          where: { tenantId: tenant.id, mediaKey: { in: keys } },
          select: { mediaKey: true },
        })
      ).map((r) => r.mediaKey),
    );

  const first = await rankForTenant(tenant.id, today);
  const have = await storedKeys(first.map((c) => c.key));
  await inParallel(
    first.filter((c) => !have.has(c.key)),
    async (c) => {
      try {
        const creativeId = c.creativeId || (await recoverMissingAd(tenant.id, c));
        if (!creativeId) return;
        const media = await fetchMetaCreativeMedia({
          metaAccountId: tenant.metaAccountId,
          creativeId,
        });
        await fillIdentity(tenant.id, creativeId, media);
        const key = creativeMediaKey(
          normalizeCreativeIdentity({
            creativeId,
            imageHash: media.imageHash,
            effectiveObjectStoryId: media.effectiveObjectStoryId,
          }),
        );
        await storeImage(tenant.id, key, media.urls, now);
      } catch (err) {
        // Meta silinmiş kreatifi vermeyebilir: kart görselsiz kalır, senkron sürer.
        console.warn(
          `Kreatif görseli alınamadı (${c.adId}):`,
          err instanceof Error ? err.message : err,
        );
      }
    },
  );

  // Kimlikler dolunca aynı görselin parçaları birleşir; son sıralama işaretlenir.
  const top = await rankForTenant(tenant.id, today);
  const keys = top.map((c) => c.key);
  await prisma.metaCreativeImage.updateMany({
    where: { tenantId: tenant.id, mediaKey: { in: keys }, pinnedAt: null },
    data: { pinnedAt: now },
  });
  const final = await storedKeys(keys);
  return { top: top.length, missing: keys.filter((k) => !final.has(k)).length };
}

/** "En iyiler" sekmesi — üstteki tarih seçiminden bağımsız, son 90 gün. */
export async function loadTopCreatives(tenantSlug: string): Promise<TopCreative[]> {
  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    select: { id: true },
  });
  if (!tenant) return [];
  const top = await rankForTenant(tenant.id, istanbulYmd());
  const [images, ads] = await Promise.all([
    prisma.metaCreativeImage.findMany({
      where: { tenantId: tenant.id, mediaKey: { in: top.map((c) => c.key) } },
      select: { id: true, mediaKey: true },
    }),
    // META_AD_QUERY: ALL — kapanmış reklamın gönderi bağlantısı da gösterilir.
    prisma.metaAd.findMany({
      where: { tenantId: tenant.id, adId: { in: top.flatMap((c) => c.adIds) } },
      select: {
        adId: true,
        creativeId: true,
        permalinkUrl: true,
        objectType: true,
        imageUrl: true,
        thumbnailUrl: true,
      },
    }),
  ]);
  const imageByKey = new Map(images.map((i) => [i.mediaKey, i.id]));
  return top.map((c) => {
    const imageId = imageByKey.get(c.key);
    // Reklam sonradan başka kreatife geçtiyse onun bağlantısı / görseli kullanılmaz.
    const ad = ads.find((a) => c.adIds.includes(a.adId) && a.creativeId === c.creativeId);
    return {
      ...c,
      imageUrl: imageId
        ? creativeImageUrl(imageId)
        : c.active
          ? ad?.imageUrl || ad?.thumbnailUrl || null
          : null,
      permalinkUrl: ad?.permalinkUrl ?? null,
      isVideo: ad?.objectType?.toUpperCase() === "VIDEO",
    };
  });
}

/** Saklı görseli olan kreatifler: görsel anahtarı → adres (Kreatif analiz kartları). */
export async function storedCreativeImages(
  tenantId: string,
  keys: string[],
): Promise<Map<string, string>> {
  const rows = await prisma.metaCreativeImage.findMany({
    where: { tenantId, mediaKey: { in: [...new Set(keys.filter(Boolean))] } },
    select: { id: true, mediaKey: true },
  });
  return new Map(rows.map((r) => [r.mediaKey, creativeImageUrl(r.id)]));
}
