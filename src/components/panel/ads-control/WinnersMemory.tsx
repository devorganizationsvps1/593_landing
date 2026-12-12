"use client";

import type { WinnerItem, WinnerKind } from "@/lib/panel/ads-control/winners-memory";
import { formatTry } from "@/lib/panel/format";

const KIND_LABEL: Record<WinnerKind, string> = {
  meta_creative: "İyi kreatif",
  google_keyword_conv: "Dönüşüm kelimesi",
  google_keyword_ctr: "Yüksek CTR kelime",
  google_term_conv: "Dönüşüm arama terimi",
};

const KIND_ORDER: WinnerKind[] = [
  "meta_creative",
  "google_keyword_conv",
  "google_keyword_ctr",
  "google_term_conv",
];

/** Kalıcı kazanan hafızası — Meta kreatif / Google kelime-terim. */
export function WinnersMemory({
  items,
  currency,
  platform,
}: {
  items: WinnerItem[];
  currency: string;
  platform: "meta" | "google";
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/80 px-4 py-5">
        <h3 className="text-sm font-semibold text-zinc-900">Kazanan hafıza</h3>
        <p className="mt-1 text-sm text-zinc-500">
          {platform === "meta"
            ? "İyi giden kreatifler burada birikir; yeterli harcama ve sonuç görünce otomatik eklenir."
            : "Dönüşüm / yüksek CTR kelimeler ve terimler burada birikir."}
        </p>
      </div>
    );
  }

  const groups = KIND_ORDER.map((kind) => ({
    kind,
    rows: items.filter((i) => i.kind === kind),
  })).filter((g) => g.rows.length > 0);

  return (
    <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Kazanan hafıza</h3>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          {platform === "meta"
            ? "İyi performanslı kreatifler dönemler boyunca saklanır — yeniden kullan / ölçekle."
            : "İyi dönüşüm ve tıklama getiren kelimeler / terimler saklanır."}
        </p>
      </div>
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.kind}>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
              {KIND_LABEL[g.kind]} · {g.rows.length}
            </p>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {g.rows.map((w) => (
                <li
                  key={`${w.kind}:${w.id}`}
                  className="flex gap-3 rounded-xl border border-zinc-100 bg-zinc-50/80 p-2.5"
                >
                  {w.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={w.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      className="h-14 w-14 shrink-0 rounded-lg object-cover ring-1 ring-zinc-200"
                    />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-white text-[10px] font-medium text-zinc-400 ring-1 ring-zinc-200">
                      {platform === "meta" ? "Kreatif" : "Kelime"}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-sm font-semibold text-zinc-900"
                      title={w.name}
                    >
                      {w.name}
                    </p>
                    {w.parent ? (
                      <p className="truncate text-[11px] text-zinc-500" title={w.parent}>
                        {w.parent}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11px] tabular-nums text-zinc-700">
                      <span className="font-medium">{w.metricLabel}</span>{" "}
                      {w.metricValue}
                      <span className="text-zinc-400">
                        {" "}
                        · {formatTry(w.spend, currency)}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
