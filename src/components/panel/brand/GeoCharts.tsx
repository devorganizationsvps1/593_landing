"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AXIS_TICK, GRID, INK_SOFT, TOOLTIP_CURSOR, TOOLTIP_STYLE } from "@/components/panel/ds/chart-theme";
import { formatNumber, formatRate } from "@/lib/panel/format";

const MARGIN = { top: 20, right: 12, left: 0, bottom: 0 };

function Legend({ items }: { items: Array<{ name: string; color: string }> }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-panel-fg-secondary">
      {items.map((i) => (
        <li key={i.name} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.name}
        </li>
      ))}
    </ul>
  );
}

export type StackSeries = { key: string; name: string; color: string };

/** Aylara göre yapay zeka oturumları, platformlar üst üste. */
export function AiMonthsChart({
  data,
  series,
  unit = "oturum",
}: {
  data: Array<Record<string, number | string>>;
  series: StackSeries[];
  unit?: string;
}) {
  return (
    <div>
      {series.length > 1 ? <Legend items={series} /> : null}
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={MARGIN}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={12} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={40} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "inherit" }}
              cursor={TOOLTIP_CURSOR}
              formatter={(v, name) => [`${formatNumber(Number(v))} ${unit}`, name]}
            />
            {series.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stackId="ai"
                fill={s.color}
                stroke="#ffffff"
                strokeWidth={1}
                maxBarSize={44}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type RatePoint = { label: string } & Record<string, number | string | null>;

/** Yüzde çizgileri; `marks` o ay yapılan işlerin numaralarını gösterir. */
export function RateLineChart({
  data,
  series,
  marks = [],
  full = false,
}: {
  data: RatePoint[];
  series: StackSeries[];
  marks?: Array<{ label: string; text: string }>;
  /** Eksen %0-100. */
  full?: boolean;
}) {
  return (
    <div>
      {series.length > 1 ? <Legend items={series} /> : null}
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={MARGIN}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              minTickGap={12}
              padding={{ left: 16, right: 16 }}
            />
            <YAxis
              domain={full ? [0, 100] : [0, "auto"]}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              width={48}
              tickFormatter={(v: number) => `%${formatNumber(v, full || Number.isInteger(v) ? 0 : 1)}`}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "inherit" }}
              formatter={(v, name) => [formatRate(Number(v), 1), name]}
            />
            {marks.map((m) => (
              <ReferenceLine
                key={m.label}
                x={m.label}
                stroke={INK_SOFT}
                strokeDasharray="3 3"
                label={{ value: m.text, position: "top", fill: INK_SOFT, fontSize: 11 }}
              />
            ))}
            {series.map((s) => (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2.5}
                dot={{ r: 3, fill: s.color, strokeWidth: 0 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
