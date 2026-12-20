import { prisma } from "@/lib/db";
import { addDaysYmd, ymdToUtcDate } from "@/lib/date/tr";
import { ATTENDANCE } from "./plan";
import { elapsedSeconds, listAttendanceStaff } from "./service";

/** openedAt: kişinin yoklamasının kendisine açıldığı an. */
export type AttendanceCell =
  | { state: "acked"; seconds: number; at: string; openedAt: string }
  | { state: "missed" | "pending"; openedAt: string }
  | { state: "waiting" | "skipped" | "none" };

type Person = { id: string; name: string; avatarUrl: string | null };

export type AttendanceDay = {
  /** Günün N. yoklama sütunları; saatler kişiye göre değişir, hücrede yazar. */
  prompts: Array<{ id: string; seq: number }>;
  rows: Array<Person & { cells: AttendanceCell[] }>;
};

export type AttendanceSummaryRow = Person & {
  total: number;
  acked: number;
  missed: number;
  avgSeconds: number | null;
};

const userSelect = { select: { id: true, name: true, email: true, avatarUrl: true } } as const;

function person(u: { id: string; name: string | null; email: string; avatarUrl: string | null }): Person {
  return { id: u.id, name: u.name?.trim() || u.email, avatarUrl: u.avatarUrl };
}

const byName = (a: Person, b: Person) => a.name.localeCompare(b.name, "tr");

export async function loadAttendanceDay(ymd: string, todayYmd: string, now = new Date()): Promise<AttendanceDay> {
  const prompts = await prisma.attendancePrompt.findMany({
    where: { date: ymdToUtcDate(ymd) },
    orderBy: { seq: "asc" },
    include: {
      responses: {
        select: { userId: true, scheduledAt: true, openedAt: true, closesAt: true, ackedAt: true, user: userSelect },
      },
    },
  });

  const people = new Map<string, Person>();
  for (const p of prompts) for (const r of p.responses) people.set(r.userId, person(r.user));
  if (ymd === todayYmd) {
    for (const s of await listAttendanceStaff()) if (s.included) people.set(s.id, person(s));
  }

  return {
    prompts: prompts.map((p) => ({ id: p.id, seq: p.seq })),
    rows: [...people.values()].sort(byName).map((u) => ({
      ...u,
      cells: prompts.map((p): AttendanceCell => {
        const r = p.responses.find((x) => x.userId === u.id);
        if (!r) return { state: "none" };
        // Eski kayıtlarda saatler herkes için ortaktı ve prompt satırındaydı.
        const openedAt = r.openedAt ?? (r.scheduledAt ? null : p.openedAt);
        const closesAt = r.closesAt ?? (r.scheduledAt ? null : p.closesAt);
        if (!openedAt) {
          if (!r.scheduledAt) return { state: "none" };
          return r.scheduledAt.getTime() + ATTENDANCE.lateOpenMin * 60_000 > now.getTime()
            ? { state: "waiting" }
            : { state: "skipped" };
        }
        const opened = openedAt.toISOString();
        if (r.ackedAt) {
          return { state: "acked", seconds: elapsedSeconds(openedAt, r.ackedAt), at: r.ackedAt.toISOString(), openedAt: opened };
        }
        return { state: closesAt && closesAt > now ? "pending" : "missed", openedAt: opened };
      }),
    })),
  };
}

/** Son `days` gün, kişi başına; hâlâ açık ve onaylanmamış yoklama sayılmaz. */
export async function loadAttendanceSummary(todayYmd: string, days: number, now = new Date()): Promise<AttendanceSummaryRow[]> {
  const responses = await prisma.attendanceResponse.findMany({
    where: {
      prompt: { date: { gte: ymdToUtcDate(addDaysYmd(todayYmd, -(days - 1))) } },
      OR: [
        { ackedAt: { not: null } },
        { closesAt: { lte: now } },
        // Eski, ortak saatli kayıtlar.
        { scheduledAt: null, prompt: { closesAt: { lte: now } } },
      ],
    },
    select: {
      userId: true,
      openedAt: true,
      ackedAt: true,
      prompt: { select: { openedAt: true } },
      user: userSelect,
    },
  });

  const acc = new Map<string, { who: Person; total: number; times: number[] }>();
  for (const r of responses) {
    const e = acc.get(r.userId) ?? { who: person(r.user), total: 0, times: [] };
    e.total += 1;
    const openedAt = r.openedAt ?? r.prompt.openedAt;
    if (r.ackedAt && openedAt) e.times.push(elapsedSeconds(openedAt, r.ackedAt));
    acc.set(r.userId, e);
  }
  return [...acc.values()]
    .map(({ who, total, times }) => ({
      ...who,
      total,
      acked: times.length,
      missed: total - times.length,
      avgSeconds: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    }))
    .sort(byName);
}
