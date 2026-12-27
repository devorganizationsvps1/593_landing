import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/panel/permissions";
import { insightsOpenToStaff } from "./access";

/** Yalnız ajans; marka `?brand=slug` ile gelir. */
export async function requestedInsightBrand(request: Request): Promise<{ id: string } | NextResponse> {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!insightsOpenToStaff(session.user.role) || !can(session.user.role, "brands.edit")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const slug = new URL(request.url).searchParams.get("brand") ?? "";
  const tenant = await prisma.tenant.findFirst({ where: { slug, visible: true }, select: { id: true } });
  return tenant ?? NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
}
