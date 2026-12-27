import { describe, expect, it, vi } from "vitest";
import { breakdown, fetchInstagramInsights, lastDayEnd, metricDays, percents, type IgRead } from "./instagram-insights";

const NOW = new Date("2026-12-27T09:00:00Z");
const post = (externalId: string, daysAgo: number, format = "image") => ({ externalId, format, publishedAt: new Date(NOW.getTime() - daysAgo * 86_400_000) });
const bd = (rows: Array<[string, number]>) => ({ data: [{ total_value: { breakdowns: [{ results: rows.map(([k, value]) => ({ dimension_values: [k], value })) }] } }] });

describe("instagram insights", () => {
  it("assigns a value to the day it covers, in summer and winter time", () => {
    const at = (end_time: string) => metricDays({ data: [{ values: [{ value: 5, end_time }] }] })[0]![0];
    expect(at("2026-08-01T07:00:00+0000")).toBe("2026-07-31");
    expect(at("2026-12-10T08:00:00+0000")).toBe("2026-12-09");
  });
  it("ends windows at the last finished Pacific day", () => {
    const iso = (v: string) => new Date(lastDayEnd(new Date(v)) * 1000).toISOString();
    expect(iso("2026-12-27T09:00:05Z")).toBe("2026-12-27T08:00:00.000Z");
    expect(iso("2026-07-02T06:30:00Z")).toBe("2026-07-01T07:00:00.000Z");
  });
  it("merges breakdown rows and turns them into shares", () => {
    const rows = breakdown(bd([["POST", 10], ["FEED", 20], ["REELS", 70]]), (k) => (k === "REELS" ? "Reels" : "Gönderi"));
    expect(percents(rows)).toEqual([{ name: "Reels", value: 70 }, { name: "Gönderi", value: 30 }]);
    expect(breakdown({ data: [] }, String)).toEqual([]);
  });
  it("sends nothing else when the permission is missing", async () => {
    const read = vi.fn<IgRead>().mockRejectedValue(new Error("(#10) izin yok"));
    const r = await fetchInstagramInsights(read, "1", [post("a", 1)], new Set(), NOW);
    expect(read).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ days: [], details: {}, warning: expect.stringContaining("izin yok") });
  });
  it("asks for at most 30 days, skips old known posts and falls back to basic metrics", async () => {
    const read = vi.fn<IgRead>(async (path, p) => {
      if (!path.startsWith("1/")) {
        if (path.startsWith("reel") && String(p.metric).includes("ig_reels")) return { data: [{ name: "reach", values: [{ value: 9 }] }, { name: "ig_reels_avg_watch_time", values: [{ value: 7400 }] }] };
        if (String(p.metric).includes("follows")) throw new Error("desteklenmiyor");
        return { data: [{ name: "reach", values: [{ value: 4 }] }] };
      }
      expect(p.since === undefined || Number(p.until) - Number(p.since) <= 30 * 86_400).toBe(true);
      if (p.metric === "views") return { data: [{ name: "views", total_value: { value: (Number(p.until) - Number(p.since)) / 86_400 } }] };
      return p.breakdown === "city" ? bd([["Izmir, Izmir", 3], ["Bursa, Bursa", 1]]) : {};
    });
    const r = await fetchInstagramInsights(read, "1", [post("reel1", 2, "reel"), post("old", 60), post("oldNew", 61)], new Set(["reel1", "old"]), NOW);
    expect([...r.posts.keys()].sort()).toEqual(["oldNew", "reel1"]);
    expect(r.posts.get("reel1")).toMatchObject({ reach: 9, avgWatchSec: 7.4, follows: null });
    expect(r.posts.get("oldNew")).toMatchObject({ reach: 4, views: null });
    expect(r.details.cities).toEqual([{ name: "Izmir", value: 75 }, { name: "Bursa", value: 25 }]);
    expect(r.details.periods).toHaveLength(6);
    expect(Object.entries(r.details.short!).map(([d, l]) => [d, l.map((x) => x.views)])).toEqual([["7", [7, 7]], ["14", [14, 14]]]);
    expect(r.warning).toBeNull();
  });
});
