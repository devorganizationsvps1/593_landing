"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  STAGE_LABEL,
  addDays,
  campaignStage,
  daysBetween,
  formatRange,
  overlapsRange,
} from "@/lib/panel/panel-campaign-rules";
import type { PanelCampaignRow } from "@/lib/panel/panel-campaigns";
import { IconButton, stageBar, type CampaignActions } from "./campaign-ui";

const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const MONTHS = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

function shiftMonth(month: string, by: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

/** Ayı kapsayan haftaların pazartesileri. */
function weeksOf(month: string): string[] {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weeks: string[] = [];
  for (let d = addDays(first, -offset); d <= last; d = addDays(d, 7)) weeks.push(d);
  return weeks;
}

/** Ay görünümü: her kampanya geçerli olduğu günler boyunca bir çubuk. */
export default function CampaignCalendar({
  rows,
  today,
  actions,
}: {
  rows: PanelCampaignRow[];
  today: string;
  actions: CampaignActions;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [y, m] = month.split("-").map(Number) as [number, number];
  const weeks = weeksOf(month);
  const undated = rows.filter((r) => !r.startsOn && !r.endsOn).length;
  // Uzun süren üstte: çubuklar haftadan haftaya aynı sırada kalır.
  const dated = rows
    .filter((r) => r.startsOn || r.endsOn)
    .sort(
      (a, b) =>
        (a.startsOn ?? "").localeCompare(b.startsOn ?? "") ||
        (b.endsOn ?? "9999").localeCompare(a.endsOn ?? "9999"),
    );

  return (
    <section
      aria-label="Kampanya takvimi"
      className="overflow-hidden rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-panel-border px-5 py-3">
        <h2 className="text-base font-semibold text-panel-fg" aria-live="polite">
          {MONTHS[m - 1]} {y}
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonth(today.slice(0, 7))}
            className="h-9 rounded-lg px-3 text-[13px] font-medium text-panel-fg-secondary transition hover:bg-panel-surface-muted hover:text-panel-fg"
          >
            Bugün
          </button>
          <IconButton label="Önceki ay" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Sonraki ay" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight className="size-4" aria-hidden />
          </IconButton>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-7 border-b border-panel-border text-xs font-medium text-panel-fg-secondary">
            {WEEKDAYS.map((d) => (
              <span key={d} className="px-2.5 py-2">{d}</span>
            ))}
          </div>
          {weeks.map((monday) => (
            <Week key={monday} monday={monday} month={month} rows={dated} today={today} actions={actions} />
          ))}
        </div>
      </div>
      {undated > 0 ? (
        <p className="border-t border-panel-border px-5 py-3.5 text-[13px] text-panel-fg-secondary">
          {undated} kampanyanın tarihi girilmediği için takvimde görünmüyor.
        </p>
      ) : null}
    </section>
  );
}

function Week({
  monday,
  month,
  rows,
  today,
  actions,
}: {
  monday: string;
  month: string;
  rows: PanelCampaignRow[];
  today: string;
  actions: CampaignActions;
}) {
  const sunday = addDays(monday, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  // Çakışmayan çubuklar aynı satırı paylaşır.
  const laneEnds: number[] = [];
  const bars = rows
    .filter((r) => overlapsRange(r, monday, sunday))
    .map((row) => {
      const from = row.startsOn && row.startsOn > monday ? daysBetween(monday, row.startsOn) : 0;
      const to = row.endsOn && row.endsOn < sunday ? daysBetween(monday, row.endsOn) : 6;
      let lane = laneEnds.findIndex((end) => end < from);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = to;
      return { row, from, to, lane };
    });

  return (
    <div className="relative border-b border-panel-border last:border-b-0">
      <div className="absolute inset-0 grid grid-cols-7" aria-hidden>
        {days.map((d) => (
          <span
            key={d}
            className={`border-r border-panel-border last:border-r-0 ${d.startsWith(month) ? "" : "bg-panel-surface-muted/60"}`}
          />
        ))}
      </div>
      <div className="relative grid min-h-24 grid-cols-7 content-start gap-y-1 pb-2">
        {days.map((d, i) => (
          <span key={d} style={{ gridColumn: i + 1, gridRow: 1 }} className="px-2 pt-1.5">
            <span
              className={`inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums ${
                d === today
                  ? "bg-panel-accent font-semibold text-white"
                  : d.startsWith(month)
                    ? "text-panel-fg"
                    : "text-panel-fg-muted"
              }`}
            >
              {Number(d.slice(8))}
            </span>
          </span>
        ))}
        {bars.map(({ row, from, to, lane }) => {
          const stage = campaignStage(row, today);
          const text = `${row.brand.name} · ${row.headline}`;
          return (
            <button
              key={row.id}
              type="button"
              disabled={!actions.canEdit || actions.busyIds.has(row.id)}
              onClick={() => actions.onEdit(row)}
              title={`${text} (${STAGE_LABEL[stage]}, ${formatRange(row)})`}
              style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 2 }}
              className={`mx-1 truncate rounded-md border px-2 py-1 text-left text-xs font-medium enabled:hover:brightness-95 ${stageBar(stage)}`}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
