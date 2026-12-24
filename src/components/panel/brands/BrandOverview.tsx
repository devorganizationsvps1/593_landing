import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Coins,
  Copy,
  MousePointer2,
  Percent,
  Plus,
  Share2,
  Target,
  Zap,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { Delta } from "@/components/panel/ads-control/ControlParts";
import BrandCampaignTable, {
  PROVIDER_LABEL,
  ProviderMark,
  controlHref,
} from "@/components/panel/brands/BrandCampaignTable";
import BrandTrendCard from "@/components/panel/brands/BrandTrendCard";
import { StatCard, StatusPill } from "@/components/panel/brands/brand-parts";
import { campaignCountText, type AdProvider, type CampaignCount } from "@/lib/panel/campaign-status";
import type {
  BrandCampaignRow,
  BrandTotals,
  ConversionPart,
  SetupStep,
  TrendPoint,
} from "@/lib/panel/brand-overview";
import { formatConv, formatNumber, formatRate, formatTry } from "@/lib/panel/format";

export type ChannelRow = {
  provider: AdProvider;
  /** off = markada kapalı, none = hesap eşleşmemiş. */
  state: "connected" | "none" | "off";
  /** null: dönem verisi alınamadı. */
  spend: number | null;
};

const CHANNEL_STATE = {
  connected: ["ok", "Bağlı"],
  none: ["warn", "Bağlı değil"],
  off: ["muted", "Kullanılmıyor"],
} as const;

const TOP_CAMPAIGNS = 5;

