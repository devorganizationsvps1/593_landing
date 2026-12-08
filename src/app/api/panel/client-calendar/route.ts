import { NextResponse } from "next/server";
import { listClientContentPosts, requireTenantMemberApi } from "@/lib/panel/client-calendar";

export const runtime = "nodejs";

/** En çok ~2 aylık pencere: takvim ızgarası (6 hafta) rahatça sığar. */
const MAX_RANGE_MS = 62 * 86_400_000;

/** GET ?from=ISO&to=ISO — marka panelindeki takvim; marka host'tan gelir. */
export async function GET(request: Request) {
  const { tenantId, error } = await requireTenantMemberApi();
  if (error) return error;
  const url = new URL(request.url);
  const from = new Date(url.searchParams.get("from") ?? "");
  const to = new Date(url.searchParams.get("to") ?? "");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to.getTime() - from.getTime() > MAX_RANGE_MS) {
    return NextResponse.json({ error: "from / to gerekli" }, { status: 400 });
  }
  return NextResponse.json({ posts: await listClientContentPosts({ tenantId, from, to }) });
}
