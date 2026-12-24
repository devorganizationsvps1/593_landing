"use client";

/**
 * Kontrol ekranı sunum bileşenleri — hesaplama yok, yalnızca görüntü.
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  Coins,
  Eye,
  FileText,
  Heart,
  Lock,
  MessageCircle,
  MousePointer2,
  Percent,
  Radio,
  Repeat2,
  ShoppingCart,
  Store,
  Tag,
  Target,
  TrendingUp,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import SelectBox from "@/components/panel/ds/SelectBox";
import { SocialIcon } from "@/components/panel/ds/social-icons";
import type { Finding, Severity } from "@/lib/panel/ads-control/rules";
import { RULE_THRESHOLDS } from "@/lib/panel/ads-control/rules";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { inkOn, STACK, type Segment } from "./ControlParts";

export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Kritik",
  warning: "Uyarı",
  info: "Bilgi",
  positive: "İyi",
};

export const SEVERITY_PILL: Record<Severity, string> = {
  critical: "bg-red-50 text-red-700 ring-red-200",
  warning: "bg-amber-50 text-amber-800 ring-amber-200",
  info: "bg-zinc-100 text-zinc-600 ring-zinc-200",
  positive: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

const LEVEL_LABEL: Record<"campaign" | "adset" | "ad", string> = {
  campaign: "Kampanya",
  adset: "Set",
  ad: "Reklam",
};

/** Yazılı önem etiketi — nokta yerine. */
export function SeverityLabel({ severity }: { severity: Severity }) {
  return (
    <span
      className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${SEVERITY_PILL[severity]}`}
    >
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export function LevelBadge({
  level,
}: {
  level: "campaign" | "adset" | "ad";
}) {
  return (
    <span className="inline-flex rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-600">
      {LEVEL_LABEL[level]}
    </span>
  );
}

export function ReadOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-600">
      <Lock className="size-3.5" aria-hidden strokeWidth={2} />
      Salt okunur
    </span>
  );
}

/** Sayfa başlığı: platform simgesi, ad ve salt okunur rozeti. */
export function AdsHeader({ mark, title, right }: { mark: ReactNode; title: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        {mark}
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-[28px] font-bold leading-tight tracking-tight text-zinc-900">{title}</h2>
            <ReadOnlyBadge />
          </div>
          <p className="text-sm text-zinc-600">Performans ve optimizasyon merkezi</p>
        </div>
      </div>
      {right}
    </div>
  );
}

/** Marka seçici. */
export function BrandSelect({
  value,
  options,
  onChange,
  ariaLabel = "Marka",
}: {
  value: string;
  options: Array<{ slug: string; name: string }>;
  onChange: (slug: string) => void;
  ariaLabel?: string;
}) {
  return (
    <SelectBox
      icon={Store}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full sm:w-72"
    >
      {options.map((b) => (
        <option key={b.slug} value={b.slug}>
          {b.name}
        </option>
      ))}
    </SelectBox>
  );
}

/**
 * Delta: sonuç ↑ yeşil / ↓ kırmızı; maliyet ↑ kırmızı / ↓ yeşil;
 * harcama her zaman gri. Ok gerçek yönü gösterir.
 */
export function MetricDelta({
  cur,
  prev,
  tone = "result",
}: {
  cur: number | null;
  prev: number | null;
  /** result | cost | spend(neutral) */
  tone?: "result" | "cost" | "spend";
}) {
  if (cur == null || prev == null || prev === 0) return null;
  const ch = ((cur - prev) / prev) * 100;
  if (Math.abs(ch) < 0.5) return null;
  const up = ch > 0;
  let color = "text-zinc-500";
  if (tone === "result") color = up ? "text-emerald-600" : "text-red-600";
  if (tone === "cost") color = up ? "text-red-600" : "text-emerald-600";
  return (
    <span
      className={`ml-1 text-[11px] font-medium tabular-nums ${color}`}
      title={`%${formatNumber(Math.abs(ch), 1)}`}
    >
      {up ? "+" : "−"}%{formatNumber(Math.abs(ch), 0)}
    </span>
  );
}

/** Oran / maliyet: önce → sonra; yüzde tooltip'te. */
export function BeforeAfter({
  prev,
  cur,
  format,
  tone = "result",
}: {
  prev: number | null;
  cur: number | null;
  format: (n: number) => string;
  tone?: "result" | "cost" | "spend";
}) {
  if (cur == null) return <span className="text-zinc-400">—</span>;
  if (prev == null) return <span className="tabular-nums">{format(cur)}</span>;
  const ch = prev !== 0 ? ((cur - prev) / prev) * 100 : null;
  return (
    <span
      className="tabular-nums"
      title={ch != null ? `%${formatNumber(ch, 1)}` : undefined}
    >
      <span className="text-zinc-400">{format(prev)}</span>
      <span className="mx-1 text-zinc-300">→</span>
      <span className="font-semibold text-zinc-900">{format(cur)}</span>
      <MetricDelta cur={cur} prev={prev} tone={tone} />
    </span>
  );
}

/** Eşik çizgili değer çubuğu. */
export function ThresholdBar({
  value,
  threshold,
  format,
  higherIsWorse = true,
}: {
  value: number;
  threshold: number;
  format: (n: number) => string;
  higherIsWorse?: boolean;
}) {
  const max = Math.max(value, threshold, 0.0001) * 1.15;
  const vPct = Math.min(100, (value / max) * 100);
  const tPct = Math.min(100, (threshold / max) * 100);
  const bad = higherIsWorse ? value >= threshold : value <= threshold;
  return (
    <div className="mt-1.5" title={`Değer ${format(value)} · eşik ${format(threshold)}`}>
      <div className="relative h-2 rounded-full bg-zinc-100">
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${bad ? "bg-red-400" : "bg-emerald-500"}`}
          style={{ width: `${vPct}%` }}
        />
        <span
          className="absolute -top-0.5 bottom-[-2px] w-0.5 bg-zinc-900"
          style={{ left: `${tPct}%` }}
          aria-hidden
        />
      </div>
      <p className="mt-1 flex justify-between text-[10px] text-zinc-500">
        <span>{format(value)}</span>
        <span>eşik {format(threshold)}</span>
      </p>
    </div>
  );
}

