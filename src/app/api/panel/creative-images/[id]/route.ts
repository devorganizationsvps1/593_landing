import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** Saklanan Meta kreatif görseli — yalnızca ajans personeli görebilir. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireStaffApi();
  if (error) return error;

  const { id } = await ctx.params;
  const row = await prisma.metaCreativeImage.findUnique({
    where: { id },
    select: { data: true },
  });
  if (!row) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(row.data, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
