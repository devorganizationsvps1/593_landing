import { NextResponse } from "next/server";
import { loadClientPublishState, requireTenantMemberApi } from "@/lib/panel/client-calendar";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** GET — içeriğin paylaşım detayı (medya, hedefler); yalnızca kendi markası. */
export async function GET(_request: Request, ctx: Ctx) {
  const { tenantId, error } = await requireTenantMemberApi();
  if (error) return error;
  const { id } = await ctx.params;
  const state = await loadClientPublishState(id, tenantId);
  if (!state) return NextResponse.json({ error: "İçerik bulunamadı" }, { status: 404 });
  return NextResponse.json({ state });
}
