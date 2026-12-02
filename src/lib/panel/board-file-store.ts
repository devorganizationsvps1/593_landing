import { randomBytes } from "node:crypto";
import {
  BOARD_FILE_DIR,
  BOARD_FILE_PREFIX,
  BOARD_FILE_TYPES,
  BOARD_FILE_TYPES_LABEL,
  boardFileExt,
  boardFileFromUrl,
  type BoardAttachment,
} from "@/lib/panel/board-files";
import { deleteUpload, saveUpload } from "@/lib/storage/uploads";

const startsWith = (buf: Buffer, bytes: number[]) =>
  buf.length >= bytes.length && bytes.every((b, i) => buf[i] === b);

/** Uzantı ile içerik uyuşuyor mu (yanlış adlandırılmış / zararlı dosyayı eler). */
function contentMatches(ext: string, buf: Buffer): boolean {
  switch (ext) {
    case "pdf":
      // Başlık dosyanın ilk 1024 baytında olabilir.
      return buf.subarray(0, 1024).includes("%PDF-");
    case "docx":
    case "xlsx":
    case "pptx":
      return startsWith(buf, [0x50, 0x4b, 0x03, 0x04]);
    case "doc":
    case "xls":
    case "ppt":
      return startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    default:
      // Düz metin: ikili içerik olmamalı.
      return !buf.subarray(0, 8192).includes(0);
  }
}

/** Görünen ad: yol ayırıcı ve kontrol karakterleri atılır, 120 karakterle sınırlanır. */
function cleanName(name: string, ext: string): string {
  const base = name
    .replace(/[\u0000-\u001f\u007f/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return `dosya.${ext}`;
  if (base.length <= 120) return base;
  return `${base.slice(0, 120 - ext.length - 1).trim()}.${ext}`;
}

/** Dosyayı doğrulayıp depolar; geçersizse Türkçe açıklamalı hata fırlatır. */
export async function saveBoardFile(
  cardId: string,
  originalName: string,
  buffer: Buffer,
): Promise<BoardAttachment> {
  const ext = boardFileExt(originalName);
  if (!ext) throw new Error(`${BOARD_FILE_TYPES_LABEL} yükleyin`);
  if (!contentMatches(ext, buffer)) {
    throw new Error(`Dosya içeriği .${ext} uzantısıyla uyuşmuyor`);
  }
  const mime = BOARD_FILE_TYPES[ext]!;
  const file = `${cardId}-${randomBytes(6).toString("hex")}.${ext}`;
  await saveUpload(BOARD_FILE_DIR, file, buffer, mime);
  return {
    url: `${BOARD_FILE_PREFIX}${file}`,
    name: cleanName(originalName, ext),
    size: buffer.byteLength,
    mime,
  };
}

export async function deleteBoardFiles(urls: string[]): Promise<void> {
  for (const url of urls) {
    const file = boardFileFromUrl(url);
    if (file) await deleteUpload(BOARD_FILE_DIR, file);
  }
}
