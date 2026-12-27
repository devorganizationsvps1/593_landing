/** Hesap analizleri sayfalarının verisi: yalnız veritabanından okur. */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { addDaysYmd, istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import { resolveBrandCover } from "@/lib/panel/brand-logos";
import { insightsOpenToBrands } from "./access";
import { postShortcode, summarizeAds, toDaily } from "./records";
import { sampleBrands } from "./sample-data";
import type { IgDetails, InsightAccount, InsightAd, InsightBrand, InsightPlatform, PostFormat } from "./types";
import { HISTORY_DAYS, selectPosts } from "./window";

const PLATFORMS: InsightPlatform[] = ["instagram", "youtube"];
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Gönderi kısa kodu → o gönderiyi kullanan reklamların toplamı. */
async function loadPostAds(tenantId: string, currency: string, shortcodes: Set<string>): Promise<Map<string, InsightAd>> {
  if (shortcodes.size === 0) return new Map();
  // META_AD_QUERY: ALL — bitmiş reklam da "reklama çıktı" sayılır.
  const ads = (
    await prisma.metaAd.findMany({
      where: { tenantId, permalinkUrl: { contains: "instagram.com/" } },
      select: { adId: true, permalinkUrl: true, effectiveStatus: true },
    })
  ).flatMap((a) => {
    const code = postShortcode(a.permalinkUrl);
    return code && shortcodes.has(code) ? [{ adId: a.adId, code, active: a.effectiveStatus.toUpperCase() === "ACTIVE" }] : [];
  });
  const adIds = ads.map((a) => a.adId);
  if (!adIds.length) return new Map();
  const [rows, versions] = await Promise.all([
    prisma.metaAdInsight.findMany({
      where: { tenantId, adId: { in: adIds } },
      select: { adId: true, date: true, spend: true, impressions: true, clicks: true, conversions: true },
    }),
    prisma.metaAdCreativePeriod.findMany({ where: { tenantId, adId: { in: adIds } }, select: { adId: true, validFrom: true, validTo: true } }),
  ]);
  return summarizeAds({
    ads,
    currency,
    rows: rows.map((r) => ({ ...r, date: ymd(r.date), spend: Number(r.spend), conversions: Number(r.conversions ?? 0) })),
    versions: versions.map((v) => ({ adId: v.adId, from: ymd(v.validFrom), current: v.validTo == null })),
  });
}

/** Kayıtta eksik bölüm olabilir (hesapta 100 takipçi yoksa kitle gelmez). */
function toDetails(v: unknown): IgDetails | null {
  const d = (v ?? {}) as Partial<IgDetails>;
  if (!Object.keys(d).length) return null;
  return { periods: d.periods ?? [], short: d.short ?? {}, reachBy: d.reachBy ?? [], contentReach: d.contentReach ?? [], ages: d.ages ?? [], genders: d.genders ?? [], cities: d.cities ?? [] };
}

async function loadBrands(slug: string | undefined, now: Date): Promise<InsightBrand[]> {
  const today = istanbulYmd(now);
  const tenants = await prisma.tenant.findMany({
    where: { visible: true, socialAccounts: { some: { platform: { in: PLATFORMS } } }, ...(slug ? { slug } : {}) },
    orderBy: { name: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      currency: true,
      metaCurrency: true,
      metaAccountId: true,
      coverUrl: true,
      disabledIntegrations: true,
      socialAccounts: {
        where: { platform: { in: PLATFORMS } },
        orderBy: { platform: "asc" },
        select: {
          id: true,
          platform: true,
          externalId: true,
          name: true,
          username: true,
          pictureUrl: true,
          insightProfile: true,
          insightDays: { where: { date: { gte: ymdToUtcDate(addDaysYmd(today, -HISTORY_DAYS)) } }, orderBy: { date: "asc" } },
          insightPosts: { orderBy: { publishedAt: "desc" } },
        },
      },
    },
  });
  return Promise.all(
    tenants.map(async (t) => {
      const adsConnected = Boolean(t.metaAccountId) && !t.disabledIntegrations.includes("meta");
      const accounts = await Promise.all(
        t.socialAccounts.map(async (a): Promise<InsightAccount> => {
          const platform = a.platform as InsightPlatform;
          // Bağlantı başka hesaba geçtiyse eski hesabın verisi gösterilmez.
          const p = a.insightProfile?.externalId === a.externalId ? a.insightProfile : null;
          const posts = p ? selectPosts(a.insightPosts, now) : [];
          const codes = new Set(posts.map((x) => postShortcode(x.permalink)).filter((c): c is string => c != null));
          const ads = platform === "instagram" && adsConnected ? await loadPostAds(t.id, (t.metaCurrency || t.currency || "TRY").toUpperCase(), codes) : new Map<string, InsightAd>();
          return {
            id: a.id,
            platform,
            name: a.name,
            username: a.username ?? a.name,
            bio: p?.bio ?? "",
            pictureUrl: a.pictureUrl,
            brandImage: resolveBrandCover(t),
            url: platform === "youtube" ? `https://www.youtube.com/channel/${a.externalId}` : a.username ? `https://www.instagram.com/${a.username}/` : null,
            followers: p?.followers ?? null,
            following: p?.following ?? null,
            postCount: p?.postCount ?? null,
            syncedAt: p?.syncedAt?.toISOString() ?? null,
            error: a.insightProfile?.lastError ?? null,
            adsConnected: platform === "instagram" && adsConnected,
            daily: toDaily(p ? a.insightDays.map((d) => ({ date: ymd(d.date), followers: d.followers, gained: d.gained, views: d.views, reach: d.reach })) : [], today, HISTORY_DAYS),
            posts: posts.map((x) => ({
              id: x.id,
              format: x.format as PostFormat,
              title: x.title || "Açıklamasız gönderi",
              caption: x.caption,
              publishedAt: x.publishedAt.toISOString(),
              likes: x.likes,
              comments: x.comments,
              saves: x.saves,
              shares: x.shares,
              totalLikes: x.totalLikes,
              totalComments: x.totalComments,
              views: x.views,
              reach: x.reach,
              follows: x.follows,
              profileVisits: x.profileVisits,
              avgWatchSec: x.avgWatchSec,
              skipRate: x.skipRate,
              durationSec: x.durationSec,
              thumbUrl: x.thumbUrl,
              url: x.permalink,
              ad: ads.get(postShortcode(x.permalink) ?? "") ?? null,
            })),
            grossFollowers: platform === "instagram" && Boolean(p) && a.insightDays.some((d) => d.gained != null),
            instagram: platform === "instagram" ? toDetails(p?.details) : null,
            audience: (p?.audience ?? []) as InsightAccount["audience"],
            traffic: (p?.traffic ?? []) as InsightAccount["traffic"],
          };
        }),
      );
      return { slug: t.slug, name: t.name, accounts };
    }),
  );
}

export type LoadedInsights = { brands: InsightBrand[]; sample: boolean };

/**
 * Geliştirmede bağlı hesap (ya da tablo) yoksa örnek hesaplar gösterilir; canlıda asla.
 */
export async function loadInsights(slug?: string): Promise<LoadedInsights> {
  const now = new Date();
  const dev = process.env.NODE_ENV !== "production";
  let brands: InsightBrand[] = [];
  try {
    brands = await loadBrands(slug, now);
  } catch (err) {
    const missingTable = err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2021" || err.code === "P2022");
    if (!dev || !missingTable) throw err;
  }
  if (brands.length || !dev) return { brands, sample: false };
  const sample = sampleBrands(now.getTime());
  return { brands: slug ? sample.filter((b) => b.slug === slug) : sample, sample: true };
}

/** Marka paneli: teknik hata metni hiç gönderilmez. */
export async function loadBrandPanelInsights(slug: string): Promise<{ brand: InsightBrand | null; sample: boolean }> {
  const { brands, sample } = await loadInsights(slug);
  // Geliştirmede hesabı olmayan markada tasarım örnek hesapla görülebilsin.
  const brand = brands[0] ?? (sample ? sampleBrands(Date.now())[0]! : null);
  return { brand: brand && { ...brand, accounts: brand.accounts.map((a) => ({ ...a, error: null })) }, sample };
}

/** Bağlı Instagram / YouTube hesabı olmayan görünür markalar. */
export function loadUnconnectedBrands(): Promise<Array<{ slug: string; name: string }>> {
  return prisma.tenant.findMany({
    where: { visible: true, socialAccounts: { none: { platform: { in: PLATFORMS } } } },
    orderBy: { name: "asc" },
    select: { slug: true, name: true },
  });
}

/** Marka menüsünde "Hesap analizleri" çıksın mı. */
export async function tenantHasInsights(tenantId: string): Promise<boolean> {
  if (!insightsOpenToBrands()) return false;
  if (process.env.NODE_ENV !== "production") return true;
  return (await prisma.socialAccount.count({ where: { tenantId, platform: { in: PLATFORMS } } })) > 0;
}
