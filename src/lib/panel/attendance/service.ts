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

/**
 * Zamanlayıcı adımı: günün planını kurar, saati gelen yoklamayı açar.
 * Birden çok süreç aynı anda çalışsa da plan (date, seq) tekilliğiyle,
 * açılış koşullu güncellemeyle tek kez olur.
 */
export async function runAttendanceTick(now = new Date()): Promise<{ opened: number }> {
  const ymd = istanbulYmd(now);
  if (!isAttendanceDay(ymd)) return { opened: 0 };
  const { start, end } = attendanceWindow(ymd);
  if (now.getTime() < start.getTime() - 30 * MIN || now > end) return { opened: 0 };

  const date = ymdToUtcDate(ymd);
  if ((await prisma.attendancePrompt.count({ where: { date } })) === 0) {
    await prisma.attendancePrompt.createMany({
      data: planTimes(ymd, now).map((scheduledAt, i) => ({ date, seq: i + 1, scheduledAt })),
      skipDuplicates: true,
    });
  }

  const due = await prisma.attendancePrompt.findMany({
    where: {
      date,
      openedAt: null,
      scheduledAt: { lte: now, gte: new Date(now.getTime() - ATTENDANCE.lateOpenMin * MIN) },
    },
    select: { id: true },
  });
  let opened = 0;
  for (const p of due) if (await openPrompt(p.id, now)) opened += 1;
  return { opened };
}

async function openPrompt(promptId: string, now: Date): Promise<boolean> {
  const people = (await listAttendanceStaff()).filter((s) => s.included);
  const closesAt = new Date(now.getTime() + ATTENDANCE.responseMin * MIN);
  const claimed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.attendancePrompt.updateMany({
      where: { id: promptId, openedAt: null },
      data: { openedAt: now, closesAt },
    });
    if (count === 0) return false;
    await tx.attendanceResponse.createMany({
      data: people.map((p) => ({ promptId, userId: p.id })),
    });
    return true;
  });
  if (claimed) await notifyPromptOpened(people, now, closesAt);
  return claimed;
}

/** Şablon: `uyari_yoklama` (docs/whatsapp-templates.md). Hiçbir zaman fırlatmaz. */
async function notifyPromptOpened(people: AttendanceStaff[], openedAt: Date, closesAt: Date) {
  try {
    if (!whatsappConfigured() || !(await whatsappEnabled())) return;
    await sendToUsers({
      users: people,
      template: templateName("yoklama"),
      params: [formatClock(openedAt), formatClock(closesAt)],
      tenantId: null,
      note: `Yoklama ${formatClock(openedAt)}`,
    });
  } catch (err) {
    console.error("[attendance] whatsapp", err);
  }
}

/** Yalnızca yerelde: hemen bir yoklama açar. */
export async function openTestPrompt(now = new Date()): Promise<void> {
  const date = ymdToUtcDate(istanbulYmd(now));
  const last = await prisma.attendancePrompt.aggregate({ where: { date }, _max: { seq: true } });
  const prompt = await prisma.attendancePrompt.create({
    data: { date, seq: (last._max.seq ?? 0) + 1, scheduledAt: now },
  });
  await openPrompt(prompt.id, now);
}

export type ActivePrompt = { responseId: string; openedAt: string; closesAt: string };

/** Kişinin onay bekleyen açık yoklaması; gelecek saatler istemciye hiç gitmez. */
export async function activePromptFor(userId: string, now = new Date()): Promise<ActivePrompt | null> {
  const row = await prisma.attendanceResponse.findFirst({
    where: { userId, ackedAt: null, prompt: { openedAt: { lte: now }, closesAt: { gt: now } } },
    orderBy: { prompt: { openedAt: "desc" } },
    select: { id: true, prompt: { select: { openedAt: true, closesAt: true } } },
  });
  if (!row?.prompt.openedAt || !row.prompt.closesAt) return null;
  return {
    responseId: row.id,
    openedAt: row.prompt.openedAt.toISOString(),
    closesAt: row.prompt.closesAt.toISOString(),
  };
}

/** Onayı kaydeder; ilk onay geçerlidir. Süresi dolmuş / başkasına ait ise false. */
export async function acknowledgePrompt(
  userId: string,
  responseId: string,
  now = new Date(),
): Promise<boolean> {
  await prisma.attendanceResponse.updateMany({
    where: { id: responseId, userId, ackedAt: null, prompt: { closesAt: { gt: now } } },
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
