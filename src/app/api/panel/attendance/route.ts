import { NextResponse } from "next/server";
import { istanbulYmd } from "@/lib/date/tr";
import { nextPollMs } from "@/lib/panel/attendance/plan";
import { acknowledgePrompt, activePromptFor } from "@/lib/panel/attendance/service";
import { requireStaffApi, resolveStaffUserId } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** Oturum sahibinin onay bekleyen yoklaması. */
export async function GET() {
  const { session, error } = await requireStaffApi();
  if (error || !session) return error;
  const userId = await resolveStaffUserId(session);
  const now = new Date();
  return NextResponse.json({
    prompt: userId ? await activePromptFor(userId, now) : null,
    nextPollMs: process.env.NODE_ENV === "production" ? nextPollMs(istanbulYmd(now), now) : 5_000,
  });
}

/** POST { responseId } — kişi yalnızca kendi yoklamasını onaylar. */
export async function POST(request: Request) {
  const { session, error } = await requireStaffApi();
  if (error || !session) return error;
  const body = (await request.json().catch(() => null)) as { responseId?: unknown } | null;
  if (typeof body?.responseId !== "string" || !body.responseId) {
    return NextResponse.json({ error: "responseId gerekli" }, { status: 400 });
  }
  const userId = await resolveStaffUserId(session);
  const acked = userId ? await acknowledgePrompt(userId, body.responseId) : false;
  if (!acked) {
    return NextResponse.json({ error: "Bu yoklamanın süresi doldu." }, { status: 410 });
  }
  return NextResponse.json({ ok: true });
}
