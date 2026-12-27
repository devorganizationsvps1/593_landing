import { describe, expect, it } from "vitest";
import { isoDuration, mapInstagramMedia, mapYoutubeVideo, parseAudience, parseTraffic, titleFrom } from "./platforms";
import { postShortcode, summarizeAds, toDaily } from "./records";
import { enoughPosts, selectPosts } from "./window";

const NOW = new Date("2026-12-27T09:00:00Z");
const ago = (d: number) => ({ publishedAt: new Date(NOW.getTime() - d * 86_400_000) });

describe("post window", () => {
  it("keeps 90 days, at least 30 posts and at most 100", () => {
    const rare = Array.from({ length: 50 }, (_, i) => ago(i * 10));
    expect(selectPosts(rare, NOW)).toHaveLength(30);
    const normal = Array.from({ length: 80 }, (_, i) => ago(i * 1.5));
    expect(selectPosts(normal, NOW)).toHaveLength(61);
    const busy = Array.from({ length: 150 }, (_, i) => ago(i / 5));
    expect(selectPosts(busy, NOW)).toHaveLength(100);
  });
  it("stops paging only when the window is filled", () => {
    expect(enoughPosts(Array.from({ length: 50 }, (_, i) => ago(i)), NOW)).toBe(false);
    expect(enoughPosts(Array.from({ length: 50 }, (_, i) => ago(i * 2)), NOW)).toBe(true);
    expect(enoughPosts(Array.from({ length: 20 }, (_, i) => ago(i * 10)), NOW)).toBe(false);
  });
});

describe("platform mapping", () => {
  it("never stores a video address as an Instagram cover", () => {
    const base = { id: "1", timestamp: "2026-12-01T10:00:00+0000", caption: "\n Başlık \nDevam" };
    expect(mapInstagramMedia({ ...base, media_type: "VIDEO", media_product_type: "REELS", media_url: "https://x/v.mp4" })).toMatchObject({ format: "reel", thumbUrl: null, title: "Başlık", likes: null });
    expect(mapInstagramMedia({ ...base, media_type: "CAROUSEL_ALBUM", media_url: "https://x/a.mp4?x=1" })).toMatchObject({ format: "carousel", thumbUrl: null });
    expect(mapInstagramMedia({ ...base, media_type: "IMAGE", media_url: "https://x/a.jpg", like_count: 0 })).toMatchObject({ format: "image", thumbUrl: "https://x/a.jpg", likes: 0 });
    expect(mapInstagramMedia({ ...base, media_product_type: "STORY" })).toBeNull();
  });
  it("keeps only public, published YouTube videos and separates Shorts", () => {
    const v = { id: "a", snippet: { title: "T", publishedAt: "2026-12-01T10:00:00Z" }, contentDetails: { duration: "PT2M5S" }, status: { privacyStatus: "public" }, statistics: { viewCount: "12" } };
    expect(mapYoutubeVideo(v, null)).toMatchObject({ format: "video", views: 12, likes: null, durationSec: 125 });
    expect(mapYoutubeVideo(v, new Set(["a"]))).toMatchObject({ format: "short", permalink: "https://www.youtube.com/shorts/a" });
    expect(mapYoutubeVideo({ ...v, status: { privacyStatus: "unlisted" } }, null)).toBeNull();
    expect(isoDuration("P0D")).toBe(0);
    expect(isoDuration("x")).toBeNull();
  });
  it("turns reports into shares", () => {
    expect(parseAudience({ rows: [["age18-24", 40.5], ["age65-", 2]] })).toEqual([{ name: "18-24", value: 40.5 }, { name: "65+", value: 2 }]);
    expect(parseTraffic({ rows: [["YT_SEARCH", 30], ["X1", 5], ["X2", 5]] }).map((x) => [x.name, x.value])).toEqual([["YouTube araması", 75], ["Diğer", 25]]);
    expect(parseTraffic({})).toEqual([]);
  });
  it("shortens long titles without splitting an emoji", () => expect([...titleFrom("😀".repeat(200))]).toHaveLength(90));
});

describe("ads on posts", () => {
  it("reads the post code from every link form", () => {
    for (const u of ["https://www.instagram.com/p/Ab-1_/", "https://instagram.com/reel/Ab-1_", "https://www.instagram.com/marka.x/p/Ab-1_/?a=1"]) expect(postShortcode(u)).toBe("Ab-1_");
    for (const u of [null, "https://www.facebook.com/1_2", "https://evil.com/instagram.com/p/x"]) expect(postShortcode(u)).toBeNull();
  });
  it("sums ads of one post and skips spend of an earlier creative", () => {
    const row = (adId: string, date: string, spend: number) => ({ adId, date, spend, impressions: 10, clicks: 1, conversions: 0 });
    const r = summarizeAds({
      currency: "EUR",
      ads: [{ adId: "1", code: "A", active: false }, { adId: "2", code: "A", active: true }],
      rows: [row("1", "2026-12-01", 5), row("2", "2026-12-01", 100), row("2", "2026-12-10", 7), row("2", "2026-12-12", 0)],
      versions: [{ adId: "1", from: "2026-12-05", current: true }, { adId: "2", from: "2026-11-01", current: false }, { adId: "2", from: "2026-12-05", current: true }],
    });
    // Reklam 1 hiç değişmedi: kaydın başladığı günden önceki harcaması da sayılır.
    expect(r.get("A")).toMatchObject({ ads: 2, active: true, spend: 12, impressions: 30, from: "2026-12-01", to: "2026-12-10", currency: "EUR" });
  });
});

describe("toDaily", () => {
  const row = (date: string, followers: number | null, gained: number | null = null) => ({ date, followers, gained, views: null });
  it("derives Instagram growth from totals and leaves gaps empty", () => {
    const d = toDaily([row("2026-12-20", 90), row("2026-12-24", 100), row("2026-12-26", 104), row("2026-12-27", 103)], "2026-12-27", 5);
    expect(d.map((x) => [x.date.slice(8), x.followers])).toEqual([["23", null], ["24", 10], ["25", null], ["26", 4], ["27", -1]]);
  });
  it("does not count the first record as growth and prefers the platform's own numbers", () => {
    expect(toDaily([row("2026-12-27", 500)], "2026-12-27", 1)[0]!.followers).toBeNull();
    expect(toDaily([row("2026-12-26", null, 3), row("2026-12-27", 500, 2)], "2026-12-27", 2).map((x) => x.followers)).toEqual([3, 2]);
  });
});
