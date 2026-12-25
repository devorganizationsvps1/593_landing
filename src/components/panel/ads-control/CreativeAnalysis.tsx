"use client";

/**
 * Kreatif analiz — kazanan hafıza ile birleşik kart grid.
 * Kampanya/set/reklam hiyerarşisi ayrı sekmede kalır.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  CREATIVE_FORMAT_LABEL,
  type TenantKind,
} from "@/lib/panel/ads-control/core";
import {
  SCORE_LABEL,
  scoreCreatives,
  sortCreatives,
  type CreativeMetricRow,
  type CreativeScore,
  type CreativeScores,
  type CreativeSortKey,
  type ScoreTone,
} from "@/lib/panel/ads-control/creative-scores";
import { outcomeLabel } from "@/lib/panel/ads-control/outcome-label";
import type { WinnerItem } from "@/lib/panel/ads-control/winners-memory";
import { formatYmdTr } from "@/lib/date/tr";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { Card, Pills } from "@/components/panel/ads-control/ControlParts";
import { CreativeLinks } from "@/components/panel/ads-control/CreativeLinks";
import { WinnersMemory } from "@/components/panel/ads-control/WinnersMemory";

type FormatFilter = "all" | "video" | "image";

const TONE_BAR: Record<ScoreTone, string> = {
  good: "bg-emerald-500",
  mid: "bg-amber-400",
  bad: "bg-red-500",
  insufficient: "bg-zinc-200",
};

const TONE_TEXT: Record<ScoreTone, string> = {
  good: "text-emerald-700",
  mid: "text-amber-800",
  bad: "text-red-700",
  insufficient: "text-zinc-400",
};

function ScoreBar({
  label,
  score,
}: {
  label: string;
  score: CreativeScore;
}) {
  const pct = score.value ?? 0;
  return (
    <div className="group relative flex items-center gap-2 text-[11px]">
      <span className="w-[5.5rem] shrink-0 text-zinc-500">{label}</span>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-100">
        <div
          className={`h-full rounded-full transition-all ${TONE_BAR[score.tone]}`}
          style={{ width: score.value == null ? "0%" : `${Math.max(pct, 4)}%` }}
        />
      </div>
      <span
        className={`w-8 shrink-0 text-right tabular-nums font-medium ${TONE_TEXT[score.tone]}`}
      >
        {score.value == null ? "—" : score.value}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-20 mb-1 hidden w-56 rounded-lg bg-zinc-900 px-2.5 py-2 text-[10px] leading-snug text-white shadow-lg group-hover:block"
      >
        <span className="font-semibold">
          {label}
          {score.value != null ? `: ${score.value}` : ""}
        </span>
        <span className="mt-0.5 block font-normal text-zinc-300">{score.hint}</span>
      </span>
    </div>
  );
}

function KpiCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">
        {label}
      </p>
      <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-zinc-900">
        {value}
      </p>
    </div>
  );
}

type Share = { label: string; share: number };

const visibleShares = (items: Share[]) => items.filter((s) => s.share >= 0.5);

type Slide = { title: string; body: ReactNode };

/** Bölümler arası boşluk (gap-4), px. */
const SLIDE_GAP = 16;

/** Kart altındaki bölümler: kaydırarak ya da oklarla gezilir. */
function CardSlider({ slides }: { slides: Slide[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const go = (i: number) => {
    const el = track.current;
    el?.scrollTo({ left: i * (el.clientWidth + SLIDE_GAP) });
  };
  const arrow =
    "flex size-7 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 hover:border-zinc-400 disabled:opacity-35 disabled:hover:border-zinc-200";
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p aria-live="polite" className="min-w-0 truncate text-xs font-semibold text-zinc-800">
          {slides[index]?.title}
        </p>
        {slides.length > 1 ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Önceki bölüm"
              disabled={index === 0}
              onClick={() => go(index - 1)}
              className={arrow}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="text-[11px] tabular-nums text-zinc-500">
              {index + 1}/{slides.length}
            </span>
            <button
              type="button"
              aria-label="Sonraki bölüm"
              disabled={index === slides.length - 1}
              onClick={() => go(index + 1)}
              className={arrow}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / (el.clientWidth + SLIDE_GAP)));
        }}
        className="mt-2 flex gap-4 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] motion-safe:scroll-smooth [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div
            key={s.title}
            role="group"
            aria-label={s.title}
            aria-hidden={i !== index}
            className="w-full shrink-0 snap-start space-y-3"
          >
            {s.body}
          </div>
        ))}
      </div>
    </div>
  );
}

