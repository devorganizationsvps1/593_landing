"use client";

/**
 * Firma paneli grafik seti — "rakam yerine grafik" sunum dili.
 * CompareTrendChart / CompareBarChart (bu dönem vs önceki), ShareChart (dağılım),
 * BarList (sıralı liste).
 *
 * Renk: kategorik slotlar validate_palette ile doğrulandı (5 slot, light);
 * kuyruk "Diğer" gridir. Metin hiçbir zaman seri renginde yazılmaz.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DeltaBadge } from "./KPICard";
import { compactNumber, currencySymbol } from "./chart-theme";

export const CATEGORICAL = [
  "var(--panel-meta)",
  "var(--panel-google)",
  "var(--panel-ga4)",
  "#7C3AED",
  "#DB2777",
] as const;
export const OTHER_COLOR = "#A8A29E";

export function categoricalColor(i: number): string {
  return i < CATEGORICAL.length ? CATEGORICAL[i]! : OTHER_COLOR;
}

export type VizFormat = "money" | "count" | "count1" | "rate" | "duration" | "multiplier";
export type VizVariant = "light" | "navy" | "dark";

const VARIANT: Record<
  VizVariant,
  { bg: string; fg: string; muted: string; border: string; grid: string; line: string; prev: string; surface: string }
> = {
  light: {
    bg: "var(--panel-surface)",
    fg: "var(--panel-fg)",
    muted: "var(--panel-fg-secondary)",
    border: "var(--panel-border)",
    grid: "#ecebe9",
    line: "#1c2057",
    prev: "#b5b3ae",
    surface: "#ffffff",
  },
  navy: {
    bg: "#1c2057",
    fg: "#ffffff",
    muted: "rgba(255,255,255,0.72)",
    border: "#1c2057",
    grid: "rgba(255,255,255,0.14)",
    line: "#ffffff",
    prev: "rgba(255,255,255,0.45)",
    surface: "#1c2057",
  },
  dark: {
    bg: "#2a2a2a",
    fg: "#ffffff",
    muted: "rgba(255,255,255,0.7)",
    border: "#2a2a2a",
    grid: "rgba(255,255,255,0.14)",
    line: "#ffffff",
    prev: "rgba(255,255,255,0.45)",
    surface: "#2a2a2a",
  },
};

export function formatViz(kind: VizFormat, v: number, currency = "TRY"): string {
  switch (kind) {
    case "money":
      return new Intl.NumberFormat("tr-TR", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(v);
    case "count1":
      return new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(v);
    case "rate":
      return `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(v)}%`;
    case "duration": {
      const m = Math.floor(v / 60);
      const s = Math.round(v % 60);
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    case "multiplier":
      return `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(v)}x`;
    default:
      return new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(v);
  }
}

function axisFormat(kind: VizFormat, currency: string) {
  return (v: number) =>
    kind === "money"
      ? `${currencySymbol(currency)}${compactNumber(v)}`
      : kind === "rate"
        ? `${v}%`
        : compactNumber(v);
}

const TIP: CSSProperties = {
  background: "#ffffff",
  border: "1px solid #e7e5e4",
  borderRadius: 10,
  fontSize: 12,
  color: "#1a1a1a",
  boxShadow: "0 8px 24px rgba(20,17,17,0.08)",
};

/** Rapor paneli tek açık tema kullanır; eski navy/dark çağrıları light'a düşer. */
function resolveVariant(variant: VizVariant): "light" {
  void variant;
  return "light";
}

/** Liste kartları: aynı satırdakiler eşit yükseklikte, kısa olan da en az bu boyda. */
const LIST_CARD =
  "flex h-full flex-col rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5 lg:min-h-[22rem]";

function CardHeader({
  title,
  right,
  variant,
}: {
  title: string;
  right?: ReactNode;
  variant: VizVariant;
}) {
  const v = VARIANT[resolveVariant(variant)];
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="truncate text-sm font-semibold" style={{ color: v.fg }}>
        {title}
      </h3>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </div>
  );
}

function cardStyle(variant: VizVariant): CSSProperties {
  const v = VARIANT[resolveVariant(variant)];
  return { background: v.bg, color: v.fg, borderColor: v.border };
}

/* ───────────────── Sparkline ───────────────── */

