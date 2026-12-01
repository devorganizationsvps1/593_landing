import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { isStaffRole } from "@/lib/panel/host";
import { can } from "@/lib/panel/permissions";
import { tiktokCreatorInfo } from "@/lib/social/tiktok";
import { PublishError } from "@/lib/social/types";

export const runtime = "nodejs";

/**
 * GET ?tenantId= — markanın TikTok hesabının paylaşım kuralları (izinli
 * görünürlükler, kapatılmış etkileşimler, en uzun video süresi). Paylaşım
 * penceresi TikTok seçilince çağırır.
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const tenantId = request.nextUrl.searchParams.get("tenantId") ?? "";
  // Ajans (düzenleme yetkili) her marka; marka üyesi yalnızca kendi markası (takvimdeki salt okunur detay).
  const staff = isStaffRole(session.user.role) && can(session.user.role, "brands.edit");
  if (!staff && !session.user.tenantIds.includes(tenantId)) {
    return NextResponse.json({ error: "Bu işlem için yetkiniz yok" }, { status: 403 });
  }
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
