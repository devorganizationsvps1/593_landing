import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import { requirePermissionApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** POST — staff kullanıcının şifresini sıfırla (yalnızca admin). */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { session, error } = await requirePermissionApi("users.manage");
  if (error || !session) return error;

  let body: { password?: unknown } | null;
  try {
    body = (await request.json()) as { password?: unknown } | null;
  } catch {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }

  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Şifre en az 8 karakter olmalı" },
      { status: 400 },
    );
  }
  // bcrypt 72 bayttan sonrasını yok sayar.
  if (Buffer.byteLength(password, "utf8") > 72) {
    return NextResponse.json({ error: "Şifre çok uzun" }, { status: 400 });
  }

  const { id } = await ctx.params;
  const user = await prisma.user.findFirst({
    where: { id, role: { in: ["admin", "team"] } },
    select: { id: true, email: true },
  });
  if (!user) {
    return NextResponse.json({ error: "Kullanıcı bulunamadı" }, { status: 404 });
  }

  await prisma.user.update({
    where: { id: user.id },
    // Düz metin kopya tutulmaz; eskisi de silinir.
    data: { passwordHash: await bcrypt.hash(password, 10), passwordPlain: null },
  });
  await audit(session, {
    action: "user.password_reset",
    entity: "user",
    entityId: user.id,
    summary: `${user.email} şifresi sıfırlandı`,
  });
  return NextResponse.json({ ok: true });
}
