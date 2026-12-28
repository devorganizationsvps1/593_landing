import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { resolvePanelHost } from "@/lib/panel/host";
import { requireSocialEditApi, socialScopeAllowsTenant } from "@/lib/panel/staff-auth";
import {
  encodeState,
  newNonce,
  OAUTH_NONCE_COOKIE,
  OAUTH_STATE_TTL_SEC,
  oauthBaseUrl,
  oauthRedirectUri,
  requestOrigin,
} from "@/lib/social/oauth";
import { oauthProvider } from "@/lib/social/oauth-providers";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ platform: string }> };

/**
 * GET ?tenant=<slug> — markanın hesabını bağlamak için platformun izin
 * ekranına yönlendirir. Panelden düz bağlantı olarak açılır.
 */
export async function GET(request: NextRequest, ctx: Ctx) {
  const { platform } = await ctx.params;
  const slug = request.nextUrl.searchParams.get("tenant") ?? "";
  const { session, scope, userId, error } = await requireSocialEditApi();
  if (error || !session) return error;
  // Müşteri hesabının marka sayfası yok: geldiği paneldeki Paylaşımlar'a döner.
  const back = (msg: string) => {
    const url =
      scope === null
        ? new URL(slug ? `/brands/${encodeURIComponent(slug)}` : "/paylasimlar", oauthBaseUrl(request))
        : new URL("/paylasimlar", requestOrigin(request));
    url.searchParams.set("social_error", msg);
    if (scope === null) url.hash = "sosyal-hesaplar";
    return NextResponse.redirect(url);
  };

  const provider = oauthProvider(platform);
  if (!provider) return back("Bu platform için bağlantı desteklenmiyor.");
  // Müşteri hesabı yalnızca TikTok bağlar.
  if (scope !== null && provider.platform !== "tiktok") return back("Bu platform için bağlantı desteklenmiyor.");
  if (!provider.configured()) return back(provider.configHint);

  const tenant = slug ? await prisma.tenant.findUnique({ where: { slug }, select: { id: true } }) : null;
  if (!tenant || !socialScopeAllowsTenant(scope, tenant.id)) return back("Marka bulunamadı.");
  if (!userId) return back("Oturum kullanıcısı bulunamadı.");

  const nonce = newNonce();
  // Marka panelinden başlatıldıysa platform sabit adrese döner, oradan markanın alan adına aktarılır
  // (oturum ve nonce çerezi yalnızca o alan adında).
  const here = resolvePanelHost(request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  const fromTenant = here.kind === "tenant";
  if (fromTenant && here.tenantSlug !== slug) return back("Marka bulunamadı.");
  const state = encodeState({
    t: slug,
    p: provider.platform,
    u: userId,
    n: nonce,
    ...(fromTenant ? { o: "tenant" as const } : {}),
  });
  const res = NextResponse.redirect(
    provider.authorizeUrl({ state, redirectUri: oauthRedirectUri(provider.platform, request) }),
  );
  res.cookies.set(OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/social/oauth",
    maxAge: OAUTH_STATE_TTL_SEC,
  });
  return res;
}
