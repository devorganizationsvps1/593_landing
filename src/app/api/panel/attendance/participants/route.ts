import { NextResponse } from "next/server";
import { audit } from "@/lib/panel/audit";
import { listAttendanceStaff, setAttendanceParticipant } from "@/lib/panel/attendance/service";
import { requirePermissionApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** PUT { userId, included } — kişi yoklamaya dahil mi. Yalnızca admin. */
export async function PUT(request: Request) {
  const { session, error } = await requirePermissionApi("attendance.manage");
  if (error || !session) return error;
  const body = (await request.json().catch(() => null)) as { userId?: unknown; included?: unknown } | null;
  if (typeof body?.userId !== "string" || typeof body.included !== "boolean") {
    return NextResponse.json({ error: "Kişi ve durum gerekli" }, { status: 400 });
  }
  const target = (await listAttendanceStaff()).find((s) => s.id === body.userId);
  if (!target) return NextResponse.json({ error: "Personel bulunamadı" }, { status: 404 });

  await setAttendanceParticipant(target.id, body.included);
  await audit(session, {
    action: "attendance.participant",
    entity: "attendance",
    entityId: target.id,
    summary: `${target.name} yoklama${body.included ? "ya eklendi" : "dan çıkarıldı"}`,
    before: { included: target.included },
    after: { included: body.included },
  });
  return NextResponse.json({ ok: true });
}
