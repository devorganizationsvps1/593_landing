import type { ReactNode } from "react";
import {
  CREATIVE_INTEREST_LABEL,
  type AdGoal,
  type CreativeInterest,
  type CreativePart,
} from "@/lib/panel/ads-control/core";
import type { Finding, Severity } from "@/lib/panel/ads-control/rules";
import { formatNumber, formatTry } from "@/lib/panel/format";

/**
 * Meta ve Google kontrol ekranlarının ortak parçaları (salt görüntü).
 *
 * Not: globals.css `div, ul, li, p …` için `min-width: 0` sıfırlaması yapar ve katmansız
 * olduğu için Tailwind `min-w-*` sınıflarını ezer. Bu dosyada sütun genişlikleri bu yüzden
 * `w-*` ile verilir.
 */

/** Birim maliyet (CPC, ziyaret maliyeti, CPM): küçük tutarlar kuruşla gösterilir. */
export function unitMoney(value: number, currency: string): string {
  if (Math.abs(value) >= 100) return formatTry(value, currency);
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export const pct = (v: number | null, d = 2) =>
  v == null ? "–" : `${formatNumber(v, d)}%`;
export const dash = (v: number | null, f: (n: number) => string) =>
  v == null ? "–" : f(v);

/**
 * Hedef kimlik renkleri — validate_palette ile doğrulandı (tüm çiftler, light):
 * en kötü CVD ΔE 13,6, normal görüş ΔE 26,4. "Diğer" renksiz gridir.
 * Metin bu renkleri giymez; kimliği yanındaki nokta taşır.
 */
export const GOAL_COLOR: Record<AdGoal, string> = {
  sales: "#9333EA",
  traffic: "#0891B2",
  profile: "#E37400",
  other: "#A8A29E",
};

/** İki serili kıyas grafikleri (validate_palette: ΔE 33,4). */
export const SERIES_A = "#0866FF";
export const SERIES_B = "#E37400";
export const NEUTRAL = "#A8A29E";

/** Dolgu üstündeki yazı: dolgunun parlaklığına göre beyaz ya da koyu. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (1.05) / (l + 0.05) >= (l + 0.05) / 0.05 ? "#ffffff" : "#1a1a1a";
}

export const SEVERITY_DOT: Record<Severity, string> = {
  critical: "bg-red-500",
  warning: "bg-amber-500",
  info: "bg-sky-400",
  positive: "bg-emerald-500",
};

/** Kural kitabı teşhisleri: EĞER → TEŞHİS → AKSİYON. */
const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, positive: 2, info: 3 };

export function Findings({
  items,
  fallback,
  fluid,
}: {
  items: Finding[];
  fallback?: { reasons: string[] };
  /** Tablo dışında: tam genişlik, tüm teşhisler açık. */
  fluid?: boolean;
}) {
  if (items.length === 0) {
    if (fallback && fallback.reasons.length > 0) {
      return <span className="block w-[21rem] text-[11px] text-zinc-500">{fallback.reasons.join(" · ")}</span>;
    }
    return <span className="text-zinc-300">–</span>;
  }
  // Önem sırası; tabloda ilk 3 görünür, kalanı açılır (satırlar uzamasın).
  const sorted = [...items].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  const head = fluid ? sorted : sorted.slice(0, 3);
  const rest = fluid ? [] : sorted.slice(3);
  const line = (f: Finding) => (
    <li key={f.code} className="space-y-1 text-[11px] leading-snug">
      <div className="flex flex-wrap items-center gap-1.5">
        <SeverityPill severity={f.severity} />
        <span className="font-medium text-zinc-800">{f.title}</span>
      </div>
      <p className="rounded-md bg-zinc-50 px-2 py-1 text-zinc-500">→ {f.action}</p>
    </li>
  );
  return (
    <div className={fluid ? "" : "w-[21rem]"}>
      <ul className="space-y-2">{head.map(line)}</ul>
      {rest.length > 0 ? (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-[11px] font-medium text-zinc-600 hover:text-zinc-900">
            +{rest.length} teşhis daha
          </summary>
          <ul className="mt-1.5 space-y-2">{rest.map(line)}</ul>
        </details>
      ) : null}
    </div>
  );
}