function ShareRows({
  title,
  items,
  limit = 3,
}: {
  title: string;
  items: Share[];
  limit?: number;
}) {
  const rows = visibleShares(items).slice(0, limit);
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.share), 1);
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">
        {title}
      </p>
      <ul className="mt-1 space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-2">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-zinc-700">{r.label}</span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-zinc-100">
                <div
                  className="h-full rounded-full bg-zinc-700"
                  style={{ width: `${Math.max((r.share / max) * 100, 6)}%` }}
                />
              </div>
            </div>
            <span className="text-right text-[11px] tabular-nums text-zinc-800">
              %{formatNumber(r.share, 0)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CreativeCard({
  row,
  scores,
  kind,
  currency,
  showVideoScores,
  winner,
}: {
  row: CreativeMetricRow;
  scores: CreativeScores;
  kind: TenantKind;
  currency: string;
  showVideoScores: boolean;
  winner?: WinnerItem | null;
}) {
  const t = row.totals;
  const out = outcomeLabel(row.resultKind ?? kind, row.destination, t, currency, row.goal);
  const formatLabel =
    row.format === "unknown"
      ? t.videoPlay >= 100
        ? "Video"
        : "Kreatif"
      : CREATIVE_FORMAT_LABEL[row.format];
  const ctr =
    t.impressions > 0
      ? ((t.linkClicks > 0 ? t.linkClicks : t.clicks) / t.impressions) * 100
      : null;

  const seg = row.topAudience?.segments;
  const slides: Slide[] = [
    {
      title: "Performans",
      body: (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-zinc-50 px-2.5 py-2">
            <KpiCell
              label={out.yieldLabel}
              value={
                kind === "ecommerce" && t.convValue > 0
                  ? t.spend > 0
                    ? `${formatNumber(t.convValue / t.spend, 2)}x`
                    : "—"
                  : out.yieldValue
              }
            />
            <KpiCell label="Harcama" value={formatTry(t.spend, currency)} />
            {ctr != null ? (
              <KpiCell label="Bağlantı TO" value={`%${formatNumber(ctr, 2)}`} />
            ) : null}
            <KpiCell label={out.resultLabel} value={out.resultValue} />
          </div>
          <div className="space-y-1.5">
            {showVideoScores ? (
              <>
                <ScoreBar label={SCORE_LABEL.hook} score={scores.hook} />
                <ScoreBar label={SCORE_LABEL.hold} score={scores.hold} />
              </>
            ) : null}
            <ScoreBar label={SCORE_LABEL.click} score={scores.click} />
            {(row.goal ?? "sales") === "sales" ? (
              <ScoreBar label={SCORE_LABEL.conversion} score={scores.conversion} />
            ) : null}
          </div>
        </>
      ),
    },
  ];
  if (seg && visibleShares([...seg.age, ...seg.gender]).length > 0) {
    slides.push({
      title: "Yaş ve cinsiyet",
      body: (
        <>
          <ShareRows title="Yaş" items={seg.age} />
          <ShareRows title="Cinsiyet" items={seg.gender} />
        </>
      ),
    });
  }
  if (seg && visibleShares([...seg.placement, ...seg.device]).length > 0) {
    slides.push({
      title: "Yerleşim ve cihaz",
      body: (
        <>
          <ShareRows title="Yerleşim" items={seg.placement} limit={2} />
          <ShareRows title="Cihaz" items={seg.device} limit={2} />
        </>
      ),
    });
  }
  if (slides.length === 1 && row.topAudience?.summary) {
    slides.push({
      title: "Kitle",
      body: <p className="text-[11px] text-zinc-600">{row.topAudience.summary}</p>,
    });
  }

  return (
    <article
      className={`overflow-hidden rounded-xl border bg-white shadow-sm ${
        winner ? "border-zinc-900/20 ring-1 ring-zinc-900/10" : "border-zinc-200"
      }`}
    >
      <div className="relative aspect-[4/5] bg-zinc-100">
        {row.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={row.thumbnailUrl}
            alt=""
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-zinc-400">
            Önizleme yok
          </div>
        )}
        {winner ? (
          <span className="absolute left-2 top-2 rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-white">
            İyi kreatif
          </span>
        ) : null}
        <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {formatLabel}
        </span>
      </div>
      <div className="space-y-3 p-3">
        <div>
          <p
            className="line-clamp-2 text-xs font-medium leading-snug text-zinc-900"
            title={row.name}
          >
            {row.name}
          </p>
          {row.parent ? (
            <p className="mt-0.5 truncate text-[10px] text-zinc-400" title={row.parent}>
              {row.parent}
            </p>
          ) : null}
        </div>

        <CardSlider slides={slides} />

        <CreativeLinks permalinkUrl={row.permalinkUrl} adsManagerUrl={row.adsManagerUrl} />

        {row.changeWindow ? (
          <p className="border-t border-zinc-100 pt-2 text-[11px] text-zinc-500">
            Son değişiklik{" "}
            <span className="font-medium text-zinc-700">
              {formatYmdTr(row.changeWindow.at)}
              {row.changeWindow.since ? "+" : ""}
            </span>
            {" · "}
            {row.changeWindow.kind === "creative"
              ? "Kreatif"
              : row.changeWindow.kind === "structure"
                ? "Yapı"
                : "Güncelleme"}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function CreativeAnalysis({
  rows,
  kind,
  currency,
  minSpend,
  platform,
  winners = [],
}: {
  rows: CreativeMetricRow[];
  kind: TenantKind;
  currency: string;
  minSpend: number;
  platform: "meta" | "google";
  winners?: WinnerItem[];
}) {
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [sort, setSort] = useState<CreativeSortKey>(platform === "meta" ? "hook" : "click");

  const metaWinners = useMemo(
    () => winners.filter((w) => w.kind === "meta_creative"),
    [winners],
  );
  const googleWinners = useMemo(
    () => winners.filter((w) => w.kind !== "meta_creative"),
    [winners],
  );

  const winnerById = useMemo(() => {
    const map = new Map<string, WinnerItem>();
    for (const w of metaWinners) map.set(w.id, w);
    return map;
  }, [metaWinners]);

  const scoreMap = useMemo(
    () => scoreCreatives(rows, kind, minSpend),
    [rows, kind, minSpend],
  );

  // Görselde kanca puanı yoktur; bu filtrede tıklamaya göre sıralanır.
  const hookAvailable = platform === "meta" && formatFilter !== "image";
  const activeSort: CreativeSortKey = sort === "hook" && !hookAvailable ? "click" : sort;

  const filtered = useMemo(() => {
    let list = rows;
    if (formatFilter === "video") {
      list = list.filter(
        (r) => r.format === "video" || (r.format === "unknown" && r.totals.videoPlay >= 100),
      );
    } else if (formatFilter === "image") {
      list = list.filter(
        (r) =>
          r.format === "image" ||
          (r.format === "unknown" && r.totals.videoPlay < 100),
      );
    }
    return sortCreatives(list, activeSort, scoreMap, kind);
  }, [rows, formatFilter, activeSort, scoreMap, kind]);

  const showVideoScores = platform === "meta";
  const showFormatFilter = platform === "meta";
  const rowIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const winnerCount = (platform === "meta" ? metaWinners : googleWinners).filter(
    (w) => rowIds.has(w.id),
  ).length;

  return (
    <section id="creative-analysis" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Kreatif analiz</h3>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            {platform === "meta"
              ? "Kazanan hafıza + dönem kreatifleri · akran yüzdelik puanı"
              : "Dönem reklamları · akran yüzdelik puanı"}
            {winnerCount > 0 ? ` · ${winnerCount} kazanan` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showFormatFilter ? (
            <Pills
              ariaLabel="Format filtresi"
              active={formatFilter}
              onChange={setFormatFilter}
              options={[
                { id: "all" as FormatFilter, label: "Tümü" },
                { id: "video" as FormatFilter, label: "Video" },
                { id: "image" as FormatFilter, label: "Görsel" },
              ]}
            />
          ) : null}
          <div className="flex items-center gap-2 sm:ml-2">
            <span className="text-xs text-zinc-500">Sırala</span>
            <Pills
              ariaLabel="Yüksekten düşüğe sırala"
              active={activeSort}
              onChange={setSort}
              options={[
                { id: "spend" as CreativeSortKey, label: "Harcama" },
                ...(hookAvailable
                  ? [{ id: "hook" as CreativeSortKey, label: "Kanca" }]
                  : []),
                { id: "click" as CreativeSortKey, label: "Tıklama" },
                { id: "conversion" as CreativeSortKey, label: "Dönüşüm" },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Google: kelime/terim kazananları kreatif kartına map olmaz — aynı sekmede göster */}
      {platform === "google" ? (
        <WinnersMemory items={googleWinners} currency={currency} platform="google" />
      ) : null}

      {rows.length === 0 ? (
        <Card title="Dönem kreatifleri" note="Seçili dönemde reklam yok">
          <p className="px-5 py-6 text-sm text-zinc-500">
            Bu dönemde harcaması olan reklam bulunamadı.
            {platform === "meta" && metaWinners.length > 0
              ? " Kazanan hafızadaki kreatifler dönem dışı da saklanır."
              : ""}
          </p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.slice(0, 24).map((row) => {
            const scores = scoreMap.get(row.id);
            if (!scores) return null;
            return (
              <CreativeCard
                key={row.id}
                row={row}
                scores={scores}
                kind={kind}
                currency={currency}
                winner={winnerById.get(row.id) ?? null}
                showVideoScores={
                  showVideoScores &&
                  (row.format === "video" ||
                    (row.format === "unknown" && row.totals.videoPlay >= 100))
                }
              />
            );
          })}
        </div>
      )}
      {filtered.length > 24 ? (
        <p className="text-center text-[11px] text-zinc-400">
          İlk 24 / {filtered.length} kreatif · sıralamayı değiştirerek diğerlerini görün
        </p>
      ) : null}
    </section>
  );
}
