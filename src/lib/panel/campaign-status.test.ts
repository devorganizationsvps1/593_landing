import { describe, expect, it } from "vitest";
import {
  campaignCountText,
  countCampaigns,
  googleCampaignState,
  isFresh,
  metaCampaignState,
  readGoogleCampaigns,
  withFreshness,
} from "./campaign-status";
import { accountToday, freshHourlyProviders, isSpendKnown, spendSyncedThrough } from "./today-spend";

describe("platform durumu", () => {
  it("Meta effective_status'u esas alır, tanınmayanı aktif saymaz", () => {
    const s = (effectiveStatus: string, status = "ACTIVE") => metaCampaignState({ effectiveStatus, status });
    expect(s("ACTIVE")).toBe("active");
    expect(s("PAUSED")).toBe("stopped");
    expect(s("WITH_ISSUES")).toBe("issue");
    expect(s("IN_PROCESS")).toBe("pending");
    expect(s("YENI_DEGER")).toBe("unknown");
    expect(s("", "")).toBe("unknown");
    expect(s("", "ACTIVE")).toBe("active");
  });
  it("Google'da açık ama bitmiş / yayınlanamayan kampanyayı aktif saymaz", () => {
    const g = (status: string | null, primaryStatus?: string) => googleCampaignState({ status, primaryStatus });
    expect(g("ENABLED", "ELIGIBLE")).toBe("active");
    expect(g("ENABLED", "LIMITED")).toBe("active");
    expect(g("ENABLED")).toBe("active");
    expect(g("ENABLED", "ENDED")).toBe("stopped");
    expect(g("ENABLED", "PENDING")).toBe("pending");
    expect(g("ENABLED", "NOT_ELIGIBLE")).toBe("issue");
    expect(g("PAUSED", "PAUSED")).toBe("stopped");
    expect(g(null)).toBe("unknown");
  });
  it("48 saatten eski 'açık' bilgisi bilinmiyora düşer", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    expect(isFresh("2026-12-22T12:00:00Z", now)).toBe(true);
    expect(isFresh("2026-12-22T11:59:00Z", now)).toBe(false);
    expect(isFresh(null, now)).toBe(false);
    expect(withFreshness("active", false)).toBe("unknown");
    expect(withFreshness("stopped", false)).toBe("stopped");
  });
  it("durum listesi hiç okunmadıysa null döner", () => {
    expect(readGoogleCampaigns({ enabledCampaigns: 3 })).toBeNull();
    expect(readGoogleCampaigns(null)).toBeNull();
    expect(readGoogleCampaigns({ campaigns: [{ id: "1", name: "A", status: "ENABLED" }, null] })).toEqual([
      { id: "1", name: "A", status: "ENABLED", primaryStatus: null },
    ]);
  });
  it("sayıyı eksik kanalı belirterek yazar", () => {
    const list = (["active", "active", "stopped", "unknown"] as const).map((state, i) => ({
      provider: "meta" as const, id: String(i), name: "", state, delivering: i === 0,
    }));
    const c = countCampaigns({ list, known: ["meta"], unknown: ["google"] });
    expect(c).toMatchObject({ active: 2, delivering: 1 });
    expect(campaignCountText(c).value).toBe("2+");
    expect(campaignCountText({ ...c, unknown: [] }).value).toBe("2");
    expect(campaignCountText(countCampaigns({ list: [], known: [], unknown: ["meta"] })).value).toBe("Veri yok");
  });
});

describe("bugünün harcaması", () => {
  const at = new Date("2026-12-24T21:30:00Z"); // İstanbul 25 Aralık 00:30, New York 24 Aralık
  const ny = { timezone: "Europe/Istanbul", mapping: { adsTimezone: "America/New_York" } };
  it("hesabın saat dilimindeki günü kullanır", () => {
    expect(accountToday(ny, "google", at)).toBe("2026-12-24");
    expect(accountToday(ny, "meta", at)).toBe("2026-12-25");
  });
  it("saatlik veri yalnız bugünkü başarılı çekimde ve aynı günde geçerlidir", () => {
    const syncJobs = (["meta", "google"] as const).map((provider) => ({ provider, service: "hourly", lastSuccessAt: at }));
    expect([...freshHourlyProviders({ ...ny, syncJobs }, "2026-12-25", at)]).toEqual(["meta"]);
    const old = syncJobs.map((j) => ({ ...j, lastSuccessAt: new Date("2026-12-24T20:30:00Z") }));
    expect(freshHourlyProviders({ ...ny, syncJobs: old }, "2026-12-25", at).size).toBe(0);
  });
  it("satır yokken yalnız başarılı çekim gerçek sıfırdır", () => {
    const job = (status: string, lastSuccessAt: string | null) => [{ provider: "meta" as const, service: "insights", status, lastSuccessAt }];
    const none = { hasRows: false, hasHourly: false };
    expect(isSpendKnown(job("success", "2026-12-24T09:00:00Z"), "meta", none)).toBe(true);
    expect(isSpendKnown(job("error", "2026-12-20T09:00:00Z"), "meta", none)).toBe(false);
    expect(isSpendKnown([], "meta", none)).toBe(false);
    expect(isSpendKnown([], "meta", { ...none, hasRows: true })).toBe(true);
    expect(spendSyncedThrough(job("success", "2026-12-24T21:30:00Z"), "meta")).toBe("2026-12-25");
  });
});
