import { NextResponse, type NextRequest } from "next/server";
import { requirePermissionApi } from "@/lib/panel/staff-auth";
import { loadInventory } from "@/lib/servers/dokploy";
import { siteFavicon } from "@/lib/servers/favicon";

export const runtime = "nodejs";

/**
 * GET ?host=ornek.com — sitenin favicon'u. Yalnızca envanterdeki (Dokploy'da
 * tanımlı) alan adları için çalışır; rastgele adrese istek attırılamaz.
 */
export async function GET(request: NextRequest) {
  const { session, error } = await requirePermissionApi("servers.manage");
  if (error || !session) return error;

  const host = request.nextUrl.searchParams.get("host")?.trim().toLowerCase() ?? "";
  const inv = host ? await loadInventory().catch(() => null) : null;
  const known = inv?.projects.some((p) => p.services.some((s) => s.domains.some((d) => d.host === host)));
  if (!known) return new NextResponse(null, { status: 404 });

  const icon = await siteFavicon(host);
  if (!icon) {
    return new NextResponse(null, { status: 404, headers: { "cache-control": "private, max-age=3600" } });
  }
  return new NextResponse(new Uint8Array(icon.body), {
    headers: {
      "content-type": icon.type,
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
      // Dış kaynaklı SVG doğrudan açılsa da betik çalıştıramasın.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
