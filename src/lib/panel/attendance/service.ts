import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { istanbulYmd, ymdToUtcDate } from "@/lib/date/tr";
import { whatsappEnabled } from "@/lib/panel/notification-settings";
import { templateName, whatsappConfigured } from "@/lib/panel/notify";
import { sendToUsers } from "@/lib/panel/task-notify";
import { formatClock } from "./format";
import { ATTENDANCE, attendanceWindow, isAttendanceDay, planTimes } from "./plan";

const MIN = 60_000;
const PARTICIPANTS_KEY = "attendance.participants";

export type AttendanceStaff = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  included: boolean;
};

async function participantOverrides(): Promise<Record<string, boolean>> {
  const row = await prisma.appSetting.findUnique({
    where: { key: PARTICIPANTS_KEY },
    select: { value: true },
  });
  const v = row?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, boolean>) : {};
}

/** Tüm ekip + yoklamaya dahil mi. Varsayılan: ekip üyeleri dahil, adminler hariç. */
export async function listAttendanceStaff(): Promise<AttendanceStaff[]> {
  const [users, overrides] = await Promise.all([
    prisma.user.findMany({
      where: { role: { in: ["admin", "team"] }, viewOnly: false },
      select: { id: true, name: true, email: true, phone: true, avatarUrl: true, role: true },
      orderBy: [{ name: "asc" }, { email: "asc" }],
    }),
    participantOverrides(),
  ]);
  return users.map((u) => ({
    ...u,
    name: u.name?.trim() || u.email,
    included: overrides[u.id] ?? u.role === "team",
  }));
}

export async function setAttendanceParticipant(userId: string, included: boolean): Promise<void> {
  const value: Prisma.InputJsonValue = { ...(await participantOverrides()), [userId]: included };
  await prisma.appSetting.upsert({
    where: { key: PARTICIPANTS_KEY },
    create: { key: PARTICIPANTS_KEY, value },
    update: { value },
  });
}

/** Aynı gün planının iki süreçte farklı rastgele saatlerle kurulmasını önler. */
const PLAN_LOCK = 593_001;

/**
 * Zamanlayıcı adımı: kişi başına günün planını kurar, saati gelen yoklamaları açar,
 * açılıştan `notifyAfterMin` dakika sonra hâlâ onaylamamış olanlara WhatsApp gönderir.
 */
export async function runAttendanceTick(now = new Date()): Promise<{ opened: number; notified: number }> {
  const ymd = istanbulYmd(now);
  let opened = 0;
  if (isAttendanceDay(ymd)) {
    const { start, end } = attendanceWindow(ymd);
    if (now.getTime() >= start.getTime() - 30 * MIN && now <= end) {
      const date = ymdToUtcDate(ymd);
      await planDay(date, ymd, now);
      opened = await openDue(date, now);
    }
  }
  return { opened, notified: await notifyUnacked(now) };
}

/**
 * Dahil olup bugün planı olmayan herkese kendi rastgele saatlerini verir;
 * listeden çıkarılanların henüz açılmamış yoklamaları silinir.
 */
