/**
 * Durum panosu kartlarındaki dosya ekleri (PDF, Office belgeleri…).
 * Saf modül — istemci ve sunucu ortak kullanır; sunucu-özel import eklemeyin
 * (depolama `board-file-store.ts` içinde).
 */

export type BoardAttachment = {
  /** `/uploads/board-files/{cardId}-{rand}.{ext}` */
  url: string;
  /** Yüklenen dosyanın özgün adı. */
  name: string;
  size: number;
  mime: string;
};

export const BOARD_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const BOARD_FILE_MAX_PER_CARD = 20;

/** Uzantı → sunulacak içerik türü. Listede olmayan uzantı yüklenemez. */
export const BOARD_FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv; charset=utf-8",
  txt: "text/plain; charset=utf-8",
};

export const BOARD_FILE_ACCEPT = Object.keys(BOARD_FILE_TYPES)
  .map((e) => `.${e}`)
  .join(",");

export const BOARD_FILE_TYPES_LABEL = "PDF, Word, Excel, PowerPoint, CSV veya TXT";

/** `{cardId}-{rand}.{ext}` — kart id'si cuid, rand hex. */
export const BOARD_FILE_RE = /^([a-z0-9]+)-([a-f0-9]+)\.([a-z0-9]+)$/;

export const BOARD_FILE_DIR = "board-files";
export const BOARD_FILE_PREFIX = `/uploads/${BOARD_FILE_DIR}/`;

/** Dosya adının (küçük harf) uzantısı; izinli değilse null. */
export function boardFileExt(name: string): string | null {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  const ext = m?.[1]?.toLowerCase();
  return ext && ext in BOARD_FILE_TYPES ? ext : null;
}

/** `/uploads/board-files/x.pdf` → `x.pdf` (geçersizse null). */
export function boardFileFromUrl(url: string): string | null {
  if (!url.startsWith(BOARD_FILE_PREFIX)) return null;
  const file = url.slice(BOARD_FILE_PREFIX.length);
  const m = BOARD_FILE_RE.exec(file);
  return m && m[3]! in BOARD_FILE_TYPES ? file : null;
}

/** Veritabanındaki / yanıttaki serbest JSON'dan güvenli ek listesi. */
export function parseBoardAttachments(v: unknown): BoardAttachment[] {
  if (!Array.isArray(v)) return [];
  const out: BoardAttachment[] = [];
  for (const item of v) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.url !== "string" || !boardFileFromUrl(o.url)) continue;
    out.push({
      url: o.url,
      name: typeof o.name === "string" && o.name.trim() ? o.name : "dosya",
      size: typeof o.size === "number" && o.size >= 0 ? o.size : 0,
      mime: typeof o.mime === "string" ? o.mime : "application/octet-stream",
    });
  }
  return out;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
