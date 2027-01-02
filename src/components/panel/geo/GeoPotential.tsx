"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import ExpandableTable from "@/components/panel/brand/ExpandableTable";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { btnSecondary, fieldClass, toolChip } from "@/components/panel/ds/buttons";
import { LoadError, pagePath, type DiscoveryState } from "@/components/panel/geo/shared";
import { formatYmdTr } from "@/lib/date/tr";
import { formatNumber } from "@/lib/panel/format";
import { INTENT_LABEL, queryKey, type PotentialQuery, type QueryIntent } from "@/lib/panel/geo-queries";

const FILTERS = ["all", "buy", "compare", "info", "other", "brand"] as const;

/** Google'da aranan, yapay zekaya da sorulması beklenen sorgular. */
export default function GeoPotential({
  rows,
  discovery,
  canEdit,
  pending,
  onRetry,
  onTrack,
}: {
  rows: PotentialQuery[];
  discovery: DiscoveryState;
  canEdit: boolean;
  pending: boolean;
  onRetry: () => void;
  onTrack: (query: string) => void;
}) {
  const [intent, setIntent] = useState<QueryIntent | "all">("all");
  const [text, setText] = useState("");

  if (discovery === "loading") {
    return <p role="status" className="text-sm text-panel-fg-secondary">Google sorguları yükleniyor…</p>;
  }
  if (discovery === "error" || discovery.search.status === "error") {
    return <LoadError text="Google sorguları okunamadı." onRetry={onRetry} />;
  }
  if (!discovery.search.data) {
    return (
      <EmptyState
        title="Search Console bağlı değil"
        description="Potansiyel sorgular markanın Google aramalarından çıkarılır. UTM & Entegrasyon sekmesinden Search Console adresini ekleyin."
      />
    );
  }

  const { from, to } = discovery.search.data;
  const needle = queryKey(text);
  const shown = rows.filter((r) => (intent === "all" || r.intent === intent) && queryKey(r.query).includes(needle));

  return (
    <div className="space-y-4">
      <p className="text-sm text-panel-fg-secondary">
        {formatYmdTr(from)} - {formatYmdTr(to)} arasındaki Google aramalarından seçildi. Yapay zekaya birebir bu sözlerle
        sorulduğu anlamına gelmez. Fırsat puanı bir tahmindir: talep 50, arama niyeti 30, Google sırası 20 puan.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Sorgularda ara"
          placeholder="Sorgularda ara"
          className={`${fieldClass} w-full sm:w-64`}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {FILTERS.map((f) => {
          const n = f === "all" ? rows.length : rows.filter((r) => r.intent === f).length;
          return n > 0 || f === "all" ? (
            <button key={f} type="button" aria-pressed={intent === f} className={toolChip(intent === f)} onClick={() => setIntent(f)}>
              {f === "all" ? "Tümü" : INTENT_LABEL[f]} ({n})
            </button>
          ) : null;
        })}
      </div>
      {shown.length === 0 ? (
        <EmptyState
          title="Sorgu bulunamadı"
          description={rows.length === 0 ? "Son 90 günde uygun bir Google sorgusu yok veya hepsi takipte." : "Filtreyi veya aramayı değiştirin."}
        />
      ) : (
        <ExpandableTable
          key={`${intent}|${needle}`}
          initial={20}
          headers={["Sorgu", "Niyet", "Fırsat", "Gösterim", "Tıklama", "Sıra", ...(canEdit ? [""] : [])]}
          numericCols={[2, 3, 4, 5]}
          rows={shown.map((r) => (
            <tr key={r.query}>
              <td className="min-w-52">
                <span className="font-medium text-panel-fg [overflow-wrap:anywhere]">{r.query}</span>
                <span className="block text-xs text-panel-fg-secondary [overflow-wrap:anywhere]">
                  {r.page ? pagePath(r.page) : "Sayfa bilgisi yok"}
                </span>
              </td>
              <td className="whitespace-nowrap">{INTENT_LABEL[r.intent]}</td>
              <td className="num font-semibold">{r.score}</td>
              <td className="num">{formatNumber(r.impressions)}</td>
              <td className="num">{formatNumber(r.clicks)}</td>
              <td className="num">{formatNumber(r.position, 1)}</td>
              {canEdit ? (
                <td className="text-right">
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={pending}
                    aria-label={`Takibe al: ${r.query}`}
                    onClick={() => onTrack(r.query)}
                  >
                    <Plus className="size-4" aria-hidden />
                    Takibe al
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        />
      )}
    </div>
  );
}
