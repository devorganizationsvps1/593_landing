import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermissionApi } from "@/lib/panel/staff-auth";
import { tiktokCreatorInfo } from "@/lib/social/tiktok";
import { PublishError } from "@/lib/social/types";

export const runtime = "nodejs";

/**
 * GET ?tenantId= — markanın TikTok hesabının paylaşım kuralları (izinli
 * görünürlükler, kapatılmış etkileşimler, en uzun video süresi). Paylaşım
 * penceresi TikTok seçilince çağırır.
 */
export async function GET(request: NextRequest) {
  const { error } = await requirePermissionApi("brands.edit");
  if (error) return error;
  const tenantId = request.nextUrl.searchParams.get("tenantId") ?? "";
  const account = tenantId
    ? await prisma.socialAccount.findUnique({ where: { tenantId_platform: { tenantId, platform: "tiktok" } } })
    : null;
  if (!account) return NextResponse.json({ error: "Bu markaya bağlı TikTok hesabı yok" }, { status: 404 });
  try {
    return NextResponse.json({ creator: await tiktokCreatorInfo(account) });
  } catch (err) {
    const msg = err instanceof PublishError ? err.message : "TikTok hesap bilgisi alınamadı";
    if (!(err instanceof PublishError)) console.error("[tiktok creator-info]", err);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
