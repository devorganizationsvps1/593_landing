import { describe, expect, it } from "vitest";
import type { MockCampaignMetric } from "./mock-data";
import {
  buildCampaignRows,
  buildSetupSteps,
  conversionParts,
  dailyTrend,
  totalsOf,
  weeklyTrend,
  withTodaySpend,
} from "./brand-overview";

const metric = (campaign: string, campaignId: string, spend: number, conv = 0): MockCampaignMetric => ({
  campaign,
  campaignId,
  spend,
  conv,
  clicks: 10,
  impr: 1000,
  convValue: 0,
});
const period = (campaigns: ReturnType<typeof metric>[]) => ({
  from: "2026-12-01",
  to: "2026-12-24",
  account: metric("toplam", "", 0),
  campaigns,
});

describe("buildCampaignRows", () => {
  const bundle = {
    tenant: { type: "lead" as const },
    metaCurrent: period([
      { ...metric("Eski", "1", 500, 15), messages: 12, formLeads: 3 },
      metric("Boş", "2", 0),
      metric("Silinmiş", "3", 40),
    ]),
    current: period([metric("Arama", "1", 100, 3)]),
    metaAds: [],
  };
  const campaign = (provider: "meta" | "google", id: string, state: "active" | "stopped", delivering: boolean | null) => ({
    provider, id, name: `${provider}-${id}`, state, delivering,
  });

  it("durumu platformdan alır, harcama aktif yapmaz", () => {
    const rows = buildCampaignRows(bundle, {
      list: [campaign("meta", "1", "stopped", true), campaign("meta", "9", "active", false)],
      known: ["meta"],
      unknown: ["google"],
    });
    expect(rows.map((r) => [r.name, r.state])).toEqual([
      ["meta-9", "active"],
      ["Arama", "unknown"],
      ["Eski", "stopped"],
      ["Silinmiş", "stopped"],
    ]);
    // Dönemde satırı olmayan aktif kampanya: 0 değil, veri yok.
    expect(rows[0]).toMatchObject({ spend: null, conv: null, ctr: null, delivering: false });
    expect(rows[2].convNote).toBe("12 mesaj · 3 form");
  });
});

describe("conversionParts", () => {
  const conv = (name: string, count: number, primary = true) => ({
    name, count, primary, source: "Google Ads", kind: "other" as const, dupeFlag: false,
  });
  it("lead markada türleri ayırır; parçalar kanal toplamına eşittir", () => {
    const parts = conversionParts({
      tenant: { type: "lead" },
      metaCurrent: { ...period([]), account: { ...metric("t", "", 0, 15), messages: 12, formLeads: 3 } },
      current: { ...period([]), account: metric("t", "", 0, 10) },
      conversions: [conv("Telefon tıklama", 4), conv("WhatsApp", 5), conv("Randevu URL ziyaret", 99, false)],
    });
    expect(parts).toEqual([
      { provider: "meta", label: "WhatsApp / mesaj", count: 12 },
      { provider: "meta", label: "Form", count: 3 },
      { provider: "google", label: "WhatsApp", count: 5 },
      { provider: "google", label: "Telefon butonu", count: 4 },
      { provider: "google", label: "Türü bilinmeyen", count: 1 },
    ]);
  });
  it("e-ticarette satın alma tek türdür", () => {
    const parts = conversionParts({
      tenant: { type: "ecommerce" },
      metaCurrent: { ...period([]), account: metric("t", "", 0, 7) },
      current: { ...period([]), account: metric("t", "", 0, 0) },
      conversions: [],
    });
    expect(parts).toEqual([{ provider: "meta", label: "Satın alma", count: 7 }]);
  });
});

describe("toplamlar ve eğilim", () => {
  it("CTR'yi toplam tıklama / toplam gösterimden hesaplar", () => {
    const t = totalsOf(
      { spend: 100, conv: 2, clicks: 30, impr: 1000 },
      { spend: 50, conv: 1, clicks: 10, impr: 1000 },
    );
    expect(t).toEqual({ spend: 150, conv: 3, clicks: 40, ctr: 2 });
  });
  it("verisi olmayan kanalı 0 saymaz", () => {
    expect(totalsOf(null, null)).toBeNull();
    expect(totalsOf(null, { spend: 50, conv: 1, clicks: 0, impr: 0 })).toEqual({ spend: 50, conv: 1, clicks: 0, ctr: null });
  });
  it("bugünü saatlik harcamayla değiştirir, dönüşümü korur", () => {
    const daily = [{ date: "2026-12-24", google: 10, meta: 5, total: 15, metaConv: 1 }];
    expect(withTodaySpend(daily, "2026-12-24", { meta: 8 })).toEqual([
      { date: "2026-12-24", google: 10, meta: 8, total: 18, metaConv: 1 },
    ]);
    expect(withTodaySpend(daily, "2026-12-24", {})).toBe(daily);
    expect(withTodaySpend([], "2026-12-24", { google: 3 })).toEqual([{ date: "2026-12-24", google: 3, meta: 0, total: 3 }]);
  });
  it("çekilmemiş günleri null, çekilmiş boş günleri 0 gösterir ve haftaya toplar", () => {
    // 2026-12-06 pazar, 2026-12-07 pazartesi
    const days = dailyTrend(
      [{ date: "2026-12-07", google: 10, meta: 5, total: 15, metaConv: 1, googleConv: 2 }],
      "2026-12-05",
      "2026-12-09",
      "2026-12-08",
    );
    expect(days.map((d) => d.spend)).toEqual([0, 0, 15, 0, null]);
    expect(weeklyTrend(days)).toEqual([
      { date: "2026-12-05", spend: 0, conv: 0 },
      { date: "2026-12-07", spend: 15, conv: 3 },
    ]);
    expect(days[2].spend).toBe(15);
  });
});

describe("buildSetupSteps", () => {
  it("yüzdeyi listelenen adımlardan hesaplar; bilinmeyen ve hiç çalışmamış kontrol tamam sayılmaz", () => {
    const check = { label: "x", detail: null, manual: false, checkedAt: "" };
    const { steps, pct } = buildSetupSteps({
      checks: [
        { ...check, key: "utm", status: "ok" },
        { ...check, key: "meta_pixel", status: "unknown" },
      ],
      expected: [
        { key: "utm", label: "UTM" },
        { key: "meta_pixel", label: "Pixel" },
        { key: "meta_capi", label: "CAPI" },
      ],
      missing: ["GTM", "bütçe"],
    });
    expect(steps.map((s) => s.status)).toEqual(["ok", "unknown", "unknown", "missing", "ok", "missing"]);
    expect(steps[3].label).toContain("GTM");
    expect(pct).toBe(33);
  });
});
