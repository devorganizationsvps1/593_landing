import { NextResponse } from "next/server";
import { addDaysYmd } from "@/lib/date/tr";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { prisma } from "@/lib/db";
import { fetchGa4AiVisits } from "@/lib/integrations/google/ga4";
import { useMockPanelData as isMockPanelData } from "@/lib/integrations/tokens";
import { AI_VISIT_DAYS, mockAiVisitRows, type AiVisitRows } from "@/lib/panel/ai-visits";
import { requireStaffApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; rows: AiVisitRows }>();

/** GET ?days=7|28|90 — yapay zekadan gelen ziyaretlerin yolu (yalnız ekip). */
export async function GET(request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { session, error } = await requireStaffApi();
  if (error || !session) return error ?? NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const days = Number(new URL(request.url).searchParams.get("days") ?? 28);
  if (!AI_VISIT_DAYS.some((d) => d === days)) return NextResponse.json({ error: "Geçersiz dönem" }, { status: 400 });

  const { slug } = await ctx.params;
  const tenant = await prisma.tenant.findUnique({
    where: { slug: decodeURIComponent(slug).trim().toLowerCase() },
    select: { slug: true, disabledIntegrations: true, mapping: { select: { ga4PropertyId: true } } },
  });
  if (!tenant) return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
  const propertyId = tenant.disabledIntegrations.includes("ga4") ? null : tenant.mapping?.ga4PropertyId;
  const today = await getIstanbulTodayYmd();
  const from = addDaysYmd(today, -(days - 1));
  const reply = (rows: AiVisitRows | null) =>
    NextResponse.json({ from, to: today, rows }, { headers: { "Cache-Control": "no-store" } });

  if (!propertyId) return reply(null);
  if (isMockPanelData()) return reply(mockAiVisitRows(today));

  const key = `${propertyId}|${from}|${today}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return reply(hit.rows);
  try {
    const rows = await fetchGa4AiVisits({ propertyId, from, to: today });
    for (const [k, v] of cache) if (Date.now() - v.at >= TTL_MS) cache.delete(k);
    cache.set(key, { at: Date.now(), rows });
    return reply(rows);
  } catch (err) {
    console.error("[geo ziyaretler]", tenant.slug, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "GA4 verisi okunamadı" }, { status: 502 });
  }
}
