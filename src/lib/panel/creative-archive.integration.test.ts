/**
 * Görsel arşivi uçtan uca (Meta yanıtları sahte, dışarı istek çıkmaz). Yalnız adı
 * `brands_test` olan, migration'ları uygulanmış veritabanında çalışır:
 * DATABASE_URL="postgresql://…/brands_test" npx vitest run src/lib/panel/creative-archive.integration.test.ts
 */
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { addDaysYmd, istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import type { MetaAdCreativeRow } from "@/lib/integrations/meta/ads";
import {
  archiveActiveCreatives,
  isMetaMediaUrl,
  loadTopCreatives,
  pinTopCreatives,
} from "./creative-archive";

const enabled = /\/brands_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
const SLUG = "it-kreatif";
const DAY = 86_400_000;

it("yalnızca Meta görsel sunucularına istek atılır", () => {
  expect(isMetaMediaUrl("https://scontent.xx.fbcdn.net/a.jpg")).toBe(true);
  expect(isMetaMediaUrl("http://scontent.xx.fbcdn.net/a.jpg")).toBe(false);
  expect(isMetaMediaUrl("https://fbcdn.net.example.com/a.jpg")).toBe(false);
  expect(isMetaMediaUrl("https://169.254.169.254/")).toBe(false);
});

describe.skipIf(!enabled)("kreatif arşivi (postgres)", () => {
  const now = new Date();
  const today = istanbulYmd(now);
  let tenantId = "";
  let jpeg: Uint8Array<ArrayBuffer>;
  const calls: string[] = [];

  const active = (p: Partial<MetaAdCreativeRow>): MetaAdCreativeRow => ({
    adId: "1", adName: "", adsetId: "", adsetName: "", campaignId: "", campaignName: "",
    status: "ACTIVE", effectiveStatus: "ACTIVE", creativeId: "", imageHash: "",
    effectiveObjectStoryId: "", thumbnailUrl: null, imageUrl: null, permalinkUrl: null,
    linkUrl: null, urlTags: null, objectType: null, updatedTime: null, ...p,
  });
  const insight = (adId: string, conversions: number, daysAgo = 3, spend = 50) =>
    prisma.metaAdInsight.create({
      data: {
        tenantId, adId, adName: `Reklam ${adId}`, campaignName: "Kampanya",
        date: ymdToUtcDate(addDaysYmd(today, -daysAgo)), spend, impressions: 1000, conversions, convValue: 0,
      },
    });
  const images = () =>
    prisma.metaCreativeImage.findMany({ where: { tenantId }, orderBy: { mediaKey: "asc" } });

  beforeAll(async () => {
    jpeg = new Uint8Array(
      await sharp({ create: { width: 1600, height: 2000, channels: 3, background: "#7C3AED" } }).jpeg().toBuffer(),
    );
    vi.stubEnv("META_SYSTEM_USER_TOKEN", "sahte-test-degeri-123");
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const u = new URL(String(input));
      calls.push(`${u.hostname}${u.pathname}`);
      if (u.hostname === "scontent.test.fbcdn.net") {
        return u.pathname === "/olu.jpg"
          ? new Response("", { status: 403 })
          : new Response(jpeg, { headers: { "content-type": "image/jpeg" } });
      }
      const id = u.pathname.split("/").pop();
      const json: Record<string, unknown> =
        id === "silinen"
          ? { id, status: "DELETED", effective_status: "DELETED", creative: { id: "cr-silinen" } }
          : id === "cr-hashsiz"
            ? { id, thumbnail_url: "https://scontent.test.fbcdn.net/h.jpg" }
          : id === "cr-silinen"
            ? { id, object_type: "VIDEO", thumbnail_url: "https://scontent.test.fbcdn.net/v.jpg", effective_object_story_id: "p_1" }
            : { error: { message: "yok", code: 100 } };
      return Response.json(json, { status: json.error ? 400 : 200 });
    });
    await prisma.tenant.deleteMany({ where: { slug: SLUG } });
    tenantId = (
      await prisma.tenant.create({ data: { slug: SLUG, name: SLUG, type: "lead", metaAccountId: `act_${now.getTime()}` } })
    ).id;
  });
  afterEach(() => void (calls.length = 0));
  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: SLUG } });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });

  it("yayındaki görseli küçültüp bir kez indirir, 30 gün görülmeyeni siler", async () => {
    const list = [
      active({ adId: "a", creativeId: "ca", imageHash: "h1", imageUrl: "https://scontent.test.fbcdn.net/olu.jpg", thumbnailUrl: "https://scontent.test.fbcdn.net/1.jpg" }),
      active({ adId: "b", creativeId: "cb", imageHash: "h1", imageUrl: "https://scontent.test.fbcdn.net/1.jpg" }),
      active({ adId: "c", creativeId: "cc", imageHash: "h2", imageUrl: "https://scontent.test.fbcdn.net/2.jpg" }),
    ];
    await archiveActiveCreatives(tenantId, list, new Date(now.getTime() - 31 * DAY));
    const first = await images();
    expect(first.map((i) => i.mediaKey)).toEqual(["h1", "h2"]);
    const meta = await sharp(Buffer.from(first[0]!.data)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 512, 640]);

    calls.length = 0;
    await archiveActiveCreatives(tenantId, [list[0]!], now);
    expect(calls).toEqual([]);
    expect((await images()).map((i) => i.mediaKey)).toEqual(["h1"]);
  });

  it("en iyileri kalıcı işaretler, silinmiş reklamın görselini kimlikle bulur", async () => {
    await prisma.metaAd.create({
      data: { tenantId, adId: "a", creativeId: "ca", imageHash: "h1", effectiveStatus: "ACTIVE" },
    });
    await insight("a", 4);
    await insight("silinen", 9);
    await insight("bulunamaz", 1);
    await insight("eski", 99, 95);
    // Kayıttaki hash Meta'nın kreatif yanıtında yok: görsel yine kayıttaki anahtarla saklanmalı.
    await prisma.metaAd.create({
      data: { tenantId, adId: "222", creativeId: "cr-hashsiz", imageHash: "h9", effectiveStatus: "PAUSED" },
    });
    await insight("222", 6);
    await insight("a", 0, 4, 150);

    expect(await pinTopCreatives({ id: tenantId, metaAccountId: "act_1" }, now)).toEqual({
      top: 4,
      added: 2,
      missing: [{ adId: "bulunamaz", reason: "yok (#100)" }],
    });
    const top = await loadTopCreatives(SLUG);
    expect(top.map((c) => [c.adId, c.conversions, c.spend, c.active, Boolean(c.imageUrl), c.isVideo])).toEqual([
      ["silinen", 9, 50, false, true, true],
      ["222", 6, 50, false, true, false],
      ["a", 4, 200, true, true, false],
      ["bulunamaz", 1, 50, false, false, false],
    ]);
    expect(top[0]!.permalinkUrl).toBe("https://www.facebook.com/p_1");

    // Listeden düşse ve 30 gün geçse de işaretli görsel kalır.
    await archiveActiveCreatives(tenantId, [], new Date(now.getTime() + 60 * DAY));
    expect((await images()).map((i) => i.mediaKey)).toEqual(["h1", "h9", "p_1"]);
  });
});