export function Sparkline({
  values,
  prevValues,
  color = "#1c2057",
  prevColor = "#c4c1bb",
  height = 44,
  fill = true,
  formatTip,
}: {
  values: number[];
  /** Silik önceki dönem çizgisi (aynı uzunlukta hizalanır). */
  prevValues?: number[];
  color?: string;
  prevColor?: string;
  height?: number;
  fill?: boolean;
  formatTip?: (n: number) => string;
}) {
  if (values.length < 2) return <div style={{ height }} />;
  const data = values.map((v, i) => ({
    i,
    v,
    p: prevValues && prevValues[i] != null ? prevValues[i]! : null,
  }));
  const id = `sp-${color.replace(/[^a-z0-9]/gi, "")}`;
  const tipFmt = formatTip ?? ((n: number) => formatViz("count", n));
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={fill ? 0.18 : 0} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Tooltip
            contentStyle={TIP}
            formatter={(val, name) => [
              tipFmt(Number(val)),
              name === "p" ? "Önceki dönem" : "Bu dönem",
            ]}
            labelFormatter={() => ""}
          />
          {prevValues && prevValues.length > 1 ? (
            <Area
              type="monotone"
              dataKey="p"
              stroke={prevColor}
              strokeWidth={1.5}
              strokeOpacity={0.7}
              fill="transparent"
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          ) : null}
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${id})`}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ───────────────── CompareTrendChart ───────────────── */

export type ComparePoint = { label: string; current: number; previous: number | null };

/**
 * Bu dönem (vurgulu) vs önceki dönem (gri) çizgi. Tek eksen; önceki dönem
 * aynı gün sırasına hizalanır.
 */
export function CompareTrendChart({
  title,
  data,
  format = "count",
  currency = "TRY",
  total,
  delta,
  invert,
  neutral,
  lastIsPartial,
  variant = "navy",
  color,
  height = 230,
}: {
  title: string;
  data: ComparePoint[];
  format?: VizFormat;
  currency?: string;
  total?: number | null;
  delta?: number | null;
  invert?: boolean;
  neutral?: boolean;
  /** Son nokta bugün (yarım gün) — kesikli çizgi. */
  lastIsPartial?: boolean;
  variant?: VizVariant;
  color?: string;
  height?: number;
}) {
  const v = VARIANT[resolveVariant(variant)];
  const line = color ?? v.line;
  const hasPrev = data.some((d) => d.previous != null);
  const done =
    lastIsPartial && data.length > 1 ? data.slice(0, -1) : data;
  const today =
    lastIsPartial && data.length > 1 ? data.slice(-2) : [];
  return (
    <section
      className="flex h-full min-h-[20rem] flex-col lg:min-h-[22rem] rounded-panel-lg border p-4 shadow-panel sm:p-5"
      style={cardStyle(variant)}
    >
      <CardHeader
        title={title}
        variant={variant}
        right={
          <>
            {total != null ? (
              <span className="text-sm font-semibold" style={{ color: v.fg }}>
                {formatViz(format, total, currency)}
              </span>
            ) : null}
            {delta != null && Number.isFinite(delta) ? (
              <DeltaBadge value={delta} invert={invert} neutral={neutral} />
            ) : null}
          </>
        }
      />
      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs" style={{ color: v.muted }}>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full" style={{ background: line }} />
          Bu dönem
        </span>
        {hasPrev ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ background: v.prev }} />
            Önceki dönem
          </span>
        ) : null}
        {today.length > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-0.5 w-4 rounded-full border-t border-dashed"
              style={{ borderColor: v.muted }}
            />
            Bugün (devam ediyor)
          </span>
        ) : null}
      </div>
      <div style={{ height }} className="mt-2 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={v.grid} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: v.muted, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={24}
              allowDuplicatedCategory={false}
            />
            <YAxis
              tick={{ fill: v.muted, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={format === "money" ? 70 : 52}
              tickFormatter={axisFormat(format, currency)}
            />
            <Tooltip
              contentStyle={TIP}
              formatter={(val, name) => [
                formatViz(format, Number(val), currency),
                name === "current"
                  ? "Bu dönem"
                  : name === "partial"
                    ? "Bugün (devam ediyor)"
                    : "Önceki dönem",
              ]}
              cursor={{ stroke: v.prev, strokeWidth: 1 }}
            />
            {hasPrev ? (
              <Line
                data={data}
                type="linear"
                dataKey="previous"
                stroke={v.prev}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
                connectNulls
              />
            ) : null}
            <Line
              data={done}
              type="linear"
              dataKey="current"
              stroke={line}
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: v.surface }}
              isAnimationActive={false}
            />
            {today.length > 0 ? (
              <Line
                data={today}
                type="linear"
                dataKey="current"
                name="partial"
                stroke={v.muted}
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
                isAnimationActive={false}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

/* ───────────────── ShareChart ───────────────── */

export type ShareSlice = { name: string; value: number; color?: string };

/**
 * Dağılım: tek yığılmış çubuk + değer ve pay listesi. En fazla 5 renkli dilim;
 * kuyruk "Diğer" olarak gri katlanır.
 */
export function ShareChart({
  title,
  data,
  total: pageTotal,
  format = "count",
  currency = "TRY",
  delta,
  maxSlices = 5,
}: {
  title: string;
  data: ShareSlice[];
  /** Sayfanın ana metriği — kırılım toplamından büyükse fark "Diğer"e eklenir. */
  total?: number | null;
  format?: VizFormat;
  currency?: string;
  delta?: number | null;
  maxSlices?: number;
}) {
  const sorted = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  const slices = sorted
    .slice(0, maxSlices)
    .map((d, i) => ({ name: d.name, value: d.value, color: d.color ?? categoricalColor(i) }));
  const sum = sorted.reduce((s, d) => s + d.value, 0);
  const total = pageTotal != null && Number.isFinite(pageTotal) ? pageTotal : sum;
  const rest = sorted.slice(maxSlices).reduce((s, d) => s + d.value, 0) + (total > sum + 0.5 ? total - sum : 0);
  if (rest > 0) slices.push({ name: "Diğer", value: rest, color: OTHER_COLOR });
  const shown = slices.reduce((s, d) => s + d.value, 0);

  return (
    <section className={LIST_CARD}>
      <CardHeader
        title={title}
        variant="light"
        right={
          <>
            {slices.length > 0 ? (
              <span className="text-sm font-semibold tabular-nums">{formatViz(format, total, currency)}</span>
            ) : null}
            {delta != null && Number.isFinite(delta) ? <DeltaBadge value={delta} /> : null}
          </>
        }
      />
      {slices.length === 0 ? (
        <p className="py-6 text-sm text-panel-fg-secondary">Bu dönem için veri yok.</p>
      ) : (
        <>
          <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {slices.map((d) => (
              <span
                key={d.name}
                style={{ width: `${(d.value / shown) * 100}%`, minWidth: 4, background: d.color }}
              />
            ))}
          </div>
          <ul className="mt-3 divide-y divide-panel-border/70 text-sm">
            {slices.map((d) => (
              <li key={d.name} className="flex items-center gap-2 py-2 last:pb-0">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden />
                <span className="min-w-0 flex-1 text-panel-fg-secondary [overflow-wrap:anywhere]">{d.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-panel-fg">
                  {formatViz(format, d.value, currency)}
                </span>
                <span className="w-12 shrink-0 text-right text-xs tabular-nums text-panel-fg-secondary">
                  %{formatViz("count1", (d.value / shown) * 100)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/* ───────────────── BarList ───────────────── */

/** Sıralı liste: ad, değer ve oransal çubuk. Uzun adlar kesilmeden alt satıra iner. */
export function BarList({
  title,
  data,
  format = "count",
  currency = "TRY",
  color = "#1c2057",
  max = 10,
  keepOrder = false,
  initial = 6,
}: {
  title: string;
  data: Array<{ name: string; value: number }>;
  format?: VizFormat;
  currency?: string;
  color?: string;
  max?: number;
  /** Verilen sıra korunur (yaş grupları gibi doğal sıralılar). */
  keepOrder?: boolean;
  /** Açılmadan görünen satır sayısı; kartlar benzer boyda kalsın diye. */
  initial?: number;
}) {
  const rows = (keepOrder ? data : [...data].sort((a, b) => b.value - a.value)).slice(0, max);
  const [all, setAll] = useState(false);
  const hidden = rows.length - initial;
  const top = Math.max(...rows.map((r) => r.value), 0);
  return (
    <section className={LIST_CARD}>
      <CardHeader title={title} variant="light" />
      {rows.length === 0 ? (
        <p className="py-6 text-sm text-panel-fg-secondary">Bu dönem için veri yok.</p>
      ) : (
        <ol className="mt-3 space-y-2.5 text-sm">
          {(all ? rows : rows.slice(0, initial)).map((r, i) => (
            <li key={`${r.name}-${i}`}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-panel-fg-secondary [overflow-wrap:anywhere]">{r.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-panel-fg">
                  {formatViz(format, r.value, currency)}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel-surface-muted" aria-hidden>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${top > 0 ? (r.value / top) * 100 : 0}%`, background: color }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
      {hidden > 0 ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="mt-auto self-start pt-3 text-xs font-semibold text-panel-fg-secondary hover:text-panel-fg hover:underline"
        >
          {all ? "Daha az göster" : `Kalan ${hidden} satırı göster`}
        </button>
      ) : null}
    </section>
  );
}

