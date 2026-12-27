/**
 * Çekim → kayıt → sayfa verisi, sahte platform yanıtlarıyla. Yalnız adı `brands_test` olan
 * veritabanında çalışır, aksi hâlde atlanır:
 * DATABASE_URL="postgresql://…/brands_test" npx vitest run src/lib/social-insights
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import { loadBrandPanelInsights, loadInsights, loadUnconnectedBrands } from "./load";
import { claimInsightRefresh, syncSocialInsights } from "./sync";

const api = vi.hoisted(() => ({ instagram: vi.fn(), youtube: vi.fn() }));
vi.mock("@/lib/social/meta", () => ({ readInstagram: api.instagram }));
vi.mock("@/lib/social/youtube", () => ({ readYoutube: api.youtube }));

const enabled = /\/brands_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
const SLUG = "it-hesap";
const media = (n: number, extra = {}) => ({
  id: `m${n}`, caption: `Gönderi ${n}`, media_type: "IMAGE", media_product_type: "FEED", permalink: `https://www.instagram.com/p/kod${n}/`,
  timestamp: new Date(Date.now() - (n + 4) * 86_400_000).toISOString(), media_url: `https://x/${n}.jpg`, like_count: 100, comments_count: 1, ...extra,
});

describe.skipIf(!enabled)("hesap analizleri (postgres)", () => {
  let tenantId = "";
  let igId = "";
  let list = [media(0, { like_count: 400 }), media(1), media(2), media(3)];
  let followers = 1000;

  beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.tenant.deleteMany({ where: { slug: { startsWith: SLUG } } });
    await prisma.tenant.create({ data: { slug: `${SLUG}-bos`, name: "Boş", type: "lead", metaAccountId: `act_b${Date.now()}` } });
    tenantId = (await prisma.tenant.create({ data: { slug: SLUG, name: SLUG, type: "lead", metaAccountId: `act_${Date.now()}`, metaCurrency: "usd" } })).id;
    const account = (platform: "instagram" | "youtube", externalId: string) =>
      prisma.socialAccount.create({ data: { tenantId, platform, externalId, name: platform, username: `it_${platform}` } });
    igId = (await account("instagram", "ig1")).id;
    await account("youtube", "yt1");
    api.instagram.mockImplementation(async (_a: unknown, path: string, p: { fields: string }) => {
      if (!path.endsWith("/media")) return { biography: "Bio", profile_picture_url: "https://x/yeni.jpg", followers_count: followers, media_count: list.length };
      if (p.fields.includes("saved_count")) throw new Error("izin yok");
      return { data: list };
    });
    api.youtube.mockRejectedValue(new Error("kanal okunamadı"));
  });
  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: { startsWith: SLUG } } });
    vi.restoreAllMocks();
    await prisma.$disconnect();
  });
  const load = async () => (await loadInsights(SLUG)).brands[0]!;

  it("bir hesabın hatası diğerini durdurmaz, eksik izin temel veriyi engellemez", async () => {
    const r = await syncSocialInsights({ tenantId });
    expect(r.map((x) => [x.platform, x.ok, x.posts]).sort()).toEqual([["instagram", true, 4], ["youtube", false, 0]]);
    const b = await load();
    const [ig, yt] = b.accounts;
    expect(ig).toMatchObject({ platform: "instagram", followers: 1000, bio: "Bio", adsConnected: true, pictureUrl: "https://x/yeni.jpg" });
    expect(ig!.posts.map((p) => [p.title, p.likes, p.saves])).toEqual([["Gönderi 0", 400, null], ["Gönderi 1", 100, null], ["Gönderi 2", 100, null], ["Gönderi 3", 100, null]]);
    expect(ig!.error).toContain("izin yok");
    expect(yt).toMatchObject({ syncedAt: null, posts: [], error: "kanal okunamadı" });
    expect((await loadUnconnectedBrands()).map((x) => x.slug)).toContain(`${SLUG}-bos`);
  });

  it("erişimi kaydeder; sonraki çekimde gelmezse eldekini korur", async () => {
    const base = api.instagram.getMockImplementation()!;
    const end = `${istanbulYmd(new Date(Date.now() - 86_400_000))}T08:00:00+0000`;
    api.instagram.mockImplementation(async (a: unknown, path: string, p: { fields: string; metric?: string; metric_type?: string }) => {
      if (path === "ig1/insights") return p.metric === "reach" && p.metric_type === "time_series" ? { data: [{ name: "reach", values: [{ value: 70, end_time: end }] }] } : p.metric === "views" ? { data: [{ name: "views", total_value: { value: 900 } }] } : {};
      if (path.endsWith("/insights")) return { data: [{ name: "reach", values: [{ value: 55 }] }, { name: "saved", values: [{ value: 6 }] }] };
      return base(a, path, p);
    });
    await syncSocialInsights({ tenantId });
    const check = async () => {
      const ig = (await load()).accounts[0]!;
      expect(ig.posts[0]).toMatchObject({ reach: 55, saves: 6 });
      expect(ig.instagram!.periods[0]!.views).toBe(900);
      expect(ig.daily.filter((d) => d.reach === 70)).toHaveLength(1);
      return ig;
    };
    await check();
    api.instagram.mockImplementation(async (a: unknown, path: string, p: { fields: string }) => {
      if (path.endsWith("/insights")) throw new Error("(#10) izin");
      return base(a, path, p);
    });
    await syncSocialInsights({ tenantId });
    expect((await check()).error).toContain("Erişim ve kitle verisi alınamadı");
    api.instagram.mockImplementation(base);
  });

  it("gönderiyi kullanan reklamı bağlantısından bulur", async () => {
    await prisma.metaAd.create({ data: { tenantId, adId: "r1", effectiveStatus: "PAUSED", permalinkUrl: "https://www.instagram.com/p/kod0/" } });
    await prisma.metaAd.create({ data: { tenantId, adId: "r2", effectiveStatus: "ACTIVE", permalinkUrl: "https://www.instagram.com/p/baska/" } });
    const date = ymdToUtcDate(istanbulYmd(new Date()));
    for (const adId of ["r1", "r2"]) await prisma.metaAdInsight.create({ data: { tenantId, adId, adName: adId, campaignId: "c", campaignName: "c", adsetId: "s", adsetName: "s", date, spend: 50, impressions: 900, clicks: 9, conversions: 2 } });
    const posts = (await load()).accounts[0]!.posts;
    expect(posts[0]!.ad).toMatchObject({ active: false, ads: 1, spend: 50, conversions: 2, currency: "USD" });
    expect(posts.slice(1).every((p) => p.ad === null)).toBe(true);
  });

  it("silinen gönderiyi kaldırır, hatada eldekini korur, marka paneline hata metni vermez", async () => {
    list = list.slice(0, 3);
    followers = 1010;
    await syncSocialInsights({ tenantId });
    expect((await load()).accounts[0]!.posts).toHaveLength(3);
    api.instagram.mockRejectedValueOnce(new Error("süre doldu"));
    await syncSocialInsights({ tenantId });
    expect((await load()).accounts[0]).toMatchObject({ followers: 1010, error: "süre doldu" });
    expect((await load()).accounts[0]!.posts).toHaveLength(3);
    const { brand } = await loadBrandPanelInsights(SLUG);
    expect(JSON.stringify(brand)).not.toMatch(/süre doldu|kanal okunamadı|accessToken/);
  });

  it("bağlantı başka hesaba geçince eski hesabın verisini göstermez", async () => {
    await prisma.socialAccount.update({ where: { id: igId }, data: { externalId: "ig2" } });
    expect((await load()).accounts[0]).toMatchObject({ followers: null, posts: [], syncedAt: null });
    list = [media(9)];
    await syncSocialInsights({ tenantId });
    expect((await load()).accounts[0]!.posts.map((p) => p.title)).toEqual(["Gönderi 9"]);
  });

  it("elle güncellemeyi beş dakikada bire sınırlar", () => {
    expect(claimInsightRefresh("t", 0)).toBe(0);
    expect(claimInsightRefresh("t", 60_000)).toBe(240);
    expect(claimInsightRefresh("t", 300_000)).toBe(0);
  });
});
