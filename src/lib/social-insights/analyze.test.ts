import { describe, expect, it } from "vitest";
import { comparePost, dailyWindow, engagementRate, findPatterns, periodPosts, instagramTotal, periodStats, postTraits, scorePosts, slotOf, topFindings, weekdayOf } from "./analyze";
import { sampleBrands } from "./sample-data";
import type { InsightPost, PostFormat } from "./types";

const NOW = Date.parse("2026-12-27T09:00:00Z");
let n = 0;
const post = (format: PostFormat, likes: number, daysAgo = 10): InsightPost => ({
  id: String(n++), format, title: "t", caption: "", likes, comments: 0, views: likes * 10, durationSec: null, thumbUrl: null, url: null, saves: null, shares: null, totalLikes: null, totalComments: null, reach: null, follows: null, profileVisits: null, avgWatchSec: null, skipRate: null, ad: null,
  publishedAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
});

describe("scorePosts", () => {
  it("compares a post with the median of its own format", () => {
    const s = scorePosts("instagram", [post("reel", 1000), post("reel", 1000), post("reel", 1000), post("image", 100), post("image", 100), post("image", 200)], NOW);
    expect(s[0]).toMatchObject({ lift: 1, winner: false });
    expect(s[5]).toMatchObject({ lift: 2, winner: true });
  });
  it("leaves fresh posts out of the ranking and the baseline", () => {
    const s = scorePosts("instagram", [post("reel", 9000, 1), post("reel", 100), post("reel", 100), post("reel", 100)], NOW);
    expect(s[0]).toMatchObject({ lift: null, winner: false });
    expect(s[1]!.lift).toBe(1);
  });
  it("does not divide by zero or crash without posts", () => {
    expect(scorePosts("instagram", [post("reel", 0), post("reel", 0), post("reel", 0)], NOW)[0]!.lift).toBeNull();
    expect(scorePosts("youtube", [], NOW)).toEqual([]);
    expect(topFindings(findPatterns([]))).toEqual([]);
  });
});

describe("patterns", () => {
  const s = scorePosts("instagram", [...[300, 300, 300].map((l) => post("reel", l, 10)), ...[100, 100, 100, 100].map((l) => post("reel", l, 11)), post("reel", 5000, 12)], NOW);
  const p = findPatterns(s);
  it("ignores groups with fewer than three posts", () => expect(p.weekday.map((r) => r.name)).toEqual(["Perşembe", "Çarşamba"]));
  it("lists every trait and leaves thin groups without a ratio", () => {
    expect(postTraits(s[0]!, p).map((t) => t.kind)).toEqual(["format", "weekday", "slot"]);
    expect(postTraits(s[0]!, p)[1]).toMatchObject({ name: "Perşembe", ratio: 1.5 });
    expect(postTraits(s[7]!, p)[1]).toEqual({ kind: "weekday", name: "Salı", ratio: null });
  });
});

it("ranks a post among posts of the same format", () => {
  const s = scorePosts("instagram", [post("reel", 400), post("reel", 200), post("reel", 100), post("image", 9000), post("reel", 5000, 1)], NOW);
  expect(comparePost(s[0]!, s)).toMatchObject({ rank: 1, peers: 3, likes: 2, comments: null });
  expect(comparePost(s[3]!, s)).toBeNull();
  expect(comparePost(s[4]!, s)).toBeNull();
});

it("skips hidden likes and missing daily records instead of counting zero", () => {
  const s = scorePosts("instagram", [{ ...post("reel", 0), likes: null }, ...[100, 100, 300].map((l) => post("reel", l))], NOW);
  expect(s[0]).toMatchObject({ score: null, lift: null, winner: false });
  expect(s[3]!.lift).toBe(3);
  expect(engagementRate(s[0]!, 100)).toBeNull();
  const acc = { ...sampleBrands(NOW)[0]!.accounts[0]!, daily: Array.from({ length: 60 }, (_, i) => ({ date: "", followers: i < 55 ? null : 2, views: null, reach: null })) };
  expect(periodStats(acc, s, 30, NOW)).toMatchObject({ followerGain: 10, dailyComplete: false });
  expect(periodStats(acc, s, 30, NOW, 1).followerGain).toBeNull();
});

it("measures engagement against views on YouTube and followers on Instagram", () => {
  expect(engagementRate(post("video", 10), 999)).toBe(10);
  expect(engagementRate({ ...post("reel", 10), views: null }, 200)).toBe(5);
  expect(engagementRate({ ...post("reel", 10), views: null }, 0)).toBeNull();
});

it("uses Istanbul time", () => {
  expect(weekdayOf("2026-12-27T21:30:00Z")).toBe("Pazartesi");
  expect(slotOf("2026-12-27T21:30:00Z")).toBe("Gece (00-06)");
});

it("splits periods without overlap and sums daily gains", () => {
  const posts = [post("reel", 1, 5), post("reel", 1, 35)];
  expect(periodPosts(posts, 30, NOW)).toHaveLength(1);
  expect(periodPosts(posts, 30, NOW, 1)).toEqual([posts[1]]);
  const acc = { ...sampleBrands(NOW)[0]!.accounts[0]!, daily: Array.from({ length: 60 }, (_, i) => ({ date: "", followers: i < 30 ? 1 : 2, views: null, reach: null })) };
  expect(periodStats(acc, [], 30, NOW)).toMatchObject({ followerGain: 60, views: null, medianScore: null });
  expect(periodStats(acc, [], 30, NOW, 1).followerGain).toBe(30);
});

it("ends a period on the last day the platform reported, not on missing days", () => {
  const daily = Array.from({ length: 30 }, (_, i) => ({ date: String(i), followers: i < 28 ? 1 : null, views: i, reach: null }));
  expect(dailyWindow(daily, "followers", 7).map((d) => d.date)).toEqual(["21", "22", "23", "24", "25", "26", "27"]);
  expect(dailyWindow(daily, "followers", 7, 1).at(-1)!.date).toBe("20");
  expect(dailyWindow(daily, "views", 7).at(-1)!.date).toBe("29");
  expect(dailyWindow(daily, "reach", 7).at(-1)!.date).toBe("29");
  const acc = { ...sampleBrands(NOW)[0]!.accounts[0]!, daily };
  expect(periodStats(acc, [], 7, NOW)).toMatchObject({ followerGain: 7, dailyComplete: true });
});

it("adds up Instagram totals but never unique people across windows", () => {
  const p = (n: number) => ({ reach: n, views: n, engaged: n, interactions: n, linkTaps: null });
  const base = sampleBrands(NOW)[0]!.accounts[0]!;
  const acc = { ...base, instagram: { ...base.instagram!, periods: [1, 2, 4, 8].map(p), short: { 7: [p(5), p(3)] } } };
  expect([7, 14, 30, 60, 90].map((d) => instagramTotal(acc, "views", d))).toEqual([5, null, 1, 3, 7]);
  expect([7, 30, 60].map((d) => instagramTotal(acc, "reach", d))).toEqual([5, 1, null]);
  expect([instagramTotal(acc, "views", 60, 1), instagramTotal(acc, "views", 90, 1), instagramTotal(acc, "linkTaps", 30)]).toEqual([12, null, null]);
});

it("builds usable sample accounts", () => {
  for (const b of sampleBrands(NOW)) for (const a of b.accounts) expect(scorePosts(a.platform, a.posts, NOW).some((p) => p.winner)).toBe(true);
});
