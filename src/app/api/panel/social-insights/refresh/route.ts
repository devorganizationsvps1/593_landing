import { after, NextResponse } from "next/server";
import { requestedInsightBrand } from "@/lib/social-insights/request";
import { claimInsightRefresh, isInsightSyncRunning, syncSocialInsights } from "@/lib/social-insights/sync";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Marka hesaplarını arka planda yeniden okur; durum aynı adresten GET ile sorulur. */
export async function POST(request: Request) {
  const tenant = await requestedInsightBrand(request);
  if (tenant instanceof NextResponse) return tenant;
  const wait = claimInsightRefresh(tenant.id);
  if (wait) return NextResponse.json({ error: `Az önce güncellendi, ${Math.ceil(wait / 60)} dk sonra tekrar deneyin` }, { status: 429 });
  const run = syncSocialInsights({ tenantId: tenant.id });
  after(() => run.catch((err) => console.error("[social-insights] elle güncelleme", err)));
  return NextResponse.json({ ok: true }, { status: 202 });
}

export async function GET(request: Request) {
  const tenant = await requestedInsightBrand(request);
  if (tenant instanceof NextResponse) return tenant;
  return NextResponse.json({ running: isInsightSyncRunning(tenant.id) });
}
