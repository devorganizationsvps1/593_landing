"use client";

import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AXIS_TICK,
  GRID,
  INK,
  TOOLTIP_CURSOR,
  TOOLTIP_STYLE,
  compactMoney,
  compactNumber,
  shortDay,
} from "@/components/panel/ds/chart-theme";
import { weeklyTrend, type TrendPoint } from "@/lib/panel/brand-overview";
import { formatConv, formatTry } from "@/lib/panel/format";

const SPEND = "#fca5a5";

export default function BrandTrendCard({ days, currency }: { days: TrendPoint[]; currency: string }) {
  const [step, setStep] = useState<"day" | "week">(days.length > 45 ? "week" : "day");
  const data = step === "week" ? weeklyTrend(days) : days;
  const unknown = days.every((d) => d.spend == null);
  const empty = days.every((d) => !d.spend && !d.conv);

  return (
    <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold tracking-tight text-panel-fg">Harcama ve Dönüşüm Trendi</h3>
        <select
          aria-label="Grafik aralığı"
          value={step}
          onChange={(e) => setStep(e.target.value as "day" | "week")}
          className="h-10 rounded-panel-md border border-panel-border bg-panel-surface px-3 text-[13px] font-medium text-panel-fg"
        >
          <option value="day">Günlük</option>
          <option value="week">Haftalık</option>
        </select>
      </div>
      {empty ? (
        <p className="flex h-56 items-center justify-center text-sm text-panel-fg-secondary">
          {unknown ? "Bu dönem için veri yok." : "Bu dönemde harcama veya dönüşüm yok."}
        </p>
      ) : (
        <>
          <ul className="mt-2 flex gap-5 text-xs text-panel-fg">
            <li className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: SPEND }} aria-hidden />
              Harcama (sol eksen)
            </li>
            <li className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: INK }} aria-hidden />
              Dönüşüm (sağ eksen)
            </li>
          </ul>
          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tickFormatter={shortDay} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={18} />
                <YAxis
                  yAxisId="spend"
                  tickFormatter={(v: number) => compactMoney(v, currency)}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <YAxis
                  yAxisId="conv"
                  orientation="right"
                  tickFormatter={compactNumber}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  width={36}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={TOOLTIP_CURSOR}
                  labelFormatter={(v) => `${shortDay(String(v))}${step === "week" ? " haftası" : ""}`}
                  formatter={(v, name) => [
                    name === "Harcama" ? formatTry(Number(v), currency) : formatConv(Number(v)),
                    name,
                  ]}
                />
                <Bar yAxisId="spend" dataKey="spend" name="Harcama" fill={SPEND} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                <Line
                  yAxisId="conv"
                  type="linear"
                  dataKey="conv"
                  name="Dönüşüm"
                  stroke={INK}
                  strokeWidth={2.25}
                  dot={data.length <= 31 ? { r: 3.5, fill: "#fff", stroke: INK, strokeWidth: 1.75 } : false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}
