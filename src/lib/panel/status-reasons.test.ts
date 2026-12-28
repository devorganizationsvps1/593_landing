import { describe, expect, it } from "vitest";
import { clientReasonTexts } from "./status-reasons";

describe("markaya gösterilen uyarılar", () => {
  it("kurulum notu çıkar, reklam uyarısı kalır, metni ayrı olan çevrilir", () => {
    expect(
      clientReasonTexts([
        { tone: "critical", text: "Meta: 4 gündür harcama yok" },
        { tone: "unknown", text: "GTM konteyneri bağlı değil", clientText: null },
        { tone: "warn", text: "Meta hesap ID eksik", clientText: "Meta verisi güncellenmiyor" },
      ]),
    ).toEqual(["Meta: 4 gündür harcama yok", "Meta verisi güncellenmiyor"]);
  });
});