/** İki noktalı mini trend (önceki → şimdi). */
export function MiniTrend({
  label,
  prev,
  cur,
  format,
  tone = "result",
}: {
  label: string;
  prev: number | null;
  cur: number | null;
  format: (n: number) => string;
  tone?: "result" | "cost";
}) {
  if (cur == null && prev == null) return null;
  const a = prev ?? cur ?? 0;
  const b = cur ?? prev ?? 0;
  const max = Math.max(a, b, 0.0001);
  return (
    <div className="min-w-[5.5rem]">
      <p className="text-[10px] font-medium text-zinc-500">{label}</p>
      <svg viewBox="0 0 64 28" className="mt-0.5 h-7 w-full" aria-hidden>
        <line x1="4" y1="24" x2="60" y2="24" stroke="#e4e4e7" strokeWidth="1" />
        <polyline
          fill="none"
          stroke="#a1a1aa"
          strokeWidth="1.5"
          points={`8,${24 - (a / max) * 18} 56,${24 - (b / max) * 18}`}
        />
        <circle cx="8" cy={24 - (a / max) * 18} r="2" fill="#a1a1aa" />
        <circle cx="56" cy={24 - (b / max) * 18} r="2.5" fill="#27272a" />
      </svg>
      <p className="text-[10px] tabular-nums text-zinc-600">
        {prev != null ? format(prev) : "—"} → {cur != null ? format(cur) : "—"}
        <MetricDelta cur={cur} prev={prev} tone={tone} />
      </p>
    </div>
  );
}