function SeverityPill({ severity }: { severity: Severity }) {
  const label =
    severity === "critical"
      ? "Kritik"
      : severity === "warning"
        ? "Uyarı"
        : severity === "positive"
          ? "İyi"
          : "Bilgi";
  const cls =
    severity === "critical"
      ? "bg-red-50 text-red-700 ring-red-200"
      : severity === "warning"
        ? "bg-amber-50 text-amber-800 ring-amber-200"
        : severity === "positive"
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : "bg-zinc-100 text-zinc-600 ring-zinc-200";
  return (
    <span
      className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${cls}`}
    >
      {label}
    </span>
  );
}

/**
 * Teşhisler tablo satırının altında tam genişlikte ikinci satır olarak durur: en önemli
 * sütun yatay kaydırmanın arkasında kalmaz. Teşhis yoksa satır çizilmez.
 */
export function FindingsRow({
  colSpan,
  items,
  fallback,
}: {
  colSpan: number;
  items: Finding[];
  fallback?: { reasons: string[] };
}) {
  const reasons = fallback?.reasons ?? [];
  if (items.length === 0 && reasons.length === 0) return null;
  const sorted = [...items].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  const head = sorted.slice(0, 4);
  const rest = sorted.slice(4);
  const line = (f: Finding) => (
    <li key={f.code} className="space-y-1 text-[11px] leading-snug">
      <div className="flex flex-wrap items-center gap-1.5">
        <SeverityPill severity={f.severity} />
        <span className="font-medium text-zinc-800">{f.title}</span>
      </div>
      <p className="rounded-md bg-white px-2 py-1 text-zinc-500">→ {f.action}</p>
    </li>
  );
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 pb-3 pt-0">
        <div className="rounded-lg bg-zinc-50 px-3 py-2.5">
          {items.length === 0 ? (
            <p className="text-[11px] text-zinc-500">{reasons.join(" · ")}</p>
          ) : (
            <>
              <ul className="grid gap-x-8 gap-y-2 lg:grid-cols-2">{head.map(line)}</ul>
              {rest.length > 0 ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-zinc-600 hover:text-zinc-900">
                    +{rest.length} teşhis daha
                  </summary>
                  <ul className="mt-2 grid gap-x-8 gap-y-2 lg:grid-cols-2">{rest.map(line)}</ul>
                </details>
              ) : null}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

export function Delta({
  cur,
  prev,
  inverse,
  tone,
}: {
  cur: number | null;
  prev: number | null;
  /** true → maliyet metriği (artış kötü). tone verilirse yok sayılır. */
  inverse?: boolean;
  /** result ↑yeşil; cost ↑kırmızı; spend her zaman gri. */
  tone?: "result" | "cost" | "spend";
}) {
  if (cur == null || prev == null || prev === 0) return null;
  const ch = ((cur - prev) / prev) * 100;
  if (Math.abs(ch) < 0.5) return null;
  const up = ch > 0;
  const resolved: "result" | "cost" | "spend" =
    tone ?? (inverse ? "cost" : "result");
  let color = "text-zinc-500";
  if (resolved === "result") color = up ? "text-emerald-600" : "text-red-600";
  if (resolved === "cost") color = up ? "text-red-600" : "text-emerald-600";
  return (
    <span
      className={`ml-1 text-[11px] font-medium tabular-nums ${color}`}
      title={`%${formatNumber(Math.abs(ch), 1)}`}
    >
      {up ? "▲" : "▼"}
      {formatNumber(Math.abs(ch), 0)}%
    </span>
  );
}

export function Stat({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: string;
  delta?: ReactNode;
  /** Değerin altında küçük açıklama (ör. kıyas tabanı). */
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 text-base font-semibold">
        {value}
        {delta}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] text-zinc-400">{hint}</p> : null}
    </div>
  );
}

export function Th({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <th
      className={`whitespace-nowrap px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-zinc-500 ${right ? "text-right" : "text-left"}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <td className={`px-3 py-2 align-top tabular-nums ${right ? "text-right" : "text-left"}`}>
      {children}
    </td>
  );
}

