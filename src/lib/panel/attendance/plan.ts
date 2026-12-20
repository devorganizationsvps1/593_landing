/** Yoklama kuralları ve saf hesaplar (DB yok). Türkiye UTC+3 sabit. */
import { ymdToUtcDate } from "@/lib/date/tr";
import { isPublicHoliday } from "@/lib/date/special-days";

export const ATTENDANCE = {
  start: "09:00",
  end: "10:30",
  count: 3,
  /** Pencere açıldıktan sonra onay için tanınan süre. */
  responseMin: 15,
  /** İki yoklama arası en az süre; responseMin'den büyük olmalı ki pencereler çakışmasın. */
  minGapMin: 20,
  /** Sunucu o anda kapalıysa bu kadar gecikmeyle hâlâ açılır, sonrası "açılmadı". */
  lateOpenMin: 5,
  /** Açıldıktan bu kadar sonra hâlâ onaylamayana WhatsApp gider; panelde hemen onaylayana gitmez. */
  notifyAfterMin: 3,
} as const;

const MIN = 60_000;

export function attendanceWindow(ymd: string): { start: Date; end: Date } {
  return {
    start: new Date(`${ymd}T${ATTENDANCE.start}:00+03:00`),
    end: new Date(`${ymd}T${ATTENDANCE.end}:00+03:00`),
  };
}

/** Hafta içi ve resmî tatil değil. */
export function isAttendanceDay(ymd: string): boolean {
  const dow = ymdToUtcDate(ymd).getUTCDay();
  return dow !== 0 && dow !== 6 && !isPublicHoliday(ymd);
}

/**
 * Bir kişinin günlük rastgele saatleri (her kişi için ayrı çağrılır). Son yoklamanın onay süresi de 10:30'dan önce biter.
 * Plan pencere başladıktan sonra kuruluyorsa (sunucu geç açıldı) yalnızca
 * kalan süreye sığan sayıda yoklama döner.
 */
export function planTimes(
  ymd: string,
  now: Date,
  random: () => number = Math.random,
): Date[] {
  const { start, end } = attendanceWindow(ymd);
  const from = Math.max(start.getTime(), now.getTime());
  const span = end.getTime() - ATTENDANCE.responseMin * MIN - from;
  if (span < 0) return [];
  const gap = ATTENDANCE.minGapMin * MIN;
  const count = Math.min(ATTENDANCE.count, Math.floor(span / gap) + 1);
  const slack = span - (count - 1) * gap;
  return Array.from({ length: count }, () => random() * slack)
    .sort((a, b) => a - b)
    .map((offset, i) => new Date(Math.floor(from + offset + i * gap)));
}

/** İstemcinin bir sonraki sorguya kadar bekleyeceği süre. */
export function nextPollMs(ymd: string, now: Date): number {
  const idle = 5 * MIN;
  if (!isAttendanceDay(ymd)) return idle;
  const { start, end } = attendanceWindow(ymd);
  if (now > end) return idle;
  if (now >= start) return 15_000;
  return Math.max(1_000, Math.min(idle, start.getTime() - now.getTime()));
}
