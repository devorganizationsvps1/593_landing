"use client";

/**
 * Kreatif analiz kart ızgarası — Meta / Google kontrol panellerine gömülü.
 * SPEC §4.2 + §6.1 (grid); sol menü / ayrı sayfa yok.
 */
import { useMemo, useState } from "react";
import {
  CREATIVE_FORMAT_LABEL,
  type TenantKind,
} from "@/lib/panel/ads-control/core";
import {
  SCORE_LABEL,
  scoreCreatives,
  type CreativeMetricRow,
  type CreativeScore,
  type CreativeScores,
  type ScoreTone,
} from "@/lib/panel/ads-control/creative-scores";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { Card, Pills } from "@/components/panel/ads-control/ControlParts";

type FormatFilter = "all" | "video" | "image";
type SortKey = "spend" | "hook" | "click" | "conversion";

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

function MetricLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="text-zinc-500">{label}</span>
      <span className="rounded bg-zinc-50 px-1.5 py-0.5 tabular-nums text-zinc-800 ring-1 ring-zinc-100">
        {value}
      </span>
    </div>
  );
}

function CreativeCard({
  row,
  scores,
  kind,
  currency,
  showVideoScores,
}: {
  row: CreativeMetricRow;
  scores: CreativeScores;
  kind: TenantKind;
  currency: string;
  showVideoScores: boolean;
}) {
  const formatLabel =
    row.format === "unknown"
      ? row.totals.videoPlay >= 100
        ? "Video"
        : "Kreatif"
      : CREATIVE_FORMAT_LABEL[row.format];
  const ctr =
    row.totals.impressions > 0
      ? ((row.totals.linkClicks > 0 ? row.totals.linkClicks : row.totals.clicks) /
          row.totals.impressions) *
        100
      : null;

  return (
    <article className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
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
        <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {formatLabel}
        </span>
      </div>
      <div className="space-y-2 p-3">
        <p className="truncate text-xs font-medium text-zinc-900" title={row.name}>
          {row.name}
        </p>
        {row.parent ? (
          <p className="truncate text-[10px] text-zinc-400" title={row.parent}>
            {row.parent}
          </p>
        ) : null}
        <div className="space-y-1.5 border-t border-zinc-100 pt-2">
          {kind === "ecommerce" && row.totals.convValue > 0 ? (
            <MetricLine
              label="ROAS"
              value={
                row.totals.spend > 0
                  ? `${formatNumber(row.totals.convValue / row.totals.spend, 2)}x`
                  : "—"
              }
            />
          ) : null}
          <MetricLine label="Harcama" value={formatTry(row.totals.spend, currency)} />
          {ctr != null ? (
            <MetricLine label="Bağlantı TO" value={`%${formatNumber(ctr, 2)}`} />
          ) : null}
        </div>
        <div className="space-y-1.5 border-t border-zinc-100 pt-2">
          {showVideoScores ? (
            <>
              <ScoreBar label={SCORE_LABEL.hook} score={scores.hook} />
              <ScoreBar label={SCORE_LABEL.hold} score={scores.hold} />
            </>
          ) : null}
          <ScoreBar label={SCORE_LABEL.click} score={scores.click} />
          <ScoreBar label={SCORE_LABEL.conversion} score={scores.conversion} />
        </div>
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
}: {
  rows: CreativeMetricRow[];
  kind: TenantKind;
  currency: string;
  minSpend: number;
  /** Meta: kanca/tutma; Google: yalnızca tıklama/dönüşüm. */
  platform: "meta" | "google";
}) {
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [sort, setSort] = useState<SortKey>(platform === "meta" ? "hook" : "click");

  const scoreMap = useMemo(
    () => scoreCreatives(rows, kind, minSpend),
    [rows, kind, minSpend],
  );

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
    const scoreVal = (id: string, key: SortKey): number => {
      if (key === "spend") {
        return rows.find((r) => r.id === id)?.totals.spend ?? 0;
      }
      return scoreMap.get(id)?.[key]?.value ?? -1;
    };
    return [...list].sort((a, b) => scoreVal(b.id, sort) - scoreVal(a.id, sort));
  }, [rows, formatFilter, sort, scoreMap]);

  const showVideoScores = platform === "meta";
  const showFormatFilter = platform === "meta";

  if (rows.length === 0) {
    return (
      <Card title="Kreatif analiz" note="Seçili dönemde reklam yok">
        <p className="px-5 py-6 text-sm text-zinc-500">
          Bu dönemde harcaması olan reklam bulunamadı.
        </p>
      </Card>
    );
  }

  return (
    <section id="creative-analysis" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Kreatif analiz</h3>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Akran yüzdelik puanı · yetersiz veri: gösterim &lt; 1.000 veya harcama &lt;{" "}
            {formatTry(minSpend, currency)}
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
          <Pills
            ariaLabel="Sıralama"
            active={sort}
            onChange={setSort}
            options={[
              { id: "spend" as SortKey, label: "Harcama" },
              ...(showVideoScores
                ? [{ id: "hook" as SortKey, label: "Kanca" }]
                : []),
              { id: "click" as SortKey, label: "Tıklama" },
              { id: "conversion" as SortKey, label: "Dönüşüm" },
            ]}
          />
        </div>
      </div>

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
              showVideoScores={
                showVideoScores &&
                (row.format === "video" ||
                  (row.format === "unknown" && row.totals.videoPlay >= 100))
              }
            />
          );
        })}
      </div>
      {filtered.length > 24 ? (
        <p className="text-center text-[11px] text-zinc-400">
          İlk 24 / {filtered.length} kreatif · sıralamayı değiştirerek diğerlerini görün
        </p>
      ) : null}
    </section>
  );
}
