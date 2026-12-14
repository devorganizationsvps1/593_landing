import { NextResponse, type NextRequest } from "next/server";
import { IntegrationNotConfiguredError } from "@/lib/integrations/tokens";
import { requirePermissionApi, resolveStaffUserId } from "@/lib/panel/staff-auth";
import { listMetaPages, listMetaPagesWithTokens, missingMetaPublishScopes, withoutPageToken } from "@/lib/social/meta";
import { META_PENDING_COOKIE, META_PENDING_EXPIRED, openMetaPending } from "@/lib/social/meta-oauth";
import { PublishError } from "@/lib/social/types";

export const runtime = "nodejs";

/**
 * GET — bağlanabilecek FB sayfaları + bağlı IG hesapları.
 *  - varsayılan: system user'ın yönetebildiği sayfalar;
 *  - `?source=oauth&tenant=<slug>`: az önce yapılan Facebook girişinde izin
 *    verilen sayfalar (bekleyen giriş çerezinden).
 */
export async function GET(request: NextRequest) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;
  const oauth = request.nextUrl.searchParams.get("source") === "oauth";
  try {
    if (oauth) {
      const userId = await resolveStaffUserId(session);
      const userToken = userId
        ? openMetaPending(request.cookies.get(META_PENDING_COOKIE)?.value, {
            tenantSlug: request.nextUrl.searchParams.get("tenant") ?? "",
            userId,
          })
        : null;
      if (!userToken) return NextResponse.json({ error: META_PENDING_EXPIRED }, { status: 410 });
      const [pages, missingScopes] = await Promise.all([
        listMetaPagesWithTokens(userToken),
        missingMetaPublishScopes(userToken),
      ]);
      // Sayfa token'ları istemciye gönderilmez.
      return NextResponse.json({ pages: pages.map(withoutPageToken), missingScopes });
    }
    const [pages, missingScopes] = await Promise.all([listMetaPages(), missingMetaPublishScopes()]);
    return NextResponse.json({ pages, missingScopes });
  } catch (err) {
    const msg =
      err instanceof IntegrationNotConfiguredError || err instanceof PublishError
        ? err.message
        : "Meta sayfaları alınamadı";
    if (!(err instanceof IntegrationNotConfiguredError)) console.error("[meta pages]", err);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
