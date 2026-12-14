import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermissionApi, resolveStaffUserId } from "@/lib/panel/staff-auth";
import {
  exchangeMetaCode,
  META_PENDING_COOKIE,
  META_PENDING_PATH,
  META_PENDING_TTL_SEC,
  sealMetaPending,
} from "@/lib/social/meta-oauth";
import { decodeState, OAUTH_NONCE_COOKIE, oauthBaseUrl, oauthRedirectUri } from "@/lib/social/oauth";

export const runtime = "nodejs";

/**
 * Facebook izin ekranından dönüş. Kod uzun ömürlü kullanıcı token'ına çevrilir
 * ve kısa süreli şifreli çerezde bekletilir; hangi sayfanın bağlanacağı marka
 * sayfasında seçilir (`?social_pick=meta`).
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const state = decodeState(params.get("state"), request.cookies.get(OAUTH_NONCE_COOKIE)?.value);

  const finish = (opts: { pending?: string; error?: string }) => {
    const path = state ? `/brands/${encodeURIComponent(state.t)}` : "/paylasimlar";
    const url = new URL(path, oauthBaseUrl(request));
    if (opts.pending) url.searchParams.set("social_pick", "meta");
    if (opts.error) url.searchParams.set("social_error", opts.error);
    url.hash = "sosyal-hesaplar";
    const res = NextResponse.redirect(url);
    res.cookies.set(OAUTH_NONCE_COOKIE, "", { path: "/api/social/oauth", maxAge: 0 });
    if (opts.pending) {
      res.cookies.set(META_PENDING_COOKIE, opts.pending, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: META_PENDING_PATH,
        maxAge: META_PENDING_TTL_SEC,
      });
    }
    return res;
  };

  if (!state || state.p !== "meta") {
    return finish({ error: "Bağlantı isteği geçersiz ya da süresi doldu — tekrar deneyin." });
  }
  const denied = params.get("error");
  if (denied) {
    return finish({
      error:
        denied === "access_denied"
          ? "Facebook izni verilmedi."
          : `Facebook: ${params.get("error_description") || denied}`.slice(0, 300),
    });
  }
  const code = params.get("code");
  if (!code) return finish({ error: "Facebook yetkilendirme kodu dönmedi." });

  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return finish({ error: "Oturum yok ya da yetkiniz yok — panele giriş yapıp tekrar deneyin." });
  const userId = await resolveStaffUserId(session);
  if (!userId || userId !== state.u) return finish({ error: "Bağlantıyı başlatan kullanıcıyla aynı oturum gerekli." });
  const tenant = await prisma.tenant.findUnique({ where: { slug: state.t }, select: { id: true } });
  if (!tenant) return finish({ error: "Marka bulunamadı." });

  try {
    const userToken = await exchangeMetaCode(code, oauthRedirectUri("meta", request));
    return finish({ pending: sealMetaPending({ tenantSlug: state.t, userId, userToken }) });
  } catch (err) {
    console.error("[social-oauth]", JSON.stringify({ platform: "meta", message: (err as Error).message }));
    return finish({ error: `Facebook bağlanamadı: ${(err as Error).message}`.slice(0, 300) });
  }
}
