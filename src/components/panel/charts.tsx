"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyTrendPoint } from "@/lib/panel/presentation";
import { compactMoney, compactNumber } from "@/components/panel/ds/chart-theme";
import { formatTry } from "@/lib/panel/format";

const tooltipStyle = {
  background: "#ffffff",
  border: "1px solid #e4e4e7",
  borderRadius: 8,
  fontSize: 12,
  color: "#18181b",
};

export function SpendTrendChart({ data, currency }: { data: DailyTrendPoint[]; currency: string }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="gGoogle" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--panel-google)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--panel-google)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gMeta" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--panel-meta)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--panel-meta)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(24,24,27,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => compactMoney(v, currency)}
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={70}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatTry(Number(v), currency)} />
          <Legend wrapperStyle={{ fontSize: 12, color: "#71717a" }} />
          <Area
            type="linear"
            dataKey="googleSpend"
            name="Google"
            stroke="var(--panel-google)"
            fill="url(#gGoogle)"
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Area
            type="linear"
            dataKey="metaSpend"
            name="Meta"
            stroke="var(--panel-meta)"
            fill="url(#gMeta)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ConvTrendChart({ data }: { data: DailyTrendPoint[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="rgba(24,24,27,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={compactNumber}
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="googleConv"
            name="Google dönüşüm"
            fill="#4285F4"
            radius={[4, 4, 0, 0]}
          />
          <Bar
            dataKey="metaConv"
            name="Meta dönüşüm"
            fill="#7C3AED"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MixPieChart({
  data,
}: {
  data: { name: string; value: number; color: string }[];
}) {
  if (!data.length) {
    return (
      <p className="flex h-48 items-center justify-center text-sm text-zinc-500">
        Karşılaştırılacak harcama yok
      </p>
    );
  }
  return (
    <div className="h-48 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={48}
            outerRadius={72}
            paddingAngle={3}
          >
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ConversionPieChart({
  data,
}: {
  data: { name: string; value: number; fill: string }[];
}) {
  if (!data.length) {
    return (
      <p className="flex h-48 items-center justify-center text-sm text-zinc-500">
        Dönüşüm kırılımı yok
      </p>
    );
  }
  return (
    <div className="h-48 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={48}
            outerRadius={72}
            paddingAngle={3}
          >
            {data.map((d) => (
              <Cell key={d.name} fill={d.fill} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CampaignBarChart({
  data,
  color = "#7C3AED",
}: {
  data: { name: string; harcama: number }[];
  color?: string;
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 40 }}>
          <CartesianGrid stroke="rgba(24,24,27,0.08)" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: "#71717a", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval={0}
            angle={-25}
            textAnchor="end"
            height={50}
          />
          <YAxis
            tickFormatter={compactNumber}
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="harcama" name="Harcama" fill={color} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MetaDailyChart({
  data,
}: {
  data: { label: string; spend: number; conv: number }[];
}) {
  if (!data.length) {
    return (
      <p className="flex h-56 items-center justify-center text-sm text-zinc-500">
        Günlük trend yok
      </p>
    );
  }
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="metaDailySpend" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7C3AED" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#7C3AED" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(24,24,27,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#71717a", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tickFormatter={compactNumber}
            yAxisId="left"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <YAxis
            tickFormatter={compactNumber}
            yAxisId="right"
            orientation="right"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12, color: "#71717a" }} />
          <Area
            yAxisId="left"
            type="monotone"
            dataKey="spend"
            name="Harcama"
            stroke="#7C3AED"
            fill="url(#metaDailySpend)"
            strokeWidth={2}
          />
          <Bar
            yAxisId="right"
            dataKey="conv"
            name="Sonuç"
            fill="#A78BFA"
            radius={[3, 3, 0, 0]}
            opacity={0.85}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GscTrendChart({
  data,
}: {
  data: { label: string; clicks: number; impressions: number }[];
}) {
  if (!data.length) {
    return (
      <p className="flex h-56 items-center justify-center text-sm text-zinc-500">
        Günlük trend yok
      </p>
    );
  }
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="gscClicks" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34a853" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#34a853" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gscImpr" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fbbc04" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#fbbc04" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(24,24,27,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#71717a", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tickFormatter={compactNumber}
            yAxisId="left"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <YAxis
            tickFormatter={compactNumber}
            yAxisId="right"
            orientation="right"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12, color: "#71717a" }} />
          <Area
            yAxisId="right"
            type="monotone"
            dataKey="impressions"
            name="Gösterim"
            stroke="#fbbc04"
            fill="url(#gscImpr)"
            strokeWidth={2}
          />
          <Area
            yAxisId="left"
            type="monotone"
            dataKey="clicks"
            name="Tıklama"
            stroke="#34a853"
            fill="url(#gscClicks)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
