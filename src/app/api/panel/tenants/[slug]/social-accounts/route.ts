import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import {
  requirePermissionApi,
  requirePortalViewApi,
  requireSocialEditApi,
  resolveStaffUserId,
  socialScopeAllowsTenant,
} from "@/lib/panel/staff-auth";
import { isSocialPlatform } from "@/lib/social/formats";
import { listMetaPages, listMetaPagesWithTokens, META_PUBLISH_SCOPES } from "@/lib/social/meta";
import {
  META_PENDING_COOKIE,
  META_PENDING_EXPIRED,
  META_PENDING_PATH,
  openMetaPending,
} from "@/lib/social/meta-oauth";
import { openToken, sealToken } from "@/lib/crypto/token-box";
import { oauthProvider } from "@/lib/social/oauth-providers";
import { serializeAccount } from "@/lib/social/state";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ slug: string }> };

async function tenantBySlug(slug: string) {
  return prisma.tenant.findUnique({ where: { slug }, select: { id: true, name: true } });
}

export async function GET(_request: Request, ctx: Ctx) {
  const { error } = await requirePortalViewApi();
  if (error) return error;
  const tenant = await tenantBySlug((await ctx.params).slug);
  if (!tenant) return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
  const rows = await prisma.socialAccount.findMany({
    where: { tenantId: tenant.id },
    orderBy: { platform: "asc" },
  });
  return NextResponse.json({ accounts: rows.map(serializeAccount) });
}

/**
 * POST { provider: "meta" | "meta_oauth", pageId, instagram?: boolean } — sayfayı
 * (ve bağlı Instagram hesabını) markaya bağlar.
 *  - "meta": sayfa system user listesinden doğrulanır, token saklanmaz.
 *  - "meta_oauth": az önceki Facebook girişinde izin verilen sayfalardan
 *    doğrulanır; sayfa token'ı şifreli saklanır.
 */
export async function POST(request: NextRequest, ctx: Ctx) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;
  const slug = (await ctx.params).slug;
  const tenant = await tenantBySlug(slug);
  if (!tenant) return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });

  let body: { provider?: string; pageId?: string; instagram?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }
  const viaOAuth = body.provider === "meta_oauth";
  if ((body.provider !== "meta" && !viaOAuth) || !body.pageId) {
    return NextResponse.json({ error: "Desteklenmeyen bağlantı" }, { status: 400 });
  }
  const actorId = await resolveStaffUserId(session);

  let page;
  /** Yalnızca Facebook girişiyle bağlamada: şifreli saklanacak sayfa token'ı. */
  let pageAccessToken: string | null = null;
  try {
    if (viaOAuth) {
      const userToken = actorId
        ? openMetaPending(request.cookies.get(META_PENDING_COOKIE)?.value, { tenantSlug: slug, userId: actorId })
        : null;
      if (!userToken) return NextResponse.json({ error: META_PENDING_EXPIRED }, { status: 410 });
      const found = (await listMetaPagesWithTokens(userToken)).find((p) => p.pageId === body.pageId);
      if (found) {
        const { accessToken, ...rest } = found;
        page = rest;
        pageAccessToken = accessToken;
      }
    } else {
      page = (await listMetaPages()).find((p) => p.pageId === body.pageId);
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Meta sayfaları alınamadı" },
      { status: 502 },
    );
  }
  if (!page) {
    return NextResponse.json(
      { error: viaOAuth ? "Bu sayfa için Facebook girişinde izin verilmemiş" : "Sayfa system user'a atanmamış" },
      { status: 400 },
    );
  }
  if (viaOAuth && (!pageAccessToken || !page.canPost)) {
    return NextResponse.json({ error: "Bu sayfada içerik paylaşma yetkiniz yok" }, { status: 400 });
  }

  const base = {
    authSource: viaOAuth ? "oauth" : "meta_system_user",
    // System user'a dönülürse eski sayfa token'ı kayıtta kalmaz.
    accessTokenEnc: pageAccessToken ? sealToken(pageAccessToken) : null,
    refreshTokenEnc: null,
    tokenExpiresAt: null,
    scopes: viaOAuth ? [...META_PUBLISH_SCOPES] : [],
    status: "active",
    lastError: null,
    connectedById: actorId,
  };
  await prisma.socialAccount.upsert({
    where: { tenantId_platform: { tenantId: tenant.id, platform: "facebook" } },
    create: {
      tenantId: tenant.id,
      platform: "facebook",
      externalId: page.pageId,
      name: page.pageName,
      pictureUrl: page.pagePicture,
      ...base,
    },
    update: { externalId: page.pageId, name: page.pageName, pictureUrl: page.pagePicture, ...base },
  });
  if (page.instagram && body.instagram !== false) {
    const ig = page.instagram;
    const data = {
      externalId: ig.id,
      name: ig.name || ig.username || "Instagram",
      username: ig.username,
      pictureUrl: ig.picture,
      parentExternalId: page.pageId,
      ...base,
    };
    await prisma.socialAccount.upsert({
      where: { tenantId_platform: { tenantId: tenant.id, platform: "instagram" } },
      create: { tenantId: tenant.id, platform: "instagram", ...data },
      update: data,
    });
  }

  await audit(session, {
    action: "social_account.connect",
    entity: "social_account",
    entityId: page.pageId,
    tenantId: tenant.id,
    summary: `${tenant.name}: Meta bağlandı${viaOAuth ? " (Facebook girişi)" : ""} — ${page.pageName}${page.instagram ? ` + @${page.instagram.username ?? page.instagram.id}` : ""}`,
  });
  const rows = await prisma.socialAccount.findMany({ where: { tenantId: tenant.id }, orderBy: { platform: "asc" } });
  const res = NextResponse.json({ accounts: rows.map(serializeAccount) });
  // Bekleyen Facebook girişi tek bağlamada tüketilir.
  if (viaOAuth) res.cookies.set(META_PENDING_COOKIE, "", { path: META_PENDING_PATH, maxAge: 0 });
  return res;
}

