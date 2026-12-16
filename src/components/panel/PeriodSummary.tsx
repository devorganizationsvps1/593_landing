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
  bestCampaign?: { name: string; leads: number } | null;
  /** Lead kırılımı gibi tek cümle. Karşılaştırma metninden önce gelir. */
  detail?: string | null;
};

/**
 * Sayfa başı dönem özeti — karşılaştırma + en iyi kampanya.
 */
export function PeriodSummary({
  periodLabel,
  currency = "TRY",
  spend,
  results,
  resultsDelta,
  resultLabel,
  leadMode = true,
  unknown = false,
  bestCampaign,
  detail = null,
}: PeriodSummaryProps) {
  if (unknown) {
    return (
      <aside className="rounded-panel-md border border-panel-border bg-panel-surface-muted px-4 py-3 text-sm text-panel-fg-secondary">
        Kanallar henüz bağlanamadı; rakamlar boş bırakıldı.
      </aside>
    );
  }

  const resultFmt = leadMode ? formatLead(results) : formatNumber(results, 0);
  const delta =
    resultsDelta != null && Number.isFinite(resultsDelta)
      ? Math.abs(resultsDelta)
      : null;
  const deltaVerb =
    resultsDelta == null
      ? null
      : resultsDelta >= 0
        ? "arttı"
        : "azaldı";
  const deltaPct =
    delta != null
      ? new Intl.NumberFormat("tr-TR", {
          style: "percent",
          maximumFractionDigits: 1,
          signDisplay: "exceptZero",
        }).format(resultsDelta! / 100)
      : null;

  let text = `${periodLabel} döneminde ${formatTry(spend, currency)} harcandı ve ${resultFmt} ${resultLabel.toLowerCase()} geldi.`;
  if (detail) text += ` ${detail}`;
  if (deltaVerb && deltaPct) {
    text += ` Önceki döneme göre ${resultLabel.toLowerCase()} ${deltaPct} ${deltaVerb}.`;
  }
  if (bestCampaign && bestCampaign.leads > 0) {
    text += ` En çok ${resultLabel.toLowerCase()} getiren kampanya: ${bestCampaign.name} (${formatLead(bestCampaign.leads)}).`;
  }

  return (
    <aside
      className="rounded-panel-lg border border-panel-border bg-panel-surface px-4 py-3 shadow-panel sm:px-5"
      aria-label="Dönem özeti"
    >
      <p className="text-sm leading-relaxed text-panel-fg">{text}</p>
    </aside>
  );
}
