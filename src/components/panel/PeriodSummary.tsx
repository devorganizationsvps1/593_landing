import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";

type PeriodSummaryProps = {
  periodLabel: string;
  currency?: string;
  spend: number;
  spendDelta: number | null;
  results: number;
  resultsDelta: number | null;
  resultLabel: string;
  costPerResult: number | null;
  costDelta: number | null;
  /** true → lead paneli (tam sayı); false → ecom */
  leadMode?: boolean;
  unknown?: boolean;
};

function deltaPhrase(
  delta: number | null,
  goodDirection: "up" | "down",
): string | null {
  if (delta == null || !Number.isFinite(delta)) return null;
  const abs = Math.abs(delta);
  if (abs < 0.5) return "önceki döneme göre yatay";
  const up = delta > 0;
  const good =
    (goodDirection === "up" && up) || (goodDirection === "down" && !up);
  const dir = up ? "yükseldi" : "düştü";
  const tone = good ? "olumlu" : "dikkat";
  return `önceki döneme göre %${formatNumber(abs, 0)} ${dir} (${tone})`;
}

/**
 * Sayfa başı otomatik dönem özeti — tek cümlelik durum kutusu.
 */
export function PeriodSummary({
  periodLabel,
  currency = "TRY",
  spend,
  spendDelta,
  results,
  resultsDelta,
  resultLabel,
  costPerResult,
  costDelta,
  leadMode = true,
  unknown = false,
}: PeriodSummaryProps) {
  if (unknown) {
    return (
      <aside className="rounded-panel-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
        <p className="font-medium text-zinc-800">Dönem özeti · {periodLabel}</p>
        <p className="mt-1">
          Kanallar şu an kontrol edilemiyor; rakamlar kasıtlı olarak boş
          bırakıldı.
        </p>
      </aside>
    );
  }

  const resultFmt = leadMode ? formatLead(results) : formatNumber(results, 0);
  const spendBit = deltaPhrase(spendDelta, "down");
  const resultBit = deltaPhrase(resultsDelta, "up");
  const costBit = deltaPhrase(costDelta, "down");

  const parts: string[] = [
    `${periodLabel} döneminde harcama ${formatTry(spend, currency)}${spendBit ? ` — ${spendBit}` : ""}.`,
    `${resultFmt} ${resultLabel.toLowerCase()} geldi${resultBit ? ` — ${resultBit}` : ""}.`,
  ];
  if (costPerResult != null && Number.isFinite(costPerResult)) {
    parts.push(
      `${resultLabel} maliyeti ${formatTry(costPerResult, currency)}${costBit ? ` — ${costBit}` : ""}.`,
    );
  } else if (spend > 0 && results <= 0) {
    parts.push(`Harcama var ancak ${resultLabel.toLowerCase()} yok — maliyet hesaplanamadı.`);
  }

  return (
    <aside
      className="rounded-panel-lg border border-zinc-200 bg-white px-4 py-3 shadow-panel sm:px-5"
      aria-label="Dönem özeti"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#e91825]">
        Dönem özeti
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-700">{parts.join(" ")}</p>
    </aside>
  );
}