/** Başlıklı kart — grafik ve tablo bölümleri. */
export function Card({
  title,
  note,
  right,
  children,
  flush,
}: {
  title: string;
  note?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  /** İçerik kenar boşluksuz (tablolar). */
  flush?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 px-5 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {note ? <p className="mt-0.5 text-[11px] text-zinc-500">{note}</p> : null}
        </div>
        {right}
      </header>
      <div className={flush ? "" : "px-5 py-4"}>{children}</div>
    </section>
  );
}

/** Hedef etiketi: renkli nokta + nötr metin. */
export function GoalTag({ goal, label }: { goal: AdGoal; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600">
      <span className="size-2 shrink-0 rounded-full" style={{ background: GOAL_COLOR[goal] }} />
      {label}
    </span>
  );
}

export type Segment = { key: string; label: string; value: number; color: string };

/**
 * Bir bütünün parçaları — uzun parçalı çubuk (28px). Payı sığan parçanın içine yazılır;
 * adlar ve tutarlar altındaki listede. `format` tutarı biçimler.
 */
export function SegmentedBar({
  segments,
  format,
  ariaLabel,
  activeKey,
  onSelect,
  showLegend = false,
}: {
  segments: Segment[];
  format: (v: number) => string;
  ariaLabel: string;
  /** Seçili olmayan segmentler soluk. */
  activeKey?: string | "all";
  onSelect?: (key: string) => void;
  /** Varsayılan kapalı — etiket bar içinde. */
  showLegend?: boolean;
}) {
  const parts = segments.filter((s) => s.value > 0);
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <p className="text-sm text-zinc-400">Bu dönemde harcama yok.</p>;
  const share = (v: number) => (v / total) * 100;
  return (
    <div>
      <div
        role="img"
        aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} %${Math.round(share(p.value))}`).join(", ")}`}
        className="flex h-9 w-full gap-0.5"
      >
        {parts.map((p) => {
          const pct = share(p.value);
          const dim =
            activeKey != null &&
            activeKey !== "all" &&
            activeKey !== p.key &&
            !p.key.startsWith(`${activeKey}-`);
          const label = `${p.label} · ${format(p.value)} · %${formatNumber(pct, 0)}`;
          const style = {
            width: `${pct}%`,
            background: p.color,
            color: inkOn(p.color),
            opacity: dim ? 0.28 : 1,
          };
          const inner =
            pct >= 14 ? (
              <span className="truncate">{label}</span>
            ) : pct >= 7 ? (
              <span className="truncate">%{Math.round(pct)}</span>
            ) : null;
          const cls =
            "flex min-w-[3px] items-center overflow-hidden rounded px-2 text-left text-[11px] font-semibold transition";
          return onSelect ? (
            <button
              key={p.key}
              type="button"
              title={label}
              onClick={() => onSelect(p.key)}
              className={cls}
              style={style}
            >
              {inner}
            </button>
          ) : (
            <div key={p.key} title={label} className={cls} style={style}>
              {inner}
            </div>
          );
        })}
      </div>
      {showLegend ? (
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2 text-xs">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
              <span className="text-zinc-600">{p.label}</span>
              <span className="font-semibold tabular-nums text-zinc-900">{format(p.value)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** İnce parçalı çubuk (8px) — tablo satırında, rakamlar yanında yazılıyken. */
export function ThinSegments({
  segments,
  ariaLabel,
}: {
  segments: Array<{ key: string; label: string; share: number; color: string }>;
  ariaLabel: string;
}) {
  const parts = segments.filter((s) => s.share > 0);
  if (parts.length === 0) return <span className="text-zinc-300">–</span>;
  return (
    <div
      role="img"
      aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} %${Math.round(p.share)}`).join(", ")}`}
      className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full"
    >
      {parts.map((p) => (
        <div
          key={p.key}
          title={`${p.label}: %${formatNumber(p.share, 1)}`}
          style={{ width: `${p.share}%`, background: p.color }}
        />
      ))}
    </div>
  );
}

/** Pay ölçeri: tutar + ince çubuk (tek oran, kendi bütününe göre). */
export function ShareMeter({ share, color = "#52525b" }: { share: number; color?: string }) {
  const w = Math.max(0, Math.min(100, share));
  return (
    <div className="mt-1 flex items-center justify-end gap-1.5" title={`Pay %${formatNumber(share, 1)}`}>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-zinc-100">
        <div className="h-full rounded-full" style={{ width: `${w}%`, background: color }} />
      </div>
      <span className="w-8 text-right text-[11px] text-zinc-500">%{formatNumber(share, 0)}</span>
    </div>
  );
}

export type RankedItem = { key: string; label: string; value: number | null; sub?: string };

/**
 * Sıralı yatay çubuklar: tek renk, değer çubuğun ucunda. `reference` grup ortalamasını
 * ince çizgiyle gösterir. Uzun adlar için dikey sütun yerine bu kullanılır.
 */
export function RankedBars({
  items,
  format,
  color,
  reference,
  referenceLabel,
  emptyText = "Bu dönemde veri yok.",
}: {
  items: RankedItem[];
  format: (v: number) => string;
  color: string;
  reference?: number | null;
  referenceLabel?: string;
  emptyText?: string;
}) {
  const rows = items.filter((i) => i.value != null && Number.isFinite(i.value)) as Array<
    RankedItem & { value: number }
  >;
  if (rows.length === 0) return <p className="text-sm text-zinc-400">{emptyText}</p>;
  const max = Math.max(...rows.map((r) => r.value), reference ?? 0);
  const w = (v: number) => (max > 0 ? Math.max(1.5, (v / max) * 100) : 0);
  return (
    <div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-xs sm:grid-cols-[minmax(0,15rem)_1fr_auto]">
            <span className="truncate text-zinc-700" title={r.label}>
              {r.label}
              {r.sub ? <span className="ml-1 text-zinc-400">{r.sub}</span> : null}
            </span>
            <span className="relative h-3" title={`${r.label}: ${format(r.value)}`}>
              <span
                className="absolute inset-y-0 left-0 rounded-r"
                style={{ width: `${w(r.value)}%`, background: color }}
              />
              {reference != null && reference > 0 ? (
                <span
                  className="absolute -inset-y-1 w-px bg-zinc-900"
                  style={{ left: `${w(reference)}%` }}
                  aria-hidden
                />
              ) : null}
            </span>
            <span className="min-w-[4.5rem] text-right font-semibold tabular-nums text-zinc-900">
              {format(r.value)}
            </span>
          </li>
        ))}
      </ul>
      {reference != null && reference > 0 && referenceLabel ? (
        <p className="mt-3 flex items-center gap-2 text-[11px] text-zinc-500">
          <span className="h-3 w-px bg-zinc-900" aria-hidden />
          {referenceLabel}: {format(reference)}
        </p>
      ) : null}
    </div>
  );
}

