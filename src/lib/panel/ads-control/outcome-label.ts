/**
 * Hedef / yönlendirmeye göre sonuç + maliyet etiketi
 * (hiyerarşi kartları ve kreatif analiz ortak).
 */
import {
  primaryConversions,
  type AdDestination,
  type TenantKind,
  type Totals,
} from "@/lib/panel/ads-control/core";
import { formatNumber, formatTry } from "@/lib/panel/format";

function costOf(spend: number, count: number): number | null {
  return count > 0 ? spend / count : null;
}

export type OutcomeLabel = {
  resultLabel: string;
  resultValue: string;
  resultCount: number;
  yieldLabel: string;
  yieldValue: string;
  /** Sıralama için ham maliyet (düşük = iyi); ROAS için negatif getiri. */
  yieldSort: number | null;
};

export function outcomeLabel(
  kind: TenantKind,
  destination: AdDestination,
  t: Totals,
  currency?: string,
): OutcomeLabel {
  const money = (n: number) => (currency ? formatTry(n, currency) : formatTry(n));
  const msg = t.messagingStarts;
  const form = t.formLeads;

  if (destination === "messaging" || (kind === "lead" && msg > 0 && form <= 0)) {
    const n = msg > 0 ? msg : primaryConversions(t, "messaging");
    const cpa = costOf(t.spend, n);
    return {
      resultLabel: "Mesaj",
      resultValue: formatNumber(n, 1),
      resultCount: n,
      yieldLabel: "Mesaj maliyeti",
      yieldValue: cpa != null ? money(cpa) : "—",
      yieldSort: cpa,
    };
  }
  if (destination === "form" || (kind === "lead" && form > 0)) {
    const n = form > 0 ? form : primaryConversions(t, "form");
    const cpa = costOf(t.spend, n);
    return {
      resultLabel: "Form lead",
      resultValue: formatNumber(n, 1),
      resultCount: n,
      yieldLabel: "Form maliyeti",
      yieldValue: cpa != null ? money(cpa) : "—",
      yieldSort: cpa,
    };
  }
  if (kind === "ecommerce") {
    const roas = t.spend > 0 && t.convValue > 0 ? t.convValue / t.spend : null;
    return {
      resultLabel: "Satış",
      resultValue: formatNumber(t.conversions, 1),
      resultCount: t.conversions,
      yieldLabel: "Getiri",
      yieldValue: roas != null ? `${formatNumber(roas, 2)}x` : "—",
      yieldSort: roas != null ? -roas : null,
    };
  }
  const n = primaryConversions(t, destination);
  const cpa = costOf(t.spend, n);
  return {
    resultLabel: "Dönüşüm",
    resultValue: formatNumber(n, 1),
    resultCount: n,
    yieldLabel: "CPA",
    yieldValue: cpa != null ? money(cpa) : "—",
    yieldSort: cpa,
  };
}
