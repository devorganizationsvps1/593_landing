import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/panel/permissions";
import { insightsOpenToBrands, insightsOpenToStaff } from "@/lib/social-insights/access";
import { scorePosts } from "@/lib/social-insights/analyze";
import { loadInsights } from "@/lib/social-insights/load";
import { buildMonthPdf } from "@/lib/social-insights/report-pdf";
import { reportMonths } from "@/lib/social-insights/reports";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Aylık özet PDF: `?platform=instagram|youtube&month=YYYY-MM-01`.
 * Marka panelinde marka adresten gelir ve üyelik aranır; ajansta `&brand=slug`.
 */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return fail("Unauthorized", 401);
  const h = await headers();
  const params = new URL(request.url).searchParams;
  const staff = h.get("x-panel-mode") === "staff";
  if (!(staff ? insightsOpenToStaff(session.user.role) : insightsOpenToBrands())) return fail("Bulunamadı", 404);
  const slug = staff ? params.get("brand") : h.get("x-tenant-slug");
  if (!slug) return fail("Marka gerekli", 400);
  const allowed = staff
    ? can(session.user.role, "brands.edit")
    : (await prisma.tenant.count({ where: { slug, id: { in: session.user.tenantIds } } })) > 0;
  if (!allowed) return fail("Forbidden", 403);

  const { brands, sample } = await loadInsights(slug);
  const account = sample ? undefined : brands[0]?.accounts.find((a) => a.platform === params.get("platform"));
  if (!account) return fail("Hesap bulunamadı", 404);
  const now = Date.now();
  const month = params.get("month") ?? "";
  if (!reportMonths(scorePosts(account.platform, account.posts, now), now).includes(month)) return fail("Bu ay için veri yok", 404);
  const pdf = await buildMonthPdf(brands[0]!.name, account, month, now);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${slug}-${account.platform}-${month.slice(0, 7)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
