"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatClock } from "@/lib/panel/attendance/format";
import type { ActivePrompt } from "@/lib/panel/attendance/service";

const URL = "/api/panel/attendance";
const RETRY_MS = 30_000;
const DONE_MS = 2_500;

/**
 * Sabah yoklaması penceresi. Onaylanana ya da süresi dolana kadar kapanmaz;
 * yanlışlıkla Enter/boşlukla onaylanmasın diye odak düğmeye değil pencereye gider.
 */
export default function AttendancePopup() {
  const [prompt, setPrompt] = useState<ActivePrompt | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const load = async () => {
      window.clearTimeout(timer);
      let wait = RETRY_MS;
      try {
        const res = await fetch(URL, { cache: "no-store" });
        // Görüntüleyici hesap ya da kapanmış oturum: sormayı bırak.
        if (res.status === 401 || res.status === 403) return;
        if (res.ok) {
          const d = (await res.json()) as { prompt: ActivePrompt | null; nextPollMs: number };
          wait = d.nextPollMs;
          if (alive) {
            setPrompt((cur) => (cur?.responseId === d.prompt?.responseId ? cur : d.prompt));
          }
        }
      } catch {
        // Ağ hatası: bir sonraki denemede.
      }
      if (alive) {
        window.clearTimeout(timer);
        timer = window.setTimeout(load, wait);
      }
    };

    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const responseId = prompt?.responseId;
  useEffect(() => {
    if (responseId) dialogRef.current?.focus();
  }, [responseId]);

  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => setDone(false), DONE_MS);
    return () => window.clearTimeout(id);
  }, [done]);

  const confirm = useCallback(async () => {
    if (!responseId) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(d.error ?? "Onay kaydedilemedi, tekrar deneyin.");
        return;
      }
      setPrompt(null);
      setDone(true);
    } catch {
      setError("Bağlantı kurulamadı, tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }, [responseId]);

  if (!prompt && !done) return null;

  // Başlık çubuğu (backdrop-blur) fixed konumu bozduğundan doğrudan body'ye çizilir.
  return createPortal(
    <div className="fixed inset-0 z-[950] flex items-center justify-center bg-black/50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="yoklama-title"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          e.preventDefault();
          buttonRef.current?.focus();
        }}
        className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl outline-none"
      >
        {prompt ? (
          <>
            <h2 id="yoklama-title" className="text-lg font-semibold text-zinc-900">
              Yoklama
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600">
              Saat {formatClock(prompt.openedAt)} yoklaması açıldı. Çalışmaya başladığınızı saat{" "}
              {formatClock(prompt.closesAt)} olmadan onaylayın.
            </p>
            {error ? (
              <p role="alert" className="mt-3 text-sm font-medium text-rose-600">
                {error}
              </p>
            ) : null}
            <button
              ref={buttonRef}
              type="button"
              onClick={confirm}
              disabled={busy}
              className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-full bg-[#141111] px-4 text-sm font-semibold text-white transition hover:bg-[#e91825] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e91825] disabled:opacity-60"
            >
              {busy ? "Kaydediliyor…" : "Buradayım"}
            </button>
          </>
        ) : (
          <div role="status">
            <h2 id="yoklama-title" className="text-lg font-semibold text-zinc-900">
              Teşekkürler
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600">
              Yoklamanız alındı, iyi çalışmalar.
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
