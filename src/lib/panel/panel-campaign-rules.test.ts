import { describe, expect, it } from "vitest";
import {
  campaignStage,
  endingInDays,
  foldText,
  formatRange,
  isYmd,
  overlapsRange,
  parseCampaignFields,
  stageChangeIssue,
  startedThisWeek,
} from "./panel-campaign-rules";

const today = "2026-12-24";
const c = (startsOn: string | null, endsOn: string | null, status = "active" as const) => ({
  status,
  startsOn,
  endsOn,
});

describe("campaignStage", () => {
  it("aktif kaydı tarihlerine göre ayırır, sınır günleri dahildir", () => {
    expect(campaignStage(c(null, null), today)).toBe("active");
    expect(campaignStage(c(today, today), today)).toBe("active");
    expect(campaignStage(c("2026-12-25", null), today)).toBe("planned");
    expect(campaignStage(c(null, "2026-12-23"), today)).toBe("past");
  });
  it("elle verilen durumu tarihler değiştirmez", () => {
    expect(campaignStage({ ...c("2027-01-01", null), status: "draft" }, today)).toBe("draft");
    expect(campaignStage({ ...c(null, "2026-01-01"), status: "off" }, today)).toBe("off");
  });
});

it("yakında bitecekler 3 gün ve altıdır", () => {
  expect(endingInDays(c(null, "2026-12-27"), today)).toBe(3);
  expect(endingInDays(c(null, today), today)).toBe(0);
  expect(endingInDays(c(null, "2026-12-28"), today)).toBeNull();
  expect(endingInDays({ ...c(null, today), status: "off" }, today)).toBeNull();
});

it("bu hafta başlayanlar bugün dahil 7 gündür", () => {
  expect(startedThisWeek(c("2026-12-18", null), today)).toBe(true);
  expect(startedThisWeek(c("2026-12-17", null), today)).toBe(false);
  expect(startedThisWeek(c("2026-12-25", null), today)).toBe(false);
});

it("tarihle çelişen durum değişikliğini bildirir", () => {
  expect(stageChangeIssue(c(null, "2026-12-01"), "active", today)).toMatch(/Bitiş/);
  expect(stageChangeIssue(c("2027-01-01", null), "active", today)).toMatch(/Başlangıç/);
  expect(stageChangeIssue(c(null, null), "planned", today)).toMatch(/ileride/);
  expect(stageChangeIssue(c("2027-01-01", null), "planned", today)).toBeNull();
  expect(stageChangeIssue(c(null, "2026-12-01"), "past", today)).toBeNull();
});

it("aralık kesişimi", () => {
  expect(overlapsRange(c("2026-12-01", "2027-01-31"), "2027-01-31", "2027-02-10")).toBe(true);
  expect(overlapsRange(c("2026-12-01", "2027-01-31"), "2027-02-01", "")).toBe(false);
  expect(overlapsRange(c("2026-12-01", null), "2030-01-01", "")).toBe(true);
  expect(overlapsRange(c(null, null), "2026-01-01", "2027-01-01")).toBe(false);
});

it("biçim ve arama", () => {
  expect(formatRange(c("2026-12-01", "2027-01-31"))).toBe("01 Ara 2026 – 31 Oca 2027");
  expect(formatRange(c(null, null))).toBeNull();
  expect(foldText("YILBAŞI İndirim")).toBe("yilbasi indirim");
  expect(isYmd("2026-02-30")).toBe(false);
});

describe("parseCampaignFields", () => {
  it("yalnız gönderilen alanları döner, boşu null yapar", () => {
    expect(parseCampaignFields({ status: "off" }).fields).toEqual({ status: "off" });
    expect(parseCampaignFields({ type: "", startsOn: "", assigneeId: "" }).fields).toEqual({
      type: null,
      startsOn: null,
      assigneeId: null,
    });
  });
  it("geçersiz değerleri reddeder", () => {
    expect(parseCampaignFields({ headline: "  " }).error).toBeTruthy();
    expect(parseCampaignFields({ status: "planned" }).error).toBeTruthy();
    expect(parseCampaignFields({ type: "x" }).error).toBeTruthy();
    expect(parseCampaignFields({ endsOn: "2026-13-01" }).error).toBeTruthy();
    expect(parseCampaignFields({ assigneeId: 5 }).error).toBeTruthy();
  });
  it("tek tarih değişse de kayıtlı tarihle sırayı denetler", () => {
    expect(
      parseCampaignFields({ endsOn: "2026-01-01" }, { startsOn: "2026-02-01", endsOn: null }).error,
    ).toBeTruthy();
  });
});
