import { describe, expect, it } from "vitest";
import { scorePosts, type ScoredPost } from "./analyze";
import { buildMonthPdf } from "./report-pdf";
import { captionLengths, compareAds, coveredFrom, monthReport, postingRhythm, reportMonths, timeMap, videoLengths } from "./reports";
import { sampleBrands } from "./sample-data";

const NOW = Date.parse("2026-12-27T09:00:00Z");
const [ig, yt] = sampleBrands(NOW)[0]!.accounts;
const base = ig!.posts[0]!;
let n = 0;
const post = (date: string, lift: number | null = 1, extra: Partial<ScoredPost> = {}): ScoredPost => ({
  ...base, id: String(n++), ad: null, caption: "", durationSec: null, publishedAt: `${date}T09:00:00Z`, score: lift == null ? null : lift * 100, lift, winner: lift != null && lift >= 1.5, likes: 10, comments: 1, ...extra,
});
const account = { ...ig!, daily: Array.from({ length: 180 }, (_, i) => ({ date: new Date(NOW - (179 - i) * 86_400_000).toISOString().slice(0, 10), followers: 2, views: null, reach: null })) };

describe("month report", () => {
  it("compares a running month with the same days of the previous one", () => {
    const posts = [post("2026-12-05", 2), post("2026-12-20", 0.5), post("2026-11-10"), post("2026-11-29")];
    const r = monthReport(account, posts, "2026-12-01", NOW);
    expect(r).toMatchObject({ to: "2026-12-27", partial: true, current: { posts: 2, winners: 1, followerGain: 54, gainComplete: true }, previous: { posts: 1, followerGain: 54 } });
    expect(monthReport(account, posts, "2026-11-01", NOW)).toMatchObject({ to: "2026-11-30", partial: false, current: { posts: 2, followerGain: 60 }, previous: { posts: 0 } });
  });
  it("never lists a post as both best and worst", () => {
    const r = monthReport(account, [3, 2, 1, 0.5].map((l) => post("2026-12-05", l)), "2026-12-01", NOW);
    expect([r.best.map((p) => p.lift), r.worst.map((p) => p.lift)]).toEqual([[3, 2, 1], [0.5]]);
  });
  it("uses Istanbul days at the month border", () => {
    const posts = [post("x", 1, { publishedAt: "2026-11-30T21:30:00Z" })];
    expect(monthReport(account, posts, "2026-12-01", NOW).current.posts).toBe(1);
  });
  it("offers only months whose posts are complete", () => {
    const many = Array.from({ length: 100 }, (_, i) => post(new Date(NOW - i * 0.5 * 86_400_000).toISOString().slice(0, 10)));
    expect(coveredFrom(many, NOW)! > "2026-11-01").toBe(true);
    expect(reportMonths(many, NOW)).toEqual(["2026-12-01"]);
    expect(monthReport(account, many, "2026-12-01", NOW).previous).toBeNull();
    expect(reportMonths([post("2026-10-04"), post("2026-12-02")], NOW)).toEqual(["2026-12-01", "2026-10-01"]);
  });
});

describe("posting rhythm", () => {
  it("leaves the running week out of the average and warns about silence", () => {
    const r = postingRhythm(["2026-12-01", "2026-12-02", "2026-12-08", "2026-12-09"].map((d) => post(d)), NOW);
    expect(r.weeks.map((w) => w.count)).toEqual([2, 2, 0, 0]);
    expect(r).toMatchObject({ perWeek: 4 / 3, idleDays: 18, silent: true, busy: null });
    expect(postingRhythm([], NOW)).toMatchObject({ weeks: [], idleDays: null, silent: false });
  });
  it("does not call a rare but regular account silent", () => {
    expect(postingRhythm(["2026-10-01", "2026-10-22", "2026-11-12", "2026-12-03", "2026-12-17"].map((d) => post(d)), NOW).silent).toBe(false);
  });
  it("compares busy and quiet weeks", () => {
    const busy = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"].map((d) => post(d, 0.5));
    const quiet = ["2026-11-23", "2026-11-30", "2026-12-07"].map((d) => post(d, 2));
    expect(postingRhythm([...busy, ...quiet], NOW).busy).toEqual({ from: 2, busy: 0.5, quiet: 2 });
  });
});

it("shows a ratio in the time map only with two or more posts", () => {
  const map = timeMap([post("2026-12-07", 2), post("2026-12-14", 1), post("2026-12-08", 3), post("2026-12-08", null)]);
  expect(map[0]!.cells[2]).toEqual({ count: 2, lift: 1.5 });
  expect(map[1]!.cells[2]).toEqual({ count: 1, lift: null });
});

it("groups captions and durations in natural order", () => {
  const cap = (len: number, lift: number) => Array.from({ length: 3 }, () => post("2026-12-01", lift, { caption: "a".repeat(len) }));
  expect(captionLengths([...cap(600, 2), ...cap(0, 1), ...cap(50, 1)]).map((r) => r.name)).toEqual(["Açıklamasız", "Kısa (1-125 karakter)", "Uzun (500+)"]);
  const vid = (format: "video" | "short", durationSec: number) => Array.from({ length: 3 }, () => post("2026-12-01", 1, { format, durationSec }));
  expect(videoLengths([...vid("video", 60), ...vid("short", 60), ...vid("short", 10)]).map((r) => r.name)).toEqual(["15 sn'ye kadar", "31-60 sn", "Video, 5 dk'ya kadar"]);
});

it("compares ads only when both groups have three posts", () => {
  const ad = (lift: number | null, clicks: number, spend = 100) => post("2026-12-01", lift, { ad: { active: false, ads: 1, spend, impressions: 1000, clicks, conversions: 0, from: null, to: null, currency: "TRY" } });
  const r = compareAds([ad(2, 30), ad(2, 30), ad(2, 30), ad(1, 10), ad(1, 10), ad(1, 10), ad(null, 99), ad(3, 0, 0)]);
  expect(r).toMatchObject({ comparable: true, winners: { posts: 3, ctr: 3, cpa: null }, others: { posts: 3, ctr: 1, cpc: 10 } });
  expect(r.posts).toHaveLength(7);
  expect(compareAds([ad(2, 1)]).comparable).toBe(false);
});

it("builds a PDF even with emoji in names and titles", async () => {
  for (const a of [ig!, yt!]) {
    const pdf = await buildMonthPdf("Örnek 🌿 Marka", { ...a, posts: a.posts.map((p) => ({ ...p, title: `${p.title} 🔥 ğüşıöç İ` })) }, reportMonths(scorePosts(a.platform, a.posts, NOW), NOW)[1]!, NOW);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  }
});
