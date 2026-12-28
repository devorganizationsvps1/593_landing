/**
 * Marka paneli sayfa düzeni: başlık → dönem → ana rakamlar → grafikler → ayrıntı.
 * Görünüm Meta / Google kontrol ekranlarıyla aynı; hesaplama yapılmaz.
 */
import { CircleAlert, Info, type LucideIcon } from "lucide-react";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { BrandPageHeader, DeltaPill, themeStyle, type BrandTheme } from "@/components/panel/brand/parts";
import { KpiGlyph } from "@/components/panel/ds/kpi-icon";
import { MetricHelpTooltip } from "@/components/panel/ds/MetricHelpTooltip";

/** Sayfa kabuğu: vurgu rengi, başlık ve (varsa) dönem seçimi. */
export function BrandPage({
  theme,
  label,
  showCompare,
  period = true,
  right,
  children,
}: {
  theme: BrandTheme;
  /** Seçili aralık ve son güncelleme. */
  label?: string;
  showCompare?: boolean;
  /** false → dönem seçimi olmayan sayfa. */
  period?: boolean;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6" style={themeStyle(theme)}>
      <BrandPageHeader theme={theme} right={right} />
      {period ? (
        <Suspense fallback={null}>
          <PeriodFilterBar boxed defaultCompare label={label} showCompare={showCompare} />
        </Suspense>
      ) : null}
      {children}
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
  /** Metrik adına göre seçilen simge yerine (ör. platform logosu). */
  icon?: ReactNode;
  /** Değer bir rakam değil, "Kontrol edilemedi" gibi bir durum. */
  unknown?: boolean;
};

function MetricLabel({ m }: { m: Metric }) {
  return (
    <span className="flex items-center gap-1">
      {m.label}
      <MetricHelpTooltip metricKey={m.metricKey} label={m.label} />
    </span>
  );
}

function MetricIcon({ m, highlight, className }: { m: Metric; highlight?: boolean; className: string }) {
  if (!m.icon) return <KpiGlyph label={m.label} highlight={highlight} className={className} />;
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-xl ${className} ${highlight ? "bg-white" : "bg-zinc-100"}`}
      aria-hidden
    >
      {m.icon}
    </span>
  );
}

const TILE = "rounded-2xl border shadow-panel";

/** Sayfanın rakamları: üstte ana metrik kutuları (ilki vurgulu), altta destek metrikleri. */
export function MetricsCard({
  main,
  rest = [],
  note,
}: {
  main: Metric[];
  rest?: Metric[];
  note?: ReactNode;
}) {
  const cols = (n: number) => ({ "--cols": `repeat(${n}, minmax(0, 1fr))` }) as CSSProperties;
  return (
    <section aria-label="Dönem özeti" className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 md:[grid-template-columns:var(--cols)]" style={cols(main.length)}>
        {main.map((m, i) => (
          <div
            key={m.label}
            className={`${TILE} p-4 sm:p-5 ${i === 0 ? "border-[color-mix(in_srgb,var(--ads-accent)_35%,white)] bg-[var(--ads-soft)]" : "border-panel-border bg-panel-surface"} ${i === 0 && main.length % 2 === 1 ? "col-span-2 md:col-span-1" : ""}`}
          >
            <dt className="text-[13px] leading-snug text-zinc-700">
              <MetricIcon m={m} highlight={i === 0} className="mb-3 size-10" />
              <MetricLabel m={m} />
            </dt>
            <dd className="mt-0.5 flex flex-col gap-1.5">
              <span
                className={
                  m.unknown
                    ? "text-base font-semibold text-panel-fg-secondary"
                    : "text-[26px] font-bold leading-tight tracking-tight tabular-nums text-panel-fg sm:text-[28px]"
                }
              >
                {m.value ?? "—"}
              </span>
              {m.value != null ? <DeltaPill value={m.delta} invert={m.invert} neutral={m.neutral} /> : null}
            </dd>
            {m.hint ? <dd className="mt-1.5 text-xs leading-snug text-panel-fg-secondary">{m.hint}</dd> : null}
          </div>
        ))}
      </dl>
      {rest.length > 0 ? (
        <dl className="grid grid-cols-2 gap-3 lg:[grid-template-columns:var(--cols)]" style={cols(rest.length)}>
          {rest.map((m, i) => (
            <div
              key={m.label}
              className={`${TILE} flex items-center gap-3 border-panel-border bg-panel-surface px-4 py-3.5 ${i === 0 && rest.length % 2 === 1 ? "col-span-2 lg:col-span-1" : ""}`}
            >
              <MetricIcon m={m} className="hidden size-10 sm:flex" />
              <div className="min-w-0">
                <dt className="text-[13px] leading-snug text-zinc-700">
                  <MetricLabel m={m} />
                </dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold leading-tight tabular-nums text-panel-fg">
                  {m.value ?? "—"}
                  {m.value != null ? <DeltaPill value={m.delta} invert={m.invert} neutral={m.neutral} /> : null}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      ) : null}
      {note ? <div className="px-1 text-sm text-panel-fg-secondary">{note}</div> : null}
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
        <h2 className="text-lg font-bold tracking-tight text-panel-fg">{title}</h2>
        {note ? <p className="mt-0.5 text-sm text-panel-fg-secondary">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Başlıklı kart — grafik ve tablo kartlarıyla aynı çerçeve. */
export function PanelCard({
  title,
  icon: Icon,
  note,
  flush = false,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  note?: ReactNode;
  /** İçerik kenar boşluksuz (tablolar). */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
      <header className="flex items-center gap-3 px-5 pb-3 pt-5">
        {Icon ? <Icon className="size-6 shrink-0 text-[var(--ads-accent)]" strokeWidth={1.9} aria-hidden /> : null}
        <div>
          <h3 className="text-base font-bold tracking-tight text-panel-fg">{title}</h3>
          {note ? <p className="mt-0.5 text-xs text-panel-fg-secondary">{note}</p> : null}
        </div>
      </header>
      <div className={flush ? "border-t border-zinc-100" : "px-5 pb-5 pt-1"}>{children}</div>
    </section>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  const Icon = tone === "warn" ? CircleAlert : Info;
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
        tone === "warn"
          ? "border-panel-warn/30 bg-panel-warn-bg text-panel-fg"
          : "border-panel-border bg-panel-surface text-panel-fg-secondary"
      }`}
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${tone === "warn" ? "text-panel-warn" : "text-[var(--ads-accent)]"}`} strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
