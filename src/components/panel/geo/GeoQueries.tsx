"use client";

import { useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { btnGhost, btnSecondary, toolChip } from "@/components/panel/ds/buttons";
import { StatusTag } from "@/components/panel/geo/shared";
import { formatNumber, formatRate } from "@/lib/panel/format";
import { GEO_STATUS, type GeoQuestionStatus, type GeoStatus } from "@/lib/panel/geo-queries";
import { GEO_PLATFORMS, monthLabel } from "@/lib/panel/geo-visibility";

/** Takipteki sorgular: durum, platform sonuçları, rakipler ve geçmiş. */
export default function GeoQueries({
  rows,
  canEdit,
  pending,
  onMeasure,
  onDiscover,
  onRemove,
}: {
  rows: GeoQuestionStatus[];
  canEdit: boolean;
  pending: boolean;
  onRemove: (id: string) => void;
  onMeasure: () => void;
  onDiscover: () => void;
}) {
  const [filter, setFilter] = useState<GeoStatus | "all">("all");
  const [open, setOpen] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <EmptyState
        title="Takip edilen sorgu yok"
        description="Potansiyel sorgulardan seçin veya aşağıya kendi sorularınızı yazın."
        action={
          <button type="button" className={btnSecondary} onClick={onDiscover}>
            Potansiyel sorguları aç
          </button>
        }
      />
    );
  }

  const shown = rows.filter((r) => filter === "all" || r.status === filter);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={filter === "all"} className={toolChip(filter === "all")} onClick={() => setFilter("all")}>
          Tümü ({rows.length})
        </button>
        {(Object.keys(GEO_STATUS) as GeoStatus[]).map((s) => {
          const n = rows.filter((r) => r.status === s).length;
          return n > 0 || filter === s ? (
            <button key={s} type="button" aria-pressed={filter === s} className={toolChip(filter === s)} onClick={() => setFilter(s)}>
              {GEO_STATUS[s].label} ({n})
            </button>
          ) : null;
        })}
      </div>

      <ul className="divide-y divide-panel-border overflow-hidden rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
        {shown.map((r) => {
          const on = open === r.id;
          return (
            <li key={r.id}>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`geo-${r.id}`}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-panel-surface-muted sm:px-5"
                onClick={() => setOpen(on ? null : r.id)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-panel-fg [overflow-wrap:anywhere]">{r.text}</span>
                  <span className="mt-0.5 block text-xs text-panel-fg-secondary">
                    {r.month ? `${monthLabel(r.month, true)}, ${r.platforms.length} platform` : "Ölçüm yok"}
                    {r.impressions != null ? `. Google'da 90 günde ${formatNumber(r.impressions)} gösterim` : ""}
                  </span>
                </span>
                <StatusTag status={r.status} />
                <ChevronDown className={`size-4 shrink-0 text-zinc-500 transition ${on ? "rotate-180" : ""}`} aria-hidden />
              </button>
              {on ? (
                <div id={`geo-${r.id}`} className="space-y-4 border-t border-panel-border bg-panel-surface-muted/50 px-4 py-4 text-sm sm:px-5">
                  {r.platforms.length === 0 ? (
                    <p className="text-panel-fg-secondary">Bu sorgu henüz hiçbir platformda ölçülmedi.</p>
                  ) : (
                    <>
                      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {GEO_PLATFORMS.map((p) => {
                          const c = r.platforms.find((x) => x.platform === p.id);
                          return (
                            <li key={p.id} className="space-y-1 rounded-xl border border-panel-border bg-white p-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-panel-fg">{p.label}</span>
                                <StatusTag status={c?.status ?? "unmeasured"} />
                              </div>
                              {c ? (
                                <p className="text-xs text-panel-fg-secondary [overflow-wrap:anywhere]">
                                  {c.runs} cevabın {c.mentions} tanesinde geçti, {c.citations} tanesinde bağlantı verildi.
                                  {c.competitors.length > 0 ? ` Rakipler: ${c.competitors.join(", ")}.` : ""}
                                </p>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                      <div>
                        <h4 className="font-semibold text-panel-fg">Geçmiş</h4>
                        <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums text-panel-fg-secondary">
                          {r.history.slice(-12).map((h) => (
                            <li key={h.month}>
                              {monthLabel(h.month)}: <b className="text-panel-fg">{formatRate((h.mentions / h.runs) * 100, 0)}</b> ({h.mentions}/{h.runs})
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                  {canEdit ? (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={btnSecondary} onClick={onMeasure}>
                        Ölçüm gir
                      </button>
                      <button type="button" className={btnGhost} disabled={pending} onClick={() => onRemove(r.id)}>
                        <Trash2 className="size-4" aria-hidden />
                        Takipten çıkar
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