export default function BrandOverview({
  slug,
  currency,
  periodLabel,
  totals,
  previous,
  trend,
  channels,
  campaigns,
  campaignCount,
  conversions,
  notes,
  setup,
  attention,
}: {
  slug: string;
  currency: string;
  periodLabel: string;
  /** null: iki kanaldan da veri alınamadı (0 değil). */
  totals: BrandTotals | null;
  /** Aynı uzunlukta önceki dönem; verisi yoksa null. */
  previous: BrandTotals | null;
  trend: TrendPoint[];
  channels: ChannelRow[];
  campaigns: BrandCampaignRow[];
  campaignCount: CampaignCount;
  conversions: ConversionPart[];
  /** Rakamların kapsamı: karşılaştırma dönemi, saat dilimi, eksik kanal. */
  notes: string[];
  setup: { steps: SetupStep[]; pct: number };
  attention: ReactNode;
}) {
  const active = campaigns.filter((c) => c.state === "active");
  const count = campaignCountText(campaignCount);
  const catalog = `/kampanyalar?marka=${encodeURIComponent(slug)}`;
  const note = (cur: number | null | undefined, prev: number | null | undefined, tone: "result" | "spend") =>
    cur != null && prev ? (
      <span className="inline-flex flex-wrap items-center gap-1.5 [&_[data-delta]]:ml-0">
        <Delta cur={cur} prev={prev} tone={tone} />
        <span className="whitespace-nowrap text-xs text-panel-fg-secondary">
          {Math.abs(cur / prev - 1) < 0.005 ? "Önceki dönemle aynı" : "Önceki döneme göre"}
        </span>
      </span>
    ) : (
      <span className="text-xs text-panel-fg-secondary">Karşılaştırma verisi yok</span>
    );

  return (
    <div className="space-y-4">
      <PeriodFilterBar boxed showCompare={false} label={periodLabel} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_272px]">
        <div className="min-w-0 space-y-4">
          <dl className="grid gap-3 sm:grid-cols-2 sm:gap-4 2xl:grid-cols-4">
            <StatCard
              compact
              icon={Coins}
              tone="bg-red-100 text-panel-accent"
              highlight
              label="Toplam harcama"
              value={totals ? formatTry(totals.spend, currency) : "Veri yok"}
              note={note(totals?.spend, previous?.spend, "spend")}
            />
            <StatCard
              compact
              icon={Target}
              tone="bg-violet-50 text-violet-700"
              label="Dönüşüm"
              title="Meta ve Google dönüşümlerinin toplamı; türleri aşağıdaki dağılımda"
              value={totals ? formatConv(totals.conv) : "Veri yok"}
              note={note(totals?.conv, previous?.conv, "result")}
            />
            <StatCard
              compact
              icon={MousePointer2}
              tone="bg-blue-50 text-blue-600"
              label="Tıklama"
              value={totals ? formatNumber(totals.clicks) : "Veri yok"}
              note={note(totals?.clicks, previous?.clicks, "result")}
            />
            <StatCard
              compact
              icon={Percent}
              tone="bg-sky-50 text-sky-600"
              label="CTR"
              title="Toplam tıklama / toplam gösterim. Meta'da bağlantı tıklaması sayılır."
              value={totals?.ctr != null ? formatRate(totals.ctr) : "Veri yok"}
              note={note(totals?.ctr, previous?.ctr, "result")}
            />
          </dl>
          {notes.length ? (
            <ul className="space-y-0.5 px-1 text-xs text-panel-fg-secondary">
              {notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          ) : null}
          <ConversionBreakdown parts={conversions} />

          <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <BrandTrendCard days={trend} currency={currency} />
            <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
              <h3 className="text-base font-bold tracking-tight text-panel-fg">Reklam Kanalları</h3>
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-1">
                {channels.map((c) => {
                  const [tone, label] = CHANNEL_STATE[c.state];
                  return (
                    <li key={c.provider}>
                      <Link
                        href={controlHref(c.provider, slug)}
                        className="flex items-center gap-3 rounded-panel-md border border-panel-border px-3 py-3 transition hover:border-panel-border-strong hover:bg-panel-surface-muted"
                      >
                        <ProviderMark provider={c.provider} className="size-8" />
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="block text-sm font-semibold text-panel-fg">{PROVIDER_LABEL[c.provider]}</span>
                          <StatusPill tone={tone}>{label}</StatusPill>
                        </span>
                        <span className="text-right">
                          <span className="block text-sm font-bold tabular-nums text-panel-fg">{c.spend == null ? "Veri yok" : formatTry(c.spend, currency)}</span>
                          <span className="block text-xs text-panel-fg-secondary">Harcama</span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-panel-fg-secondary" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold tracking-tight text-panel-fg" title={count.title}>
                  Aktif Reklam Kampanyaları ({count.value})
                </h3>
                <p className="text-xs text-panel-fg-secondary">
                  {campaignCount.known.length
                    ? `Durum kaynağı: ${campaignCount.known.map((p) => PROVIDER_LABEL[p]).join(", ")} · ${campaignCount.delivering} tanesi gösterim alıyor`
                    : "Platform durumu okunamadı"}
                </p>
              </div>
              <a href="#kampanyalar" className="inline-flex items-center gap-1.5 text-sm font-semibold text-panel-accent hover:underline">
                Tümünü Gör
                <ArrowRight className="size-4" aria-hidden />
              </a>
            </div>
            <BrandCampaignTable
              rows={active.slice(0, TOP_CAMPAIGNS)}
              slug={slug}
              currency={currency}
              emptyText={
                campaignCount.known.length
                  ? "Reklam platformunda aktif kampanya yok."
                  : `${count.title}. Aktif kampanyalar durum okununca listelenir.`
              }
            />
          </section>

          {attention}
        </div>

        <aside className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-bold tracking-tight text-panel-fg">
              <Zap className="size-5 fill-panel-accent text-panel-accent" aria-hidden />
              Hızlı İşlemler
            </h3>
            <ul className="mt-2">
              <Shortcut icon={Plus} href={`${catalog}&yeni=1`}>Yeni ajans kampanyası</Shortcut>
              <Shortcut icon={Copy} href={catalog}>Ajans kampanyasını kopyala</Shortcut>
              <Shortcut icon={Share2} href="/paylasimlar">Paylaşım hazırla</Shortcut>
              <Shortcut icon={CalendarDays} href={`${catalog}&gorunum=takvim`}>Ajans kampanya takvimi</Shortcut>
              <Shortcut icon={ChartNoAxesColumn} href="#rapor">Performans raporu</Shortcut>
            </ul>
          </section>
          <SetupCard {...setup} />
        </aside>
      </div>
    </div>
  );
}

function ConversionBreakdown({ parts }: { parts: ConversionPart[] }) {
  if (parts.length === 0) return null;
  return (
    <section className="rounded-panel-lg border border-panel-border bg-panel-surface px-4 py-3.5 shadow-panel sm:px-5">
      <h3 className="text-sm font-bold tracking-tight text-panel-fg">Dönüşüm dağılımı</h3>
      <ul className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2.5">
        {parts.map((p) => (
          <li key={`${p.provider}-${p.label}`} className="flex items-center gap-2 text-sm text-panel-fg">
            <ProviderMark provider={p.provider} className="size-4" />
            {p.label}
            <span className="font-bold tabular-nums">{formatConv(p.count)}</span>
          </li>
        ))}
      </ul>
      {new Set(parts.map((p) => p.provider)).size > 1 ? (
        <p className="mt-2.5 text-xs text-panel-fg-secondary">
          Meta ve Google kendi atıf kurallarıyla sayar; aynı dönüşüm iki kanalda da görünebilir.
        </p>
      ) : null}
    </section>
  );
}

function Shortcut({ icon: Icon, href, children }: { icon: LucideIcon; href: string; children: ReactNode }) {
  const className =
    "flex min-h-10 items-center gap-3 rounded-lg px-1 text-sm font-medium text-panel-fg transition hover:bg-panel-surface-muted";
  const body = (
    <>
      <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
      {children}
    </>
  );
  // Sekme adresleri düz bağlantı olmalı: next/link hashchange olayını tetiklemez.
  return <li>{href.startsWith("#") ? <a href={href} className={className}>{body}</a> : <Link href={href} className={className}>{body}</Link>}</li>;
}

const STEP = {
  ok: [CircleCheck, "text-emerald-600", "Tamam"],
  missing: [CircleAlert, "text-panel-critical", "Eksik"],
  unknown: [CircleHelp, "text-panel-fg-secondary", "Kontrol edilemedi"],
} as const;

export function SetupSteps({ steps, details = false }: { steps: SetupStep[]; details?: boolean }) {
  return (
    <ul className="space-y-2.5">
      {steps.map((s) => {
        const [Icon, tone, label] = STEP[s.status];
        return (
          <li key={s.key} className="flex items-start gap-2.5 text-sm text-panel-fg" title={s.detail ?? undefined}>
            <Icon className={`mt-0.5 size-[18px] shrink-0 ${tone}`} role="img" aria-label={label} />
            <span className="min-w-0">
              {s.label}
              {details && s.detail ? <span className="block text-xs text-panel-fg-secondary">{s.detail}</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function SetupCard({ steps, pct }: { steps: SetupStep[]; pct: number }) {
  const missing = steps.filter((s) => s.status === "missing");
  // Otomatik kontroller UTM sekmesinde açıklanır, diğerleri ayarlardan tamamlanır.
  const target = missing.some((s) => s.key === "accounts" || s.key === "client")
    ? "#ayarlar"
    : missing.some((s) => s.key !== "budget")
      ? "#baglanti"
      : "#butce";
  return (
    <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
      <h3 className="flex items-center gap-2 text-base font-bold tracking-tight text-panel-fg">
        <CircleCheck className="size-5 text-emerald-600" aria-hidden />
        Kurulum &amp; Entegrasyon
      </h3>
      <div className="mt-3 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="Kurulum"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-emerald-50"
        >
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm font-semibold tabular-nums text-panel-fg">%{pct}</span>
      </div>
      <div className="mt-4">
        <SetupSteps steps={steps} />
      </div>
      {missing.length > 0 ? (
        <a
          href={target}
          className="mt-4 flex min-h-11 items-center justify-center rounded-panel-md border border-red-200 bg-red-50 text-sm font-semibold text-red-700 transition hover:bg-red-100"
        >
          Eksikleri tamamla
        </a>
      ) : null}
    </section>
  );
}
