"use client";

/**
 * Kreatif analiz — kazanan hafıza ile birleşik kart grid.
 * Kampanya/set/reklam hiyerarşisi ayrı sekmede kalır.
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
import { outcomeLabel } from "@/lib/panel/ads-control/outcome-label";
import type { WinnerItem } from "@/lib/panel/ads-control/winners-memory";
import { formatYmdTr } from "@/lib/date/tr";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { Card, Pills } from "@/components/panel/ads-control/ControlParts";
import { WinnersMemory } from "@/components/panel/ads-control/WinnersMemory";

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

function ShareRows({
  title,
  items,
  limit = 3,
}: {
  title: string;
  items: Array<{ label: string; share: number }>;
  limit?: number;
}) {
  const rows = items.filter((s) => s.share >= 0.5).slice(0, limit);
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

        <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-zinc-50 px-2.5 py-2">
          {kind === "ecommerce" && t.convValue > 0 ? (
            <KpiCell
              label={out.yieldLabel}
              value={
                t.spend > 0
                  ? `${formatNumber(t.convValue / t.spend, 2)}x`
                  : "—"
              }
            />
          ) : (
            <KpiCell label={out.yieldLabel} value={out.yieldValue} />
          )}
          <KpiCell label="Harcama" value={formatTry(t.spend, currency)} />
          {ctr != null ? (
            <KpiCell label="Bağlantı TO" value={`%${formatNumber(ctr, 2)}`} />
          ) : null}
          <KpiCell label={out.resultLabel} value={out.resultValue} />
        </div>

        {row.topAudience ? (
          <div className="space-y-2 border-t border-zinc-100 pt-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
              Kitle
            </p>
            <ShareRows title="Yaş" items={row.topAudience.segments.age} />
            <ShareRows
              title="Cinsiyet"
              items={row.topAudience.segments.gender}
            />
            <ShareRows
              title="Yerleşim"
              items={row.topAudience.segments.placement}
              limit={2}
            />
            <ShareRows
              title="Cihaz"
              items={row.topAudience.segments.device}
              limit={2}
            />
            {row.topAudience.segments.age.length +
              row.topAudience.segments.gender.length +
              row.topAudience.segments.placement.length +
              row.topAudience.segments.device.length ===
            0 ? (
              <p className="text-[11px] text-zinc-600">
                {row.topAudience.summary}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-1.5 border-t border-zinc-100 pt-2.5">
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
  const [sort, setSort] = useState<SortKey>(platform === "meta" ? "hook" : "click");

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
    const scoreVal = (row: CreativeMetricRow, key: SortKey): number => {
      if (key === "spend") return row.totals.spend;
      return scoreMap.get(row.id)?.[key]?.value ?? -1;
    };
    return [...list].sort((a, b) => {
      const wa = winnerById.has(a.id) ? 1 : 0;
      const wb = winnerById.has(b.id) ? 1 : 0;
      if (wb !== wa) return wb - wa;
      return scoreVal(b, sort) - scoreVal(a, sort);
    });
  }, [rows, formatFilter, sort, scoreMap, winnerById]);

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
