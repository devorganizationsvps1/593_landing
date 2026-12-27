"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toolChip } from "@/components/panel/ds/buttons";

const POLL_MS = 3000;
const MAX_POLLS = 100;

/** Arka plan işini POST ile başlatır, GET ile bitişini bekler, sonra sayfayı tazeler. */
export default function RefreshButton({ url, label, busyLabel }: { url: string; label: string; busyLabel: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refresh() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(url, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Güncellenemedi");
      let running = true;
      for (let i = 0; running && i < MAX_POLLS; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        const status = await fetch(url, { cache: "no-store" });
        if (status.ok) running = ((await status.json()) as { running: boolean }).running;
      }
      if (running) setMessage("Sürüyor, birazdan sayfayı yenileyin");
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Güncellenemedi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-2">
      <span role="status">{message}</span>
      <button type="button" onClick={refresh} disabled={busy} className={toolChip()}>
        <RefreshCw className={`size-3.5 ${busy ? "motion-safe:animate-spin" : ""}`} aria-hidden /> {busy ? busyLabel : label}
      </button>
    </span>
  );
}