/** Bilinen teşhis kodlarından eşik / trend görseli (hesap değiştirmez). */
export function findingExtras(
  f: Finding,
  opts?: {
    ctr?: number | null;
    prevCtr?: number | null;
    frequency?: number | null;
    prevFrequency?: number | null;
    cpm?: number | null;
    prevCpm?: number | null;
    remarketing?: boolean;
  },
): {
  gauge?: { value: number; threshold: number; format: (n: number) => string; higherIsWorse: boolean };
  trends?: Array<{
    label: string;
    prev: number | null;
    cur: number | null;
    format: (n: number) => string;
    tone: "result" | "cost";
  }>;
} {
  const T = RULE_THRESHOLDS;
  const pctF = (n: number) => `%${formatNumber(n, 1)}`;
  const numF = (n: number) => formatNumber(n, 2);

  if (f.code === "freq-limit" || f.code === "freq-high") {
    const limit = opts?.remarketing ? T.freqRemarketing : T.freqNew;
    if (opts?.frequency != null) {
      return {
        gauge: {
          value: opts.frequency,
          threshold: limit,
          format: numF,
          higherIsWorse: true,
        },
      };
    }
  }
  if (f.code === "hook-weak" && /Hook rate %([\d.,]+)/.test(f.title)) {
    const m = f.title.match(/Hook rate %([\d.,]+)/);
    const v = m ? Number(m[1]!.replace(",", ".")) : null;
    if (v != null) {
      return {
        gauge: {
          value: v,
          threshold: T.hookWeak,
          format: pctF,
          higherIsWorse: false,
        },
      };
    }
  }
  if (f.code === "link-ctr-weak" || f.code === "ctr-half-of-avg") {
    if (opts?.ctr != null) {
      return {
        gauge: {
          value: opts.ctr,
          threshold: T.weakLinkCtr,
          format: pctF,
          higherIsWorse: false,
        },
      };
    }
  }
  if (f.code === "traffic-lpv-leak") {
    const m = f.title.match(/%([\d.,]+)/);
    const v = m ? Number(m[1]!.replace(",", ".")) : null;
    if (v != null) {
      return {
        gauge: {
          value: v,
          threshold: T.lpvRateWeak,
          format: pctF,
          higherIsWorse: false,
        },
      };
    }
  }

  const trendCodes = new Set([
    "creative-fatigue",
    "delivery-shift",
    "creative-no-interest",
    "ctr-up-freq-up",
    "ctr-up-freq-flat",
    "freq-up-ctr-flat",
    "cpm-up-ctr-flat",
    "cpm-up-ctr-down",
    "cpm-down-ctr-down",
    "cpm-down-ctr-up",
    "ctr-drop",
  ]);
  if (trendCodes.has(f.code)) {
    const trends: Array<{
      label: string;
      prev: number | null;
      cur: number | null;
      format: (n: number) => string;
      tone: "result" | "cost";
    }> = [];
    if (opts?.ctr != null || opts?.prevCtr != null) {
      trends.push({
        label: "CTR",
        prev: opts?.prevCtr ?? null,
        cur: opts?.ctr ?? null,
        format: pctF,
        tone: "result",
      });
    }
    if (
      f.code.startsWith("cpm-") &&
      (opts?.cpm != null || opts?.prevCpm != null)
    ) {
      trends.push({
        label: "CPM",
        prev: opts?.prevCpm ?? null,
        cur: opts?.cpm ?? null,
        format: (n) => formatNumber(n, 0),
        tone: "cost",
      });
    } else if (opts?.frequency != null || opts?.prevFrequency != null) {
      trends.push({
        label: "Sıklık",
        prev: opts?.prevFrequency ?? null,
        cur: opts?.frequency ?? null,
        format: numF,
        tone: "cost",
      });
    }
    if (trends.length) return { trends };
  }
  return {};
}

export type ActionItem = {
  key: string;
  entityId?: string;
  level: "campaign" | "adset" | "ad";
  name: string;
  severity: Severity;
  spend: number;
  title: string;
  action: string;
  currency: string;
  metaUrl?: string | null;
  finding?: Finding;
  extrasOpts?: Parameters<typeof findingExtras>[1];
};