/* ───────────────── CompareBarChart ───────────────── */

/** Günlük adet (dönüşüm, sipariş): bu dönem vurgulu, önceki dönem gri. */
export function CompareBarChart({
  title,
  data,
  format = "count1",
  currency = "TRY",
  total,
  delta,
  invert,
  neutral,
  lastIsPartial,
  variant = "dark",
  color = CATEGORICAL[0],
  height = 220,
}: {
  title: string;
  data: ComparePoint[];
  format?: VizFormat;
  currency?: string;
  total?: number | null;
  delta?: number | null;
  invert?: boolean;
  neutral?: boolean;
  lastIsPartial?: boolean;
  variant?: VizVariant;
  color?: string;
  height?: number;
}) {
  const v = VARIANT[resolveVariant(variant)];
  const hasPrev = data.some((d) => d.previous != null);
  const lastIdx = data.length - 1;
  return (
    <section
      className="flex h-full min-h-[20rem] flex-col lg:min-h-[22rem] rounded-panel-lg border p-4 shadow-panel sm:p-5"
      style={cardStyle(variant)}
    >
      <CardHeader
        title={title}
        variant={variant}
        right={
          <>
            {total != null ? (
              <span className="text-sm font-semibold" style={{ color: v.fg }}>
                {formatViz(format, total, currency)}
              </span>
            ) : null}
            {delta != null && Number.isFinite(delta) ? (
              <DeltaBadge value={delta} invert={invert} neutral={neutral} />
            ) : null}
          </>
        }
      />
      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs" style={{ color: v.muted }}>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: color }} />
          Bu dönem
        </span>
        {hasPrev ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: v.prev }} />
            Önceki dönem
          </span>
        ) : null}
        {lastIsPartial ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm opacity-35"
              style={{ background: color }}
            />
            Bugün (devam ediyor)
          </span>
        ) : null}
      </div>
      <div style={{ height }} className="mt-2 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke={v.grid} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: v.muted, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              tick={{ fill: v.muted, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={format === "money" ? 66 : 44}
              tickFormatter={axisFormat(format, currency)}
            />
            <Tooltip
              contentStyle={TIP}
              cursor={{ fill: "rgba(127,127,127,0.12)" }}
              formatter={(val, name) => [
                formatViz(format, Number(val), currency),
                name === "current" ? "Bu dönem" : "Önceki dönem",
              ]}
            />
            <Bar dataKey="current" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((_, i) => (
                <Cell
                  key={i}
                  fill={color}
                  fillOpacity={lastIsPartial && i === lastIdx ? 0.35 : 1}
                />
              ))}
            </Bar>
            {hasPrev ? (
              <Bar dataKey="previous" fill={v.prev} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            ) : null}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

