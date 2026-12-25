import { NextResponse } from "next/server";
import { fillTopCreatives } from "@/lib/panel/creative-archive";
import { requireStaffApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";
export const maxDuration = 120;

/** En iyi kreatiflerin eksik görsellerini Meta'dan okuyup saklar (Meta'ya yazmaz). */
export async function POST(request: Request) {
  const { error } = await requireStaffApi();
  if (error) return error;

  const body = (await request.json().catch(() => null)) as { brand?: unknown } | null;
  if (typeof body?.brand !== "string" || !body.brand) {
    return NextResponse.json({ error: "Marka eksik" }, { status: 400 });
  }
  try {
    const result = await fillTopCreatives(body.brand);
    return NextResponse.json(result ?? { top: 0, added: 0, missing: [] });
  } catch (err) {
    console.error("[creative-images/fill]", err);
    return NextResponse.json({ error: "Görseller alınamadı" }, { status: 502 });
  }
}