/** Aynı aksiyon metnini paylaşan satırları gruplar. */
export function ActionQueue({
  items,
  compareNote,
}: {
  items: ActionItem[];
  compareNote?: string;
}) {
  const [done, setDone] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const map = new Map<string, ActionItem[]>();
    for (const it of items) {
      const k = it.action;
      map.set(k, [...(map.get(k) ?? []), it]);
    }
    return [...map.entries()];
  }, [items]);

  if (items.length === 0) return null;

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-900">Önce bunlara bak</h3>
        {compareNote ? (
          <p className="text-[11px] text-zinc-500">{compareNote}</p>
        ) : null}
      </div>
      <div className="mt-3 space-y-4">
        {groups.map(([action, rows]) => (
          <div key={action}>
            {rows.length > 1 ? (
              <p className="mb-2 text-[11px] font-medium text-zinc-500">
                Ortak aksiyon · {rows.length} satır
              </p>
            ) : null}
            <ul className="space-y-2.5">
              {rows.map((a) => {
                const extras = a.finding
                  ? findingExtras(a.finding, a.extrasOpts)
                  : {};
                const isDone = !!done[a.key];
                return (
                  <li
                    key={a.key}
                    id={a.entityId ? `entity-${a.entityId}` : undefined}
                    className={`rounded-xl border px-3 py-2.5 ${isDone ? "border-zinc-100 bg-zinc-50/80 opacity-70" : "border-zinc-200 bg-white"}`}
                  >
                    <div className="flex flex-wrap items-start gap-2">
                      <SeverityLabel severity={a.severity} />
                      <LevelBadge level={a.level} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-zinc-900">
                          {a.name}
                          <span className="ml-2 text-xs font-medium tabular-nums text-zinc-500">
                            {formatTry(a.spend, a.currency)}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-700">{a.title}</p>
                        {extras.gauge ? (
                          <ThresholdBar {...extras.gauge} />
                        ) : null}
                        {extras.trends?.length ? (
                          <div className="mt-2 flex flex-wrap gap-4">
                            {extras.trends.map((t) => (
                              <MiniTrend key={t.label} {...t} />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-zinc-50 px-2.5 py-2">
                      <p className="min-w-0 flex-1 text-xs text-zinc-600">
                        → {a.action}
                      </p>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-zinc-600">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={(e) =>
                            setDone((d) => ({ ...d, [a.key]: e.target.checked }))
                          }
                          className="size-3.5 rounded border-zinc-300"
                        />
                        Yapıldı
                      </label>
                      {a.metaUrl ? (
                        <a
                          href={a.metaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-semibold text-[#0866FF] hover:underline"
                        >
                          Meta&apos;da aç
                        </a>
                      ) : a.entityId ? (
                        <a
                          href={`#entity-${a.entityId}`}
                          className="text-[11px] font-semibold text-zinc-700 hover:underline"
                          onClick={() => {
                            const el = document.getElementById(
                              `entity-${a.entityId}`,
                            );
                            el?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            });
                          }}
                        >
                          Karta git
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Teşhis satırı — kampanya kartı / önce bak ortak. */
export function FindingBlock({
  findings,
  extrasOpts,
}: {
  findings: Finding[];
  extrasOpts?: Parameters<typeof findingExtras>[1];
}) {
  const sorted = [...findings]
    .filter((f) => f.severity === "critical" || f.severity === "warning")
    .sort((a, b) => {
      const r = { critical: 0, warning: 1, info: 2, positive: 3 };
      return r[a.severity] - r[b.severity];
    });
  if (sorted.length === 0) {
    return <p className="text-sm text-zinc-400">Kritik teşhis yok.</p>;
  }
  return (
    <ul className="space-y-2.5">
      {sorted.map((f) => {
        const extras = findingExtras(f, extrasOpts);
        return (
          <li
            key={f.code}
            className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <SeverityLabel severity={f.severity} />
              <span className="text-sm font-medium text-zinc-900">{f.title}</span>
            </div>
            {extras.gauge ? <ThresholdBar {...extras.gauge} /> : null}
            {extras.trends?.length ? (
              <div className="mt-2 flex flex-wrap gap-4">
                {extras.trends.map((t) => (
                  <MiniTrend key={t.label} {...t} />
                ))}
              </div>
            ) : null}
            <div className="mt-2 rounded-lg bg-zinc-50 px-2.5 py-2 text-xs text-zinc-600">
              → {f.action}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Yığılmış harcama barı — segment içi etiket; legend yok;
 * seçili olmayanlar soluk; başlık dışarıda verilir.
 */
export function SpendDistributionBar({
  segments,
  format,
  activeKey,
  onSelect,
  ariaLabel,
}: {
  segments: Segment[];
  format: (v: number) => string;
  activeKey?: string | "all";
  onSelect?: (key: string) => void;
  ariaLabel: string;
}) {
  const parts = segments.filter((s) => s.value > 0);
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) {
    return <p className="text-sm text-zinc-400">Bu dönemde harcama yok.</p>;
  }
  const share = (v: number) => (v / total) * 100;

  return (
    <div
      role="img"
      aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} %${Math.round(share(p.value))}`).join(", ")}`}
      className="flex h-9 w-full gap-0.5"
    >
      {parts.map((p) => {
        const dim =
          activeKey != null &&
          activeKey !== "all" &&
          activeKey !== p.key;
        const pct = share(p.value);
        const label = `${p.label} · ${format(p.value)} · %${formatNumber(pct, 0)}`;
        return (
          <button
            key={p.key}
            type="button"
            title={label}
            onClick={() => onSelect?.(p.key)}
            className="flex min-w-[3px] items-center overflow-hidden rounded px-2 text-left text-[11px] font-semibold transition"
            style={{
              width: `${pct}%`,
              background: p.color,
              color: inkOn(p.color),
              opacity: dim ? 0.28 : 1,
            }}
          >
            {pct >= 14 ? (
              <span className="truncate">{label}</span>
            ) : pct >= 7 ? (
              <span className="truncate">%{Math.round(pct)}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Karar rozetleri ve karar filtresi — Meta ve Google aynı tonları kullanır. */
export const DECISION_CLASS: Record<"scale" | "keep" | "fix" | "close" | "wait", string> = {
  scale: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  keep: "bg-sky-50 text-sky-800 ring-sky-200",
  fix: "bg-amber-50 text-amber-900 ring-amber-200",
  close: "bg-red-50 text-red-700 ring-red-200",
  wait: "bg-zinc-100 text-zinc-600 ring-zinc-200",
};

/** Karar düğmeleri: adet + harcama; seçili karara tekrar basmak filtreyi kaldırır. */
export function DecisionFilter<D extends keyof typeof DECISION_CLASS>({
  items,
  labels,
  active,
  onChange,
  format,
}: {
  items: Array<{ id: D; count: number; cost: number }>;
  labels: Record<D, string>;
  active: D | "all";
  onChange: (id: D | "all") => void;
  format: (n: number) => string;
}) {
  if (items.length < 2) return null;
  return (
    <div role="group" aria-label="Karar filtresi" className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-zinc-500">Karar:</span>
      {items.map((d) => (
        <button
          key={d.id}
          type="button"
          aria-pressed={active === d.id}
          onClick={() => onChange(active === d.id ? "all" : d.id)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs ring-1 transition-opacity ${DECISION_CLASS[d.id]} ${active === d.id ? "ring-2 ring-current" : active === "all" ? "" : "opacity-60 hover:opacity-100"}`}
        >
          <span className="font-semibold">
            {labels[d.id]} <span className="tabular-nums">{d.count}</span>
          </span>
          <span className="tabular-nums">{format(d.cost)}</span>
        </button>
      ))}
    </div>
  );
}

/** Satır sayılı sekme çubuğu; dar ekranda yana kayar. Panel kimliği `${idPrefix}-panel`. */
export function CountTabs<T extends string>({
  tabs,
  active,
  onChange,
  idPrefix,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; count?: number }>;
  active: T;
  onChange: (id: T) => void;
  idPrefix: string;
}) {
  return (
    <div role="tablist" aria-label="Analiz seviyesi" className="flex gap-1 overflow-x-auto border-b border-zinc-200">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${t.id}`}
          aria-selected={active === t.id}
          aria-controls={`${idPrefix}-panel`}
          onClick={() => onChange(t.id)}
          className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${active === t.id ? "border-[var(--ads-accent)] font-semibold text-[var(--ads-accent)]" : "border-transparent text-zinc-600 hover:text-zinc-900"}`}
        >
          {t.label}
          {t.count != null ? (
            <span className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${active === t.id ? "bg-[var(--ads-soft)]" : "bg-zinc-100 text-zinc-600"}`}>{t.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export type KpiItem = { label: string; value: string; delta?: ReactNode; hint?: string };

type KpiTone = "accent" | "orange" | "gray";
const TILE: Record<KpiTone, string> = {
  accent: "bg-[var(--ads-soft)] text-[var(--ads-accent)]",
  orange: "bg-orange-50 text-orange-600",
  gray: "bg-zinc-100 text-zinc-700",
};

/** Metrik adına göre simge; yalnız süs, tanınmayan ad nötr simge alır. */
function kpiIcon(label: string): { icon: LucideIcon | "instagram"; tone: KpiTone } {
  const l = label.toLocaleLowerCase("tr");
  // Türkçe küçültme "Instagram"ı "ınstagram" yapar.
  if (/[ıi]nstagram/.test(l)) return { icon: "instagram", tone: "orange" };
  if (/^(harcama|maliyet)$/.test(l)) return { icon: Wallet, tone: "accent" };
  if (l.includes("tbm")) return { icon: Tag, tone: "accent" };
  if (/maliyet|cpa|cpm|ebm/.test(l)) return { icon: Coins, tone: "orange" };
  if (/roas|ciro/.test(l)) return { icon: TrendingUp, tone: "accent" };
  if (l.includes("form")) return { icon: FileText, tone: "gray" };
  if (l.includes("mesaj")) return { icon: MessageCircle, tone: "accent" };
  if (l.includes("satın alma")) return { icon: ShoppingCart, tone: "accent" };
  if (/oran|cvr|ulaşma/.test(l) && !l.includes("etkileşim")) return { icon: Percent, tone: "accent" };
  if (/ctr|tıklama/.test(l)) return { icon: MousePointer2, tone: "accent" };
  if (l.includes("etkileşim")) return { icon: Heart, tone: "orange" };
  if (l.includes("sıklık")) return { icon: Repeat2, tone: "gray" };
  if (/gösterim|ziyaret/.test(l)) return { icon: Eye, tone: "accent" };
  if (/dönüşüm|lead/.test(l)) return { icon: Target, tone: "accent" };
  return { icon: Radio, tone: "gray" };
}

/** Uyarı sayısı rozeti; önem yazıyla da belirtilir. */
export function WarnPill({ critical = false, children }: { critical?: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ${critical ? "bg-red-50 text-red-700" : "bg-orange-50 text-orange-800"}`}
    >
      <TriangleAlert className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
      {children}
    </span>
  );
}

/** Hedef başına KPI kutuları; ilk kutu (harcama) vurgulu. */
export function KpiPanel({
  label,
  sub,
  color,
  items,
  warnLabel,
  emptyLabel,
  onWarnClick,
}: {
  label: string;
  sub: string;
  color: string;
  items: KpiItem[];
  /** Uyarı düğmesi metni; yoksa `emptyLabel` yazılır. */
  warnLabel: string | null;
  emptyLabel: string;
  onWarnClick: () => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold text-zinc-900">
          <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />
          {label}
          <span className="text-[13px] font-normal text-zinc-600">{sub}</span>
        </p>
        {warnLabel ? (
          <button type="button" onClick={onWarnClick} className="rounded-lg transition hover:brightness-95">
            <WarnPill>{warnLabel}</WarnPill>
          </button>
        ) : (
          <span className="text-xs text-zinc-500">{emptyLabel}</span>
        )}
      </div>
      <dl
        className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[repeat(var(--kpis),minmax(0,1fr))]"
        style={{ "--kpis": items.length } as CSSProperties}
      >
        {items.map((k, i) => {
          const { icon: Icon, tone } = kpiIcon(k.label);
          return (
            <div
              key={k.label}
              className={`rounded-2xl border p-4 shadow-panel ${i === 0 ? "border-[color-mix(in_srgb,var(--ads-accent)_35%,white)] bg-[var(--ads-soft)]" : "border-zinc-200 bg-white"}`}
            >
              <dt className="text-[13px] leading-snug text-zinc-700">
                <span className={`mb-2.5 flex size-10 items-center justify-center rounded-xl ${i === 0 ? "bg-white text-[var(--ads-accent)]" : TILE[tone]}`} aria-hidden>
                  {Icon === "instagram" ? (
                    <SocialIcon platform="instagram" className="size-5" />
                  ) : (
                    <Icon className="size-5" strokeWidth={1.9} />
                  )}
                </span>
                {k.label}
              </dt>
              <dd className={`mt-0.5 text-[22px] font-bold leading-tight tracking-tight tabular-nums text-zinc-900 ${STACK}`}>
                <span className="whitespace-nowrap">{k.value}</span>
                {k.delta}
              </dd>
              {k.hint ? <dd className="mt-1.5 text-[11px] leading-snug text-zinc-500">{k.hint}</dd> : null}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function comparePeriodNote(
  startDate: string,
  endDate: string,
): string {
  const a = Date.parse(startDate);
  const b = Date.parse(endDate);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return "Önceki döneme göre";
  const days = Math.round((b - a) / 86_400_000) + 1;
  if (days <= 1) return "Önceki 1 güne göre";
  return `Önceki ${days} güne göre`;
}

export function metaAdsUrl(opts: {
  accountId: string | null | undefined;
  level: "campaign" | "adset" | "ad";
  entityId: string;
}): string | null {
  if (!opts.accountId) return null;
  const act = opts.accountId.replace(/^act_/, "");
  const base = `https://adsmanager.facebook.com/adsmanager/manage`;
  if (opts.level === "campaign") {
    return `${base}/campaigns?act=${act}&selected_campaign_ids=${opts.entityId}`;
  }
  if (opts.level === "adset") {
    return `${base}/adsets?act=${act}&selected_adset_ids=${opts.entityId}`;
  }
  return `${base}/ads?act=${act}&selected_ad_ids=${opts.entityId}`;
}

export function dashOr(value: string | null | undefined): string {
  if (value == null || value === "" || value === "undefined") return "—";
  return value;
}
