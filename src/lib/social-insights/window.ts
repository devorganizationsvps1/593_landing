/** Analize giren gönderiler: son 90 gün; az paylaşanda en az 30, çok paylaşanda en çok 100. */
export const POST_WINDOW_DAYS = 90;
export const POST_MIN = 30;
export const POST_LIMIT = 100;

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
