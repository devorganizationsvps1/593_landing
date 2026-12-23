/**
 * Hedef / yönlendirmeye göre sonuç + maliyet etiketi
 * (hiyerarşi kartları ve kreatif analiz ortak).
 */
import {
  primaryConversions,
  tracksLpv,
  type AdDestination,
  type AdGoal,
  type TenantKind,
  type Totals,
} from "@/lib/panel/ads-control/core";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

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

/** Trafik / profil / bilinirlik: satış yerine ziyaret veya gösterim. */
function visitOutcome(
  goal: Exclude<AdGoal, "sales">,
  destination: AdDestination,
  t: Totals,
  money: (n: number) => string,
  mixed: boolean,
): OutcomeLabel {
  if (goal === "other") {
    const cpm = t.impressions > 0 ? (t.spend * 1000) / t.impressions : null;
    return {
      resultLabel: "Gösterim",
      resultValue: formatNumber(t.impressions),
      resultCount: t.impressions,
      yieldLabel: "CPM",
      yieldValue: cpm != null ? money(cpm) : "—",
      yieldSort: cpm,
    };
  }
  const clicks = t.linkClicks > 0 ? t.linkClicks : t.clicks;
  if (mixed) {
    // Web + Instagram setleri tek kampanyada: LPV yalnız web kısmında var, ortak taban tıklama.
    const cost = costOf(t.spend, clicks);
    return {
      resultLabel: "Ziyaret (tıklama)",
      resultValue: formatNumber(clicks),
      resultCount: clicks,
      yieldLabel: "Ziyaret maliyeti",
      yieldValue: cost != null ? money(cost) : "—",
      yieldSort: cost,
    };
  }
  if (goal === "traffic" && tracksLpv(goal, destination, t.lpv) && t.lpv > 0) {
    const cost = costOf(t.spend, t.lpv);
    return {
      resultLabel: "Web ziyareti (LPV)",
      resultValue: formatNumber(t.lpv),
      resultCount: t.lpv,
      yieldLabel: "Ziyaret maliyeti",
      yieldValue: cost != null ? money(cost) : "—",
      yieldSort: cost,
    };
  }
  const cost = costOf(t.spend, clicks);
  return {
    resultLabel: goal === "profile" ? "IG ziyareti" : "Bağlantı tıklaması",
    resultValue: formatNumber(clicks),
    resultCount: clicks,
    yieldLabel: goal === "profile" ? "IG ziyaret maliyeti" : "Tıklama maliyeti",
    yieldValue: cost != null ? money(cost) : "—",
    yieldSort: cost,
  };
}

export function outcomeLabel(
  kind: TenantKind,
  destination: AdDestination,
  t: Totals,
  currency?: string,
  goal: AdGoal = "sales",
  /** Kampanyada farklı yönlendirmeli setler var. */
  mixed = false,
): OutcomeLabel {
  const money = (n: number) => (currency ? formatTry(n, currency) : formatTry(n));
  if (goal !== "sales") return visitOutcome(goal, destination, t, money, mixed);
  const msg = t.messagingStarts;
  const form = t.formLeads;

  if (destination === "messaging" || (kind === "lead" && destination !== "website" && msg > 0 && form <= 0)) {
    const n = msg > 0 ? msg : primaryConversions(t, "messaging");
    const cpa = costOf(t.spend, n);
    return {
      resultLabel: "Mesaj",
      resultValue: formatConv(n),
      resultCount: n,
      yieldLabel: "Mesaj maliyeti",
      yieldValue: cpa != null ? money(cpa) : "—",
      yieldSort: cpa,
    };
  }
  if (destination === "form" || (kind === "lead" && destination !== "website" && form > 0)) {
    const n = form > 0 ? form : primaryConversions(t, "form");
    const cpa = costOf(t.spend, n);
    return {
      resultLabel: "Form lead",
      resultValue: formatConv(n),
      resultCount: n,
      yieldLabel: "Form maliyeti",
      yieldValue: cpa != null ? money(cpa) : "—",
      yieldSort: cpa,
    };
  }
  if (kind === "ecommerce") {
    const roas = t.spend > 0 && t.convValue > 0 ? t.convValue / t.spend : null;
    const cost = costOf(t.spend, t.conversions);
    // Ciro gelmiyorsa getiri hesaplanamaz; satış maliyeti yazılır.
    if (roas == null && cost != null) {
      return {
        resultLabel: "Satış",
        resultValue: formatConv(t.conversions),
        resultCount: t.conversions,
        yieldLabel: "Satış maliyeti",
        yieldValue: money(cost),
        yieldSort: cost,
      };
    }
    return {
      resultLabel: "Satış",
      resultValue: formatConv(t.conversions),
      resultCount: t.conversions,
      yieldLabel: "Getiri",
      yieldValue: roas != null ? `${formatNumber(roas, 2)}x` : "—",
      yieldSort: roas != null ? -roas : null,
    };
  }
  const n = primaryConversions(t, destination);
  const cpa = costOf(t.spend, n);
  return {
    resultLabel: destination === "website" ? "Site lead" : "Dönüşüm",
    resultValue: formatConv(n),
    resultCount: n,
    yieldLabel: destination === "website" ? "Lead maliyeti" : "CPA",
    yieldValue: cpa != null ? money(cpa) : "—",
    yieldSort: cpa,
  };
}
