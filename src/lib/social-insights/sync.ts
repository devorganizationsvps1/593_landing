/** Bağlı Instagram / YouTube hesaplarını okuyup kaydeder. Platformlara hiçbir şey yazmaz. */
import type { Prisma, SocialAccount } from "@prisma/client";
import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import { fetchInstagram, fetchYoutube, type FetchedAccount, type FetchedPost } from "./platforms";
import { selectPosts } from "./window";

export type InsightSyncResult = { account: string; platform: string; ok: boolean; posts: number; error: string | null };

const FETCH = { instagram: fetchInstagram, youtube: fetchYoutube } as const;
type Supported = keyof typeof FETCH;

/** Bu sefer okunmayan istatistikler satıra hiç konmaz; kayıttaki değer kalır. */
function postRow({ insight, views, saves, shares, ...rest }: FetchedPost, platform: string) {
  if (platform !== "instagram") return { ...rest, views, saves, shares };
  const kept = { saves: saves ?? insight?.saves, shares: shares ?? insight?.shares };
  return {
    ...rest,
    ...(kept.saves == null ? {} : { saves: kept.saves }),
    ...(kept.shares == null ? {} : { shares: kept.shares }),
    ...(insight ? { reach: insight.reach, views: insight.views, follows: insight.follows, profileVisits: insight.profileVisits, avgWatchSec: insight.avgWatchSec, skipRate: insight.skipRate } : {}),
  };
}

async function save(account: SocialAccount, data: FetchedAccount, now: Date): Promise<number> {
  const posts = selectPosts(data.posts, now);
  const socialAccountId = account.id;
  const today = ymdToUtcDate(istanbulYmd(now));
  const profile = {
    externalId: account.externalId,
    bio: data.bio,
    followers: data.followers,
    following: data.following,
    postCount: data.postCount,
    ...(data.audience ? { audience: data.audience satisfies Prisma.InputJsonValue } : {}),
    ...(data.traffic ? { traffic: data.traffic satisfies Prisma.InputJsonValue } : {}),
    syncedAt: now,
    lastError: data.warning,
  };
  const days = new Map(data.days.map(({ date, ...d }) => [date, d]));
  await prisma.$transaction(
    async (tx) => {
      const old = await tx.socialInsightProfile.findUnique({ where: { socialAccountId }, select: { externalId: true, details: true } });
      const same = old?.externalId === account.externalId;
      const details = { ...((same ? old?.details : null) as object | null), ...data.instagram } satisfies Prisma.InputJsonObject;
      if (old && old.externalId !== account.externalId) {
        await tx.socialInsightPost.deleteMany({ where: { socialAccountId } });
        await tx.socialInsightDay.deleteMany({ where: { socialAccountId } });
        await tx.socialInsightProfile.delete({ where: { socialAccountId } });
      }
      await tx.socialInsightProfile.upsert({ where: { socialAccountId }, create: { socialAccountId, ...profile, details }, update: { ...profile, details } });
      if (data.pictureUrl) await tx.socialAccount.updateMany({ where: { id: socialAccountId, externalId: account.externalId }, data: { pictureUrl: data.pictureUrl } });
      for (const [ymd, d] of days) {
        const date = ymdToUtcDate(ymd);
        await tx.socialInsightDay.upsert({ where: { socialAccountId_date: { socialAccountId, date } }, create: { socialAccountId, date, ...d }, update: d });
      }
      if (data.followers != null) {
        const followers = data.followers;
        await tx.socialInsightDay.upsert({ where: { socialAccountId_date: { socialAccountId, date: today } }, create: { socialAccountId, date: today, followers }, update: { followers } });
      }
      for (const p of posts) {
        const { externalId } = p;
        const row = { ...postRow(p, account.platform), syncedAt: now };
        await tx.socialInsightPost.upsert({ where: { socialAccountId_externalId: { socialAccountId, externalId } }, create: { socialAccountId, ...row }, update: row });
      }
      // Hesaptan silinen ya da pencereden çıkan gönderiler. Platform boş liste döndürürse
      // (gönderisi olduğu hâlde) eldekine dokunulmaz.
      if (posts.length || data.postCount === 0) {
        await tx.socialInsightPost.deleteMany({ where: { socialAccountId, externalId: { notIn: posts.map((p) => p.externalId) } } });
      }
    },
    { timeout: 60_000 },
  );
  return posts.length;
}

async function syncAccount(account: SocialAccount, now: Date): Promise<InsightSyncResult> {
  const result = { account: account.username || account.name, platform: account.platform as string };
  try {
    // Bağlantı başka hesaba geçtiyse gönderi kimlikleri de farklıdır; karışmaz.
    const known = await prisma.socialInsightPost.findMany({ where: { socialAccountId: account.id, reach: { not: null } }, select: { externalId: true } });
    const data = await FETCH[account.platform as Supported](account, now, new Set(known.map((p) => p.externalId)));
    return { ...result, ok: true, posts: await save(account, data, now), error: data.warning };
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    console.error("[social-insights]", account.platform, account.id, error);
    // Eldeki son veri korunur; yalnız neden güncellenemediği yazılır.
    await prisma.socialInsightProfile
      .upsert({
        where: { socialAccountId: account.id },
        create: { socialAccountId: account.id, externalId: account.externalId, lastError: error },
        update: { lastError: error },
      })
      .catch((e) => console.error("[social-insights] hata kaydı", e));
    return { ...result, ok: false, posts: 0, error };
  }
}

const lastRequest = new Map<string, number>();
const REFRESH_GAP_MS = 5 * 60_000;

export const isInsightSyncRunning = (tenantId: string) => running.has(tenantId);

/** Elle güncelleme beş dakikada bir. Sıra alındıysa 0, alınamadıysa kalan saniye. */
export function claimInsightRefresh(tenantId: string, now = Date.now()): number {
  const wait = (lastRequest.get(tenantId) ?? -Infinity) + REFRESH_GAP_MS - now;
  if (wait > 0) return Math.ceil(wait / 1000);
  lastRequest.set(tenantId, now);
  return 0;
}

const running = new Map<string, Promise<InsightSyncResult[]>>();

/** `tenantId` yoksa görünür tüm markalar. Aynı kapsam için eşzamanlı ikinci çekim açılmaz. */
export function syncSocialInsights(opts: { tenantId?: string } = {}): Promise<InsightSyncResult[]> {
  const key = opts.tenantId ?? "*";
  const current = running.get(key);
  if (current) return current;
  const run = (async () => {
    const accounts = await prisma.socialAccount.findMany({
      where: { platform: { in: ["instagram", "youtube"] }, tenant: { visible: true, ...(opts.tenantId ? { id: opts.tenantId } : {}) } },
      orderBy: { createdAt: "asc" },
    });
    const out: InsightSyncResult[] = [];
    // Sırayla: platform sınırlarını zorlamadan.
    for (const a of accounts) out.push(await syncAccount(a, new Date()));
    return out;
  })().finally(() => running.delete(key));
  running.set(key, run);
  return run;
}
