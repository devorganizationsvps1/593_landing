/** Analize giren gönderiler: son 90 gün; az paylaşanda en az 30, çok paylaşanda en çok 100. */
export const POST_WINDOW_DAYS = 90;
export const POST_MIN = 30;
export const POST_LIMIT = 100;

/** Ekrandaki dönem seçenekleri (gün). */
export const PERIODS = [7, 14, 30, 60, 90] as const;
/** Platformlar son günleri geç verir; dönem, verisi gelen son günde biter (en çok bu kadar geri). */
export const DATA_LAG_DAYS = 3;
/** Seçilebilen en uzun dönem, öncekiyle kıyas ve gecikme payı. */
export const HISTORY_DAYS = POST_WINDOW_DAYS * 2 + DATA_LAG_DAYS;

type Dated = { publishedAt: Date };
const cutoff = (now: Date) => now.getTime() - POST_WINDOW_DAYS * 86_400_000;

/** Yeniden eskiye okunurken yeterince gönderi alındı mı. */
export function enoughPosts(posts: Dated[], now: Date): boolean {
  if (posts.length >= POST_LIMIT) return true;
  return posts.length >= POST_MIN && posts.some((p) => p.publishedAt.getTime() < cutoff(now));
}

export function selectPosts<T extends Dated>(posts: T[], now: Date): T[] {
  const sorted = [...posts].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  return sorted.filter((p, i) => i < POST_LIMIT && (i < POST_MIN || p.publishedAt.getTime() >= cutoff(now)));
}
