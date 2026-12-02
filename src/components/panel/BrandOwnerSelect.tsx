"use client";

import FilterListbox from "@/components/panel/ds/FilterListbox";
import { PersonAvatar } from "@/components/panel/ds/ListboxVisuals";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export type StaffOption = { id: string; label: string; avatarUrl?: string | null };

/** Marka sorumlusu — ajans içi tek kişi (tablo filtresi + bildirim alıcısı). */
export default function BrandOwnerSelect({
  tenantSlug,
  ownerId,
  staff,
  disabled = false,
}: {
  tenantSlug: string;
  ownerId: string | null;
  staff: StaffOption[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(ownerId ?? "");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function save(next: string) {
    const prev = value;
    setValue(next);
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/panel/tenant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantSlug, ownerId: next || null }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setValue(prev);
        setError(json.error || "Kaydedilemedi");
        return;
      }
      startTransition(() => router.refresh());
    } catch (err) {
      setValue(prev);
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
      Sorumlu
      <FilterListbox
        variant="field"
        label="Sorumlu"
        emptyLabel="Atanmadı"
        value={value}
        disabled={disabled || saving || refreshing}
        onChange={(v) => void save(v)}
        className="min-h-7 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800"
        options={staff.map((s) => ({
          value: s.id,
          label: s.label,
          leading: <PersonAvatar id={s.id} name={s.label} avatarUrl={s.avatarUrl} />,
        }))}
      />
      {error ? <span className="text-rose-600">{error}</span> : null}
    </label>
  );
}
