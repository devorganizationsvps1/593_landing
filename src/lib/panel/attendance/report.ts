import { prisma } from "@/lib/db";
import { addDaysYmd, ymdToUtcDate } from "@/lib/date/tr";
import { ATTENDANCE } from "./plan";
import { elapsedSeconds, listAttendanceStaff } from "./service";

export type AttendanceCell =
  | { state: "acked"; seconds: number; at: string }
  | { state: "missed" | "pending" | "none" };

type Person = { id: string; name: string; avatarUrl: string | null };

export type AttendanceDay = {
  /** openedAt null: "waiting" saati gelmedi, "skipped" sunucu kapalıydı. */
  prompts: Array<{ id: string; seq: number; openedAt: string | null; state: "open" | "closed" | "waiting" | "skipped" }>;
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
    include: { responses: { select: { userId: true, ackedAt: true, user: userSelect } } },
  });

  const people = new Map<string, Person>();
  for (const p of prompts) for (const r of p.responses) people.set(r.userId, person(r.user));
  if (ymd === todayYmd) {
    for (const s of await listAttendanceStaff()) if (s.included) people.set(s.id, person(s));
  }

  return {
    prompts: prompts.map((p) => ({
      id: p.id,
      seq: p.seq,
      openedAt: p.openedAt?.toISOString() ?? null,
      state: p.openedAt
        ? p.closesAt && p.closesAt > now ? "open" : "closed"
        : p.scheduledAt.getTime() + ATTENDANCE.lateOpenMin * 60_000 > now.getTime() ? "waiting" : "skipped",
    })),
    rows: [...people.values()].sort(byName).map((u) => ({
      ...u,
      cells: prompts.map((p): AttendanceCell => {
        const r = p.responses.find((x) => x.userId === u.id);
        if (!r || !p.openedAt) return { state: "none" };
        if (r.ackedAt) {
          return { state: "acked", seconds: elapsedSeconds(p.openedAt, r.ackedAt), at: r.ackedAt.toISOString() };
        }
        return { state: p.closesAt && p.closesAt > now ? "pending" : "missed" };
      }),
    })),
  };
}

/** Son `days` gün, kişi başına; hâlâ açık ve onaylanmamış yoklama sayılmaz. */
export async function loadAttendanceSummary(todayYmd: string, days: number, now = new Date()): Promise<AttendanceSummaryRow[]> {
  const responses = await prisma.attendanceResponse.findMany({
    where: {
      prompt: { date: { gte: ymdToUtcDate(addDaysYmd(todayYmd, -(days - 1))) } },
      OR: [{ ackedAt: { not: null } }, { prompt: { closesAt: { lte: now } } }],
    },
    select: { userId: true, ackedAt: true, prompt: { select: { openedAt: true } }, user: userSelect },
  });

  const acc = new Map<string, { who: Person; total: number; times: number[] }>();
  for (const r of responses) {
    const e = acc.get(r.userId) ?? { who: person(r.user), total: 0, times: [] };
    e.total += 1;
    if (r.ackedAt && r.prompt.openedAt) e.times.push(elapsedSeconds(r.prompt.openedAt, r.ackedAt));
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