/** DELETE ?platform= — bağlantıyı kaldırır (bekleyen hedefler hata verir). */
export async function DELETE(request: Request, ctx: Ctx) {
  // Ajans her bağlantıyı; müşteri hesabı yalnızca kendi markasının TikTok bağlantısını kaldırır.
  const { session, scope, error } = await requireSocialEditApi();
  if (error || !session) return error;
  const tenant = await tenantBySlug((await ctx.params).slug);
  if (!tenant || !socialScopeAllowsTenant(scope, tenant.id)) {
    return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
  }
  const platform = new URL(request.url).searchParams.get("platform");
  if (!isSocialPlatform(platform)) {
    return NextResponse.json({ error: "Geçersiz platform" }, { status: 400 });
  }
  if (scope !== null && platform !== "tiktok") {
    return NextResponse.json({ error: "Bu işlem için yetkiniz yok" }, { status: 403 });
  }
  const existing = await prisma.socialAccount.findUnique({
    where: { tenantId_platform: { tenantId: tenant.id, platform } },
  });
  // OAuth hesaplarında platformdaki izin de geri alınır (en iyi çaba).
  const provider = existing?.authSource === "oauth" ? oauthProvider(platform) : null;
  const token = provider ? openToken(existing!.refreshTokenEnc) ?? openToken(existing!.accessTokenEnc) : null;
  if (provider?.revoke && token) {
    try {
      await provider.revoke(token);
    } catch (err) {
      console.error("[social-oauth] revoke", err);
    }
  }
  const { count } = await prisma.socialAccount.deleteMany({ where: { tenantId: tenant.id, platform } });
  if (count) {
    await audit(session, {
      action: "social_account.disconnect",
      entity: "social_account",
      tenantId: tenant.id,
      summary: `${tenant.name}: ${platform} bağlantısı kaldırıldı`,
    });
  }
  const rows = await prisma.socialAccount.findMany({ where: { tenantId: tenant.id }, orderBy: { platform: "asc" } });
  return NextResponse.json({ accounts: rows.map(serializeAccount) });
}
