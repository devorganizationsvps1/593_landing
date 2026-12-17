"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import DatePicker from "@/components/panel/ds/DatePicker";
import { PersonAvatar } from "@/components/panel/ds/ListboxVisuals";

const buttonClass =
  "inline-flex min-h-9 items-center rounded-md border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60";

/** Gün seçimi; bugüne bakılırken rapor kendini yeniler. */
export function AttendanceDayNav({
  day,
  today,
  days,
  showTest,
}: {
  day: string;
  today: string;
  days: number;
  /** Yalnızca yerel geliştirme. */
  showTest: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  useEffect(() => {
    if (day !== today) return;
    const id = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(id);
  }, [day, today, router]);

  const go = (d: string) =>
    start(() => router.push(`/yoklama?gun=${d && d < today ? d : today}&aralik=${days}`));

  const openTest = () =>
    start(async () => {
      setError("");
      const res = await fetch("/api/panel/attendance/test", { method: "POST" }).catch(() => null);
      if (!res?.ok) setError("Test yoklaması açılamadı.");
      router.refresh();
    });

  return (
    <>
      {error ? <span className="text-sm text-rose-600">{error}</span> : null}
      {showTest ? (
        <button type="button" className={buttonClass} onClick={openTest} disabled={pending}>
          Test yoklaması aç (yalnızca yerel)
        </button>
      ) : null}
      {day !== today ? (
        <button type="button" className={buttonClass} onClick={() => go(today)} disabled={pending}>
          Bugün
        </button>
      ) : null}
      <DatePicker value={day} onChange={go} required aria-label="Rapor günü" className={buttonClass} />
    </>
  );
}

type Staff = { id: string; name: string; avatarUrl: string | null; included: boolean; hasPhone: boolean };

export function AttendanceParticipants({ staff }: { staff: Staff[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function toggle(s: Staff) {
    setBusyId(s.id);
    setError("");
    const res = await fetch("/api/panel/attendance/participants", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: s.id, included: !s.included }),
    }).catch(() => null);
    if (!res?.ok) setError(`${s.name} güncellenemedi, tekrar deneyin.`);
    router.refresh();
    setBusyId(null);
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      ) : null}
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {staff.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-panel-fg">
              <input
                type="checkbox"
                className="size-4 accent-[#e91825]"
                checked={s.included}
                disabled={busyId !== null}
                onChange={() => void toggle(s)}
              />
              <PersonAvatar id={s.id} name={s.name} avatarUrl={s.avatarUrl} />
              <span className="min-w-0 truncate">{s.name}</span>
              {s.included && !s.hasPhone ? (
                <span className="shrink-0 text-xs text-panel-warn">telefon yok, WhatsApp gitmez</span>
              ) : null}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