const INTEREST_TONE: Record<CreativeInterest, string> = {
  high: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  medium: "bg-zinc-100 text-zinc-600 ring-zinc-200",
  low: "bg-red-50 text-red-700 ring-red-200",
  insufficient: "bg-zinc-50 text-zinc-400 ring-zinc-200",
};

/**
 * Kreatif okuması — her kampanya, set ve reklam satırında. Rozet + her bileşenin
 * grup ortalamasına oranı (orta çizgi = ortalama, çubuk 2× ile sınırlı).
 */
export function CreativeCell({
  level,
  score,
  parts,
  values,
}: {
  level: CreativeInterest;
  score: number | null;
  parts: Record<CreativePart, number | null>;
  /** Ham oranlar (%): CTR, kanca, tutma, etkileşim. */
  values: { ctr: number | null; hook: number | null; hold: number | null; engagement: number | null };
}) {
  const rows: Array<{ label: string; value: number | null; ratio: number | null; digits: number }> = [
    { label: "CTR", value: values.ctr, ratio: parts.ctr, digits: 2 },
    { label: "Kanca", value: values.hook, ratio: parts.hook, digits: 1 },
    { label: "Tutma", value: values.hold, ratio: null, digits: 1 },
    { label: "Etkileşim", value: values.engagement, ratio: parts.engagement, digits: 2 },
  ];
  return (
    <div className="w-[12.5rem]">
      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${INTEREST_TONE[level]}`}>
        {CREATIVE_INTEREST_LABEL[level]}
        {score != null ? ` · ${formatNumber(score, 2)}×` : ""}
      </span>
      <ul className="mt-1.5 space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[3.4rem_3.2rem_1fr] items-center gap-1.5 text-[11px]">
            <span className="text-zinc-500">{r.label}</span>
            <span className="text-right tabular-nums text-zinc-800">{pct(r.value, r.digits)}</span>
            {r.ratio != null ? (
              <span
                className="relative block h-1.5 rounded-full bg-zinc-200"
                title={`${r.label}: grup ortalamasının ${formatNumber(r.ratio, 2)} katı`}
              >
                <span
                  className={`absolute inset-y-0 left-0 rounded-full ${r.ratio < 0.8 ? "bg-red-400" : r.ratio >= 1.15 ? "bg-emerald-500" : "bg-zinc-400"}`}
                  style={{ width: `${Math.min(100, (r.ratio / 2) * 100)}%` }}
                />
                <span className="absolute -inset-y-0.5 left-1/2 w-px bg-zinc-500" aria-hidden />
              </span>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export type FunnelStep = {
  key: string;
  label: string;
  value: number;
  /** Bir önceki adımdan geçiş oranı (%); ilk adımda null. */
  rate: number | null;
  /** Geçiş oranı için zayıf eşik (%). */
  weak?: number;
};

/** Huni: her adım kendi çubuğu; geçiş oranı ve zayıf eşik işareti yanında. */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const max = Math.max(...steps.map((s) => s.value), 0);
  if (max <= 0) return <p className="text-sm text-zinc-400">Huni adımları için veri yok.</p>;
  return (
    <ol className="space-y-2.5">
      {steps.map((s) => {
        const weak = s.rate != null && s.weak != null && s.rate < s.weak;
        return (
          <li key={s.key} className="grid grid-cols-[9.5rem_1fr_auto] items-center gap-3 text-xs">
            <span className="text-zinc-700">{s.label}</span>
            <span className="h-3" title={`${s.label}: ${formatNumber(s.value)}`}>
              <span
                className="block h-full rounded-r"
                style={{ width: `${Math.max(1.5, (s.value / max) * 100)}%`, background: GOAL_COLOR.sales }}
              />
            </span>
            <span className="flex min-w-[9rem] items-baseline justify-end gap-2">
              <span className="font-semibold tabular-nums text-zinc-900">{formatNumber(s.value)}</span>
              {s.rate != null ? (
                <span className={`tabular-nums ${weak ? "font-medium text-red-600" : "text-zinc-500"}`}>
                  {weak ? "⚠ " : ""}%{formatNumber(s.rate, 1)} geçiş
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Sekme çubuğu (istemci durumuyla). */
export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" className="flex flex-wrap gap-2 border-b border-zinc-200">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${active === t.id ? "border-zinc-900 font-semibold" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Tek sıra filtre düğmeleri (hedef filtresi). */
export function Pills<T extends string>({
  options,
  active,
  onChange,
  ariaLabel,
}: {
  options: ReadonlyArray<{ id: T; label: string; color?: string }>;
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={active === o.id}
          onClick={() => onChange(o.id)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${active === o.id ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400"}`}
        >
          {o.color ? <span className="size-2 rounded-full" style={{ background: o.color }} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}
