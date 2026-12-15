import { describe, expect, it } from "vitest";
import {
  remapMetaAccountId,
  resolveMetaAccountId,
  shouldHealMetaAccountId,
} from "@/lib/panel/meta-ad-account-map";

describe("meta-ad-account-map ercan remap", () => {
  it("maps kopya act_6716… → act_276871377", () => {
    expect(remapMetaAccountId("act_671669315040403")).toBe("act_276871377");
    expect(remapMetaAccountId("671669315040403")).toBe("act_276871377");
  });

  it("resolve prefers remapped DB value", () => {
    expect(
      resolveMetaAccountId({
        slug: "ercan-yalcin",
        name: "Op. Dr. Ercan Yalçın",
        metaAccountId: "act_671669315040403",
      }),
    ).toBe("act_276871377");
  });

  it("heals DB when kopya kayıtlı", () => {
    expect(
      shouldHealMetaAccountId({
        slug: "ercan-yalcin",
        name: "Op. Dr. Ercan Yalçın",
        metaAccountId: "act_671669315040403",
      }),
    ).toBe("act_276871377");
  });

  it("keeps correct account", () => {
    expect(
      resolveMetaAccountId({
        slug: "ercan-yalcin",
        name: "Op. Dr. Ercan Yalçın",
        metaAccountId: "act_276871377",
      }),
    ).toBe("act_276871377");
    expect(
      shouldHealMetaAccountId({
        slug: "ercan-yalcin",
        name: "Op. Dr. Ercan Yalçın",
        metaAccountId: "act_276871377",
      }),
    ).toBeNull();
  });
});
