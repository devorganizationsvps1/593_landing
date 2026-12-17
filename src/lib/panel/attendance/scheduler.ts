import { runAttendanceTick } from "./service";

const INTERVAL_MS = 15_000;

/** Self-host `next start`: sabah yoklaması (ATTENDANCE_DISABLED=true kapatır). */
export function startAttendanceScheduler() {
  const g = globalThis as typeof globalThis & { __593Attendance?: boolean };
  if (g.__593Attendance) return;
  g.__593Attendance = true;
  const tick = () =>
    runAttendanceTick().catch((err) => console.error("[attendance]", err));
  setTimeout(() => void tick(), 10_000);
  setInterval(() => void tick(), INTERVAL_MS);
}
