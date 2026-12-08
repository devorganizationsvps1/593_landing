import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { boardCardInclude, serializeBoardCard } from "@/lib/panel/board";
import { deleteBoardFiles, saveBoardFile } from "@/lib/panel/board-file-store";
import {
  BOARD_FILE_MAX_BYTES,
  BOARD_FILE_MAX_PER_CARD,
  BOARD_FILE_TYPES_LABEL,
  boardFileExt,
  parseBoardAttachments,
  type BoardAttachment,
} from "@/lib/panel/board-files";
import { requireStaffApi, resolveStaffUserId } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";
export const maxDuration = 60;

function isUploadBlob(value: FormDataEntryValue | null): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function" &&
    typeof (value as File).size === "number"
  );
}

async function cardResponse(id: string) {
  const card = await prisma.boardCard.findUnique({
    where: { id },
    include: boardCardInclude,
  });
  return NextResponse.json({ card: card ? serializeBoardCard(card) : null });
}

/**
 * Ek listesini satır kilidiyle günceller: aynı karta art arda gelen yüklemeler
 * birbirinin ekini ezmesin (liste tek JSON alanında duruyor).
 */
async function updateAttachments(
  cardId: string,
  actorId: string | null,
  message: string,
  change: (current: BoardAttachment[]) => BoardAttachment[] | null,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "BoardCard" WHERE id = ${cardId} FOR UPDATE`;
    const row = await tx.boardCard.findUnique({
      where: { id: cardId },
      select: { attachments: true },
    });
    if (!row) return false;
    const next = change(parseBoardAttachments(row.attachments));
    if (!next) return false;
    await tx.boardCard.update({
      where: { id: cardId },
      data: { attachments: next as unknown as Prisma.InputJsonValue },
    });
    await tx.boardCardActivity.create({
      data: { cardId, actorId, type: "file", message },
    });
    return true;
  });
}

/** POST — karta dosya ekle (multipart `file`). */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { session, error } = await requireStaffApi();
  if (error || !session) return error;

  const { id } = await ctx.params;
  const existing = await prisma.boardCard.findUnique({
    where: { id },
    select: { id: true, attachments: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Kart bulunamadı" }, { status: 404 });
  }
  const tooMany = NextResponse.json(
    { error: `Bir karta en fazla ${BOARD_FILE_MAX_PER_CARD} dosya eklenebilir` },
    { status: 400 },
  );
  if (parseBoardAttachments(existing.attachments).length >= BOARD_FILE_MAX_PER_CARD) {
    return tooMany;
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Form verisi gerekli" }, { status: 400 });
  }

  const file = form.get("file");
  if (!isUploadBlob(file) || file.size === 0) {
    return NextResponse.json({ error: "Dosya seçin" }, { status: 400 });
  }
  if (file.size > BOARD_FILE_MAX_BYTES) {
    return NextResponse.json(
      { error: `Dosya en fazla ${BOARD_FILE_MAX_BYTES / (1024 * 1024)} MB olabilir` },
      { status: 400 },
    );
  }
  if (!boardFileExt(file.name)) {
    return NextResponse.json(
      { error: `${BOARD_FILE_TYPES_LABEL} yükleyin` },
      { status: 400 },
    );
  }

  let attachment: BoardAttachment;
  try {
    attachment = await saveBoardFile(id, file.name, Buffer.from(await file.arrayBuffer()));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const actorId = await resolveStaffUserId(session);
  const saved = await updateAttachments(
    id,
    actorId,
    `Dosya eklendi: ${attachment.name}`,
    (current) =>
      current.length >= BOARD_FILE_MAX_PER_CARD ? null : [...current, attachment],
  ).catch(async (err) => {
    await deleteBoardFiles([attachment.url]).catch(() => {});
    throw err;
  });
  if (!saved) {
    // Kart bu arada silinmiş ya da sınır dolmuş: depoda sahipsiz dosya kalmasın.
    await deleteBoardFiles([attachment.url]).catch(() => {});
    return tooMany;
  }

  return cardResponse(id);
}

/** DELETE ?url=… — dosyayı kaldır. */
export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { session, error } = await requireStaffApi();
  if (error || !session) return error;

  const { id } = await ctx.params;
  const url = new URL(request.url).searchParams.get("url") ?? "";
  const existing = await prisma.boardCard.findUnique({
    where: { id },
    select: { attachments: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Kart bulunamadı" }, { status: 404 });
  }
  const target = parseBoardAttachments(existing.attachments).find((a) => a.url === url);
  if (!target) {
    return NextResponse.json({ error: "Dosya bulunamadı" }, { status: 404 });
  }

  const actorId = await resolveStaffUserId(session);
  const removed = await updateAttachments(
    id,
    actorId,
    `Dosya kaldırıldı: ${target.name}`,
    (current) =>
      current.some((a) => a.url === url) ? current.filter((a) => a.url !== url) : null,
  );
  if (removed) await deleteBoardFiles([url]);

  return cardResponse(id);
}
