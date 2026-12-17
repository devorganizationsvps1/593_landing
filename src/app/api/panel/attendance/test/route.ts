import { NextResponse } from "next/server";
import { openTestPrompt } from "@/lib/panel/attendance/service";
import { requirePermissionApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** Hemen bir yoklama açar — yalnızca yerel geliştirme, canlıda 404. */
export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const { session, error } = await requirePermissionApi("attendance.manage");
  if (error || !session) return error;
  await openTestPrompt();
  return NextResponse.json({ ok: true });
}
