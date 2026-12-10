"use client";

/**
 * Kontrol ekranı grafikleri. Renkler ControlParts'ta doğrulanmış çiftlerdir;
 * tek eksen kuralı: farklı ölçekler ayrı grafikte durur.
 */
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatNumber } from "@/lib/panel/format";
import { NEUTRAL, SERIES_A, SERIES_B } from "./ControlParts";

const TICK = { fill: "#78716c", fontSize: 11 } as const;
const GRID = "#f0eeeb";
const TIP = {
  background: "#ffffff",
  border: "1px solid #e7e5e4",
  borderRadius: 10,
  fontSize: 12,
  color: "#1a1a1a",
  boxShadow: "0 8px 24px rgba(20,17,17,0.08)",
} as const;

export type SharePoint = { label: string; a: number; b: number | null };

/**
 * İki payın yan yana kıyası (ör. harcama payı ↔ dönüşüm payı). İki seri aynı birimde (%),
 * tek eksende. Çok kategori (bölge) yatay, az kategori dikey çizilir.
 */
export function ShareCompareChart({
  data,
  aLabel,
  bLabel,
}: {
  data: SharePoint[];
  aLabel: string;
  bLabel: string | null;
}) {
  if (data.length === 0) return null;
  const horizontal = data.length > 9 && data.length <= 20;
  const height = horizontal ? data.length * 26 + 28 : 220;
  const hasB = bLabel != null && data.some((d) => d.b != null);
  const fmt = (v: number) => `%${formatNumber(v, 1)}`;
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-4 text-[11px] text-zinc-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: SERIES_A }} />
          {aLabel}
        </span>
        {hasB ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: SERIES_B }} />
            {bLabel}
          </span>
        ) : null}
      </div>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout={horizontal ? "vertical" : "horizontal"}
            margin={horizontal ? { top: 4, right: 12, left: 4, bottom: 0 } : { top: 8, right: 8, left: 0, bottom: 0 }}
            barGap={2}
            barCategoryGap={horizontal ? 5 : "24%"}
          >
            <CartesianGrid stroke={GRID} vertical={horizontal} horizontal={!horizontal} />
            {horizontal ? (
              <>
                <XAxis type="number" tick={TICK} axisLine={false} tickLine={false} tickFormatter={(v: number) => `%${v}`} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={110}
                  tick={TICK}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(s: string) => (s.length > 16 ? `${s.slice(0, 15)}…` : s)}
                />
              </>
            ) : (
              <>
                <XAxis
                  dataKey="label"
                  tick={TICK}
                  axisLine={false}
                  tickLine={false}
                  interval={data.length > 12 ? 1 : 0}
                  tickFormatter={(s: string) => (s.length > 12 ? `${s.slice(0, 11)}…` : s)}
                />
                <YAxis tick={TICK} axisLine={false} tickLine={false} width={40} tickFormatter={(v: number) => `%${v}`} />
              </>
            )}
            <Tooltip
              contentStyle={TIP}
              cursor={{ fill: "rgba(20,17,17,0.05)" }}
              formatter={(val, name) => [fmt(Number(val)), name === "a" ? aLabel : (bLabel ?? "")]}
            />
            <Bar dataKey="a" fill={SERIES_A} radius={horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
            {hasB ? (
              <Bar dataKey="b" fill={SERIES_B} radius={horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
            ) : null}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Seri rengi dışa açılır: aynı grafiğin açıklamasını yazan bileşenler için. */
export const CHART_COLORS = { a: SERIES_A, b: SERIES_B, neutral: NEUTRAL } as const;