/* ───────────────── HeroTile ───────────────── */

/** Tek büyük rakam + sparkline (navy) — "Toplam gelir" gibi başlık metrikleri. */
export function HeroTile({
  label,
  value,
  delta,
  invert,
  values,
  variant = "navy",
}: {
  label: string;
  value: string | null;
  delta?: number | null;
  invert?: boolean;
  values?: number[];
  variant?: VizVariant;
}) {
  const v = VARIANT[resolveVariant(variant)];
  return (
    <section
      className="rounded-panel-lg border p-5 shadow-panel sm:p-6"
      style={cardStyle(variant)}
    >
      <CardHeader
        title={label}
        variant={variant}
        right={
          value != null && delta != null && Number.isFinite(delta) ? (
            <DeltaBadge value={delta} invert={invert} />
          ) : null
        }
      />
      <p
        className="mt-4 text-center text-4xl font-semibold tracking-tight sm:text-5xl"
        style={{ color: value == null ? v.muted : v.fg }}
      >
        {value ?? "Kontrol edilemedi"}
      </p>
      {value != null && values && values.length > 1 ? (
        <div className="mx-auto mt-4 max-w-2xl">
          <Sparkline values={values} color={v.line} height={70} fill={false} />
        </div>
      ) : null}
    </section>
  );
}
