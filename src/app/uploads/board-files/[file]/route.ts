import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  BOARD_FILE_DIR,
  BOARD_FILE_PREFIX,
  BOARD_FILE_RE,
  BOARD_FILE_TYPES,
  parseBoardAttachments,
} from "@/lib/panel/board-files";
import { requireStaffApi } from "@/lib/panel/staff-auth";
import { serveUpload } from "@/lib/storage/uploads";

export const runtime = "nodejs";

/** Durum panosu kart dosya ekleri — yalnızca staff görebilir. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ file: string }> },
) {
  const { error } = await requireStaffApi();
  if (error) return error;

  const { file } = await ctx.params;
  const m = BOARD_FILE_RE.exec(file);
  const ext = m?.[3];
  if (!m || !ext || !(ext in BOARD_FILE_TYPES)) {
    return new NextResponse("Not found", { status: 404 });
  }

  // İndirme adı: yüklenen dosyanın özgün adı (kart silindiyse depodaki ad).
  const card = await prisma.boardCard.findUnique({
    where: { id: m[1]! },
    select: { attachments: true },
  });
  const name =
    parseBoardAttachments(card?.attachments).find(
      (a) => a.url === `${BOARD_FILE_PREFIX}${file}`,
    )?.name ?? file;
  // Yalnızca PDF tarayıcıda açılır; diğer türler indirilir.
  const kind = ext === "pdf" ? "inline" : "attachment";
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const disposition = `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;

  return serveUpload(BOARD_FILE_DIR, file, BOARD_FILE_TYPES[ext]!, disposition);
}
