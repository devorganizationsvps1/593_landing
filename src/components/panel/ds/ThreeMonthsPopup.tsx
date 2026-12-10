"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Moon, X } from "lucide-react";
import { threeMonthsNear } from "@/lib/date/special-days";

const STORAGE_PREFIX = "uc-aylar-popup:";

function istanbulToday(): string {
  // en-CA → YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

function formatDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}

type State = { days: Array<{ name: string; date: string }> | null; storageKey: string };

function initialState(): State {
  const list = threeMonthsNear(istanbulToday());
  if (!list?.length) return { days: null, storageKey: "" };
  const storageKey = STORAGE_PREFIX + list[0]!.date;
  try {
    if (localStorage.getItem(storageKey)) return { days: null, storageKey };
  } catch {
    /* gizli pencere vb. — yine de göster */
  }
  return { days: list, storageKey };
}

/**
 * Ajans panelinde Üç Ayların başlangıcından birkaç gün önce / sonra bir kez
 * açılan hatırlatma penceresi. Kapatılınca o dönem için bir daha açılmaz.
 */
export default function ThreeMonthsPopup() {
  // Yalnızca istemcide yüklenir (PanelShell'de ssr: false), ilk durum doğrudan hesaplanır.
  const [{ days, storageKey }, setState] = useState(initialState);

  useEffect(() => {
    if (!days) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  function close() {
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      /* yok say */
    }
    setState({ days: null, storageKey });
  }

  if (!days) return null;
  const start = days[0]!;
  const today = istanbulToday();
  const lead =
    start.date === today
      ? "Üç Aylar bugün başlıyor"
      : start.date > today
        ? "Üç Aylar yaklaşıyor"
        : "Üç Aylar başladı";

  // Başlık çubuğu (backdrop-blur) fixed konumu bozduğundan doğrudan body'ye çizilir.
  return createPortal(
    <div
      className="fixed inset-0 z-[900] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="uc-aylar-title"
        className="relative max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-xl"
      >
        <div className="bg-gradient-to-br from-emerald-700 to-emerald-900 px-5 pb-5 pt-6 text-white">
          <button
            type="button"
            onClick={close}
            className="absolute right-3 top-3 rounded-full p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Kapat</span>
          </button>
          <Moon className="size-7 text-emerald-100" aria-hidden />
          <h2 id="uc-aylar-title" className="mt-3 text-lg font-semibold">
            {lead}
          </h2>
          <p className="mt-1 text-sm text-emerald-50/90">
            Recep, Şaban ve Ramazan aylarından oluşan Üç Aylar hayırlı olsun.
          </p>
        </div>

        <ol className="divide-y divide-zinc-100 px-5 py-2">
          {days.map((d) => (
            <li key={d.name} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="font-medium text-zinc-900">
                {d.name.replace(" 1. Gün", "")}
              </span>
              <span className="shrink-0 text-right text-zinc-500">{formatDay(d.date)}</span>
            </li>
          ))}
        </ol>

        <div className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-4">
          <button
            type="button"
            onClick={close}
            autoFocus
            className="inline-flex h-9 items-center rounded-full bg-[#141111] px-4 text-sm font-semibold text-white transition hover:bg-[#e91825]"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
