/**
 * Marka paneli sayfa düzeni: dönem çubuğu → ana rakamlar → grafikler → ayrıntı.
 * Sayfa adı üst çubukta, marka adı menüde yazar; sayfa içinde tekrar edilmez.
 */
import { Suspense, type ReactNode } from "react";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { DeltaBadge } from "@/components/panel/ds/KPICard";
import { MetricHelpTooltip } from "@/components/panel/ds/MetricHelpTooltip";

/** Dönem seçimi + seçili aralık (ve varsa son güncelleme). */
export function PageToolbar({ label, showCompare }: { label: string; showCompare?: boolean }) {
  return (
    <div className="border-b border-panel-border pb-4">
      <Suspense fallback={null}>
        <PeriodFilterBar label={label} showCompare={showCompare} />
      </Suspense>
    </div>
  );
}

export type Metric = {
  label: string;
  /** null → "—"; asla 0 uydurulmaz. */
  value: string | null;
  delta?: number | null;
  /** Artış kötü (maliyet, çıkma oranı). */
  invert?: boolean;
  /** Yönsüz metrik (harcama). */
  neutral?: boolean;
  hint?: ReactNode;
  /** (?) açıklaması — metric-descriptions anahtarı. */
  metricKey?: string;
};

function MetricLabel({ m }: { m: Metric }) {
  return (
    <dt className="flex items-center gap-1 text-xs text-panel-fg-secondary">
      {m.label}
      <MetricHelpTooltip metricKey={m.metricKey} label={m.label} />
    </dt>
  );
}

function MetricDelta({ m }: { m: Metric }) {
  return m.value != null && m.delta != null && Number.isFinite(m.delta) ? (
    <DeltaBadge value={m.delta} invert={m.invert} neutral={m.neutral} />
  ) : null;
}

/** Sayfanın rakamları tek kartta: üstte ana metrikler, altta destek metrikleri. */
export function MetricsCard({
  main,
  rest = [],
  note,
}: {
  main: Metric[];
  rest?: Metric[];
  note?: ReactNode;
}) {
  return (
    <section
      aria-label="Dönem özeti"
      className="overflow-hidden rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel"
    >
      <dl className="grid divide-y divide-panel-border sm:auto-cols-fr sm:grid-flow-col sm:divide-x sm:divide-y-0">
        {main.map((m) => (
          <div key={m.label} className="px-4 py-4 sm:px-5 sm:py-5">
            <MetricLabel m={m} />
            <dd className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-2xl font-semibold tracking-tight tabular-nums text-panel-fg lg:text-[1.75rem]">
                {m.value ?? "—"}
              </span>
              <MetricDelta m={m} />
            </dd>
            {m.hint ? <dd className="mt-1 text-xs text-panel-fg-secondary">{m.hint}</dd> : null}
          </div>
        ))}
      </dl>
      {rest.length > 0 ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-panel-border bg-panel-surface-muted/50 px-4 py-3.5 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] sm:px-5">
          {rest.map((m) => (
            <div key={m.label}>
              <MetricLabel m={m} />
              <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-base font-semibold tabular-nums text-panel-fg">
                {m.value ?? "—"}
                <MetricDelta m={m} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {note ? (
        <div className="border-t border-panel-border px-4 py-3 text-sm text-panel-fg-secondary sm:px-5">{note}</div>
      ) : null}
    </section>
  );
}

/** Başlıklı sayfa bölümü. */
export function PageSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-panel-fg">{title}</h2>
        {note ? <p className="mt-0.5 text-sm text-panel-fg-secondary">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Başlıklı kart — grafik kartlarıyla aynı çerçeve. */
export function PanelCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
      <h3 className="mb-3 text-sm font-semibold text-panel-fg">{title}</h3>
      {children}
    </section>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return (
    <div
      className={`rounded-panel-md border px-4 py-3 text-sm ${
        tone === "warn"
          ? "border-panel-warn/30 bg-panel-warn-bg text-panel-fg"
          : "border-panel-border bg-panel-surface-muted text-panel-fg-secondary"
      }`}
    >
      {children}
    </div>
  );
}