async function planDay(date: Date, ymd: string, now: Date): Promise<void> {
  const included = (await listAttendanceStaff()).filter((s) => s.included).map((s) => s.id);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${PLAN_LOCK})::text`;
    await tx.attendanceResponse.deleteMany({
      where: { prompt: { date }, openedAt: null, userId: { notIn: included } },
    });
    const planned = new Set(
      (
        await tx.attendanceResponse.findMany({
          where: { prompt: { date }, userId: { in: included } },
          select: { userId: true },
          distinct: ["userId"],
        })
      ).map((r) => r.userId),
    );
    const todo = included.filter((id) => !planned.has(id));
    if (todo.length === 0) return;

    // Sütunlar: günün 1., 2., 3. yoklaması. Kendi saatleri yanıt satırında durur.
    await tx.attendancePrompt.createMany({
      data: Array.from({ length: ATTENDANCE.count }, (_, i) => ({
        date,
        seq: i + 1,
        scheduledAt: attendanceWindow(ymd).start,
      })),
      skipDuplicates: true,
    });
    const slots = await tx.attendancePrompt.findMany({
      where: { date, seq: { lte: ATTENDANCE.count } },
      select: { id: true, seq: true },
    });
    const slotId = new Map(slots.map((s) => [s.seq, s.id]));
    await tx.attendanceResponse.createMany({
      data: todo.flatMap((userId) =>
        planTimes(ymd, now).map((scheduledAt, i) => ({
          promptId: slotId.get(i + 1)!,
          userId,
          scheduledAt,
        })),
      ),
      skipDuplicates: true,
    });
  });
}

/** Saati gelen (en fazla `lateOpenMin` gecikmeyle) kişisel yoklamaları açar. */
async function openDue(date: Date, now: Date): Promise<number> {
  const { count } = await prisma.attendanceResponse.updateMany({
    where: {
      prompt: { date },
      openedAt: null,
      scheduledAt: { lte: now, gte: new Date(now.getTime() - ATTENDANCE.lateOpenMin * MIN) },
    },
    data: { openedAt: now, closesAt: new Date(now.getTime() + ATTENDANCE.responseMin * MIN) },
  });
  return count;
}

/**
 * Açılıştan `notifyAfterMin` dakika sonra hâlâ onaylanmamış yoklamalar için
 * kişiye tek WhatsApp. Panelden hemen onaylayana mesaj gitmez; böylece
 * "onayınızı bekleyen yoklama var" metni her zaman doğrudur.
 * Şablon: `uyari_yoklama` (docs/whatsapp-templates.md). Hiçbir zaman fırlatmaz.
 */
async function notifyUnacked(now: Date): Promise<number> {
  const due = await prisma.attendanceResponse.findMany({
    where: {
      ackedAt: null,
      notifiedAt: null,
      openedAt: { lte: new Date(now.getTime() - ATTENDANCE.notifyAfterMin * MIN) },
      closesAt: { gt: now },
    },
    select: {
      id: true,
      openedAt: true,
      closesAt: true,
      user: { select: { name: true, email: true, phone: true } },
    },
  });
  if (due.length === 0) return 0;

  let send = false;
  try {
    send = whatsappConfigured() && (await whatsappEnabled());
  } catch (err) {
    console.error("[attendance] whatsapp ayarı", err);
  }
  let notified = 0;
  for (const r of due) {
    // Önce sahiplen: birden çok süreç ya da üst üste binen adım aynı mesajı iki kez atmasın.
    const { count } = await prisma.attendanceResponse.updateMany({
      where: { id: r.id, notifiedAt: null, ackedAt: null },
      data: { notifiedAt: now },
    });
    if (count === 0 || !send || !r.openedAt || !r.closesAt) continue;
    try {
      await sendToUsers({
        users: [r.user],
        template: templateName("yoklama"),
        params: [formatClock(r.openedAt), formatClock(r.closesAt)],
        tenantId: null,
        note: `Yoklama ${formatClock(r.openedAt)}`,
      });
      notified += 1;
    } catch (err) {
      console.error("[attendance] whatsapp", err);
    }
  }
  return notified;
}

/** Yalnızca yerelde: dahil olan herkese hemen bir yoklama açar (WhatsApp yine gecikmeli). */
export async function openTestPrompt(now = new Date()): Promise<void> {
  const date = ymdToUtcDate(istanbulYmd(now));
  const people = (await listAttendanceStaff()).filter((s) => s.included);
  const last = await prisma.attendancePrompt.aggregate({ where: { date }, _max: { seq: true } });
  const prompt = await prisma.attendancePrompt.create({
    data: { date, seq: (last._max.seq ?? 0) + 1, scheduledAt: now },
  });
  const closesAt = new Date(now.getTime() + ATTENDANCE.responseMin * MIN);
  await prisma.attendanceResponse.createMany({
    data: people.map((p) => ({ promptId: prompt.id, userId: p.id, scheduledAt: now, openedAt: now, closesAt })),
  });
}

export type ActivePrompt = { responseId: string; openedAt: string; closesAt: string };

/** Kişinin onay bekleyen açık yoklaması; gelecek saatler istemciye hiç gitmez. */
export async function activePromptFor(userId: string, now = new Date()): Promise<ActivePrompt | null> {
  const row = await prisma.attendanceResponse.findFirst({
    where: { userId, ackedAt: null, openedAt: { lte: now }, closesAt: { gt: now } },
    orderBy: { openedAt: "desc" },
    select: { id: true, openedAt: true, closesAt: true },
  });
  if (!row?.openedAt || !row.closesAt) return null;
  return {
    responseId: row.id,
    openedAt: row.openedAt.toISOString(),
    closesAt: row.closesAt.toISOString(),
  };
}

/** Onayı kaydeder; ilk onay geçerlidir. Açılmamış, süresi dolmuş ya da başkasına ait ise false. */
export async function acknowledgePrompt(
  userId: string,
  responseId: string,
  now = new Date(),
): Promise<boolean> {
  await prisma.attendanceResponse.updateMany({
    where: { id: responseId, userId, ackedAt: null, openedAt: { lte: now }, closesAt: { gt: now } },
    data: { ackedAt: now },
  });
  const row = await prisma.attendanceResponse.findFirst({
    where: { id: responseId, userId },
    select: { ackedAt: true },
  });
  return Boolean(row?.ackedAt);
}

export function elapsedSeconds(openedAt: Date, ackedAt: Date): number {
  return Math.max(0, Math.round((ackedAt.getTime() - openedAt.getTime()) / 1000));
}
