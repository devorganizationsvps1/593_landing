import { describe, expect, it } from "vitest";
import type { AdsAdContent, AdsAsset, AdsVideoRow } from "@/lib/integrations/google/ads-creatives";
import {
  assetGroupFindings,
  buildGoogleCreatives,
  outcomeFindings,
  searchAdFindings,
  videoFindings,
  type GoogleCreativesRaw,
} from "./google-creatives";
import type { GAdRow } from "./google-load";
import { evaluateAds, gMetrics, type GTotals } from "./google-rules";

const codes = (f: Array<{ code: string }>) => f.map((x) => x.code);
const T = (p: Partial<GTotals>): GTotals => ({ cost: 0, impr: 0, clicks: 0, conv: 0, convValue: 0, ...p });
const asset = (fieldType: string, label: string | null = null): AdsAsset => ({
  id: fieldType, fieldType, text: "x", imageUrl: null, videoId: null, label, impr: 0, clicks: 0,
});
const content = (p: Partial<AdsAdContent>): AdsAdContent => ({
  adId: "1", adStrength: "GOOD", approval: "APPROVED", finalUrl: null, paths: [], headlines: [], descriptions: [], images: [], ...p,
});
const texts = (n: number, pinned: string | null = null) => Array.from({ length: n }, (_, i) => ({ text: `t${i}`, pinned }));

describe("arama reklamı", () => {
  it("az başlık ve düşük öğeyi işaretler", () => {
    const f = codes(searchAdFindings(content({ headlines: texts(4), descriptions: texts(2) }), [asset("HEADLINE", "LOW")]));
    expect(f).toEqual(["g-rsa-headlines", "g-rsa-descriptions", "g-asset-low"]);
  });
  it("tam ve sabitlenmemiş reklamda sorun bulmaz", () => {
    expect(searchAdFindings(content({ headlines: texts(12), descriptions: texts(4) }), [])).toEqual([]);
  });
});

describe("PMax öğe grubu", () => {
  const g = { adStrength: "GOOD", primaryStatus: "ELIGIBLE" };
  it("öğeler okunamadıysa eksik demez; öğesiz grupta zorunlu öğe uyarısı vermez", () => {
    expect(assetGroupFindings(g, null)).toEqual([]);
    expect(codes(assetGroupFindings(g, []))).toEqual(["g-ag-feed-only"]);
  });
  it("eksik zorunlu öğe ve videoyu bildirir", () => {
    expect(codes(assetGroupFindings(g, [asset("HEADLINE")]))).toEqual(["g-ag-required", "g-ag-no-video", "g-ag-no-portrait"]);
  });
});

describe("sonuç kıyası", () => {
  const base = { goal: "sales" as const, kind: "lead" as const, refCpa: 100, noun: "Ürün", action: "" };
  it("trafik hedefini dönüşümle yargılamaz", () => {
    expect(outcomeFindings({ ...base, goal: "traffic", totals: T({ cost: 9999 }), peers: [] })).toEqual([]);
  });
  it("dönüşümsüz harcamayı ve akranına göre pahalıyı işaretler", () => {
    expect(codes(outcomeFindings({ ...base, totals: T({ cost: 200 }), peers: [] }))).toEqual(["g-cr-no-conv"]);
    const a = T({ cost: 300, conv: 1 });
    expect(codes(outcomeFindings({ ...base, totals: a, peers: [a, T({ cost: 100, conv: 3 })] }))).toEqual(["g-cr-ebm-high"]);
  });
});

describe("video", () => {
  const v = (impr: number, views: number, p25 = 80): Pick<AdsVideoRow, "impr" | "views" | "quartiles"> => ({ impr, views, quartiles: [p25, 50, 40, 30] });
  it("düşük izlenme oranını bulur, atlanamayan reklamı oranla yargılamaz", () => {
    expect(codes(videoFindings(v(5000, 200), [v(5000, 200), v(5000, 2500)]))).toEqual(["g-video-view-rate"]);
    expect(videoFindings(v(5000, 0), [v(5000, 0), v(5000, 2500)])).toEqual([]);
  });
});

describe("evaluateAds akran kıyası", () => {
  const row = (adId: string, channelType: string, totals: GTotals) => ({
    adId, adName: adId, campaign: "K", adGroup: "G", channelType, totals, goal: "sales" as const,
  });
  it("arama reklamını görüntülü reklamın CTR'ıyla kıyaslamaz", () => {
    const f = evaluateAds({
      rows: [
        row("s1", "SEARCH", T({ impr: 10_000, clicks: 100, cost: 10, conv: 1 })),
        row("s2", "SEARCH", T({ impr: 10_000, clicks: 900, cost: 10, conv: 1 })),
        row("d1", "DISPLAY", T({ impr: 500_000, clicks: 500, cost: 10, conv: 1 })),
      ],
      targetCpa: null,
      benchmark: T({ impr: 1000, clicks: 10 }),
    });
    expect(codes(f.get("s1") ?? [])).toContain("g-ad-ctr-weak");
    expect(f.get("d1")).toBeUndefined();
  });
});

describe("buildGoogleCreatives", () => {
  it("video verisi gelen reklamı ikinci kez reklam olarak göstermez", () => {
    const t = T({ cost: 10, impr: 100 });
    const ad = (id: string, channelType: string): GAdRow => ({
      id, name: id, parent: "K › G", goal: "sales", totals: t, metrics: gMetrics(t), prevMetrics: null, findings: [], channelType, adType: null,
    });
    const raw: GoogleCreativesRaw = {
      contents: [], adAssets: new Map(), assetGroups: [], groupAssets: null, networks: [], products: [],
      videos: [{ id: "v~a1", videoId: "v", title: "V", durationSec: 15, adId: "a1", campaignId: "c", campaign: "K", channelType: "VIDEO", views: 1, quartiles: null, spend: 10, impr: 100, clicks: 1, conv: 0, convValue: 0 }],
    };
    const out = buildGoogleCreatives(raw, { ads: [ad("a1", "VIDEO"), ad("a2", "VIDEO"), ad("a3", "SEARCH")], goalOf: () => "sales", kind: "lead", refCpa: null });
    expect(out.ads.map((a) => a.id)).toEqual(["a2", "a3"]);
    expect(out.videos).toHaveLength(1);
    expect(out.ads[1]).toMatchObject({ campaign: "K", adGroup: "G", format: "search" });
  });
});
