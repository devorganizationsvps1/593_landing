/** Marka genel bakışı: olumlu gelişmeler ve kampanya sırası (saf hesap). */
import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";
import { costPerLead, displayCampaignName, metaLeads } from "@/lib/panel/metrics/lead";
import { readsAsTraffic } from "@/lib/panel/meta-traffic";
import type { PresentationModel } from "@/lib/panel/presentation";

export type OverviewCampaign = {
  key: string;
  name: string;
  display: string;
  channel: "Meta" | "Google";
  spend: number;
  clicks: number;
  /** Satış / lead. */
  result: number;
  cost: number | null;
  /** Trafik reklamı: satış yerine tıklama okunur. */
  traffic: boolean;
};

/** Yayındaki kampanyalar, en çok sonuç getiren üstte; eşitlikte harcama. */
export function overviewCampaigns(model: PresentationModel): OverviewCampaign[] {
  const ecommerce = model.tenantType === "ecommerce";
  return (["meta", "google"] as const)
    .flatMap((id) =>
      model[id].campaigns.map((c): OverviewCampaign => {
        const result =
          id === "meta" && !ecommerce
            ? metaLeads({ messages: c.messages, formLeads: c.formLeads, conv: c.conv })
            : c.conv;
        return {
          key: `${id}-${c.campaignId ?? c.campaign}`,
          name: c.campaign,
          display: displayCampaignName(c.campaign) || c.campaign,
          channel: id === "meta" ? "Meta" : "Google",
          spend: c.spend,
          clicks: c.clicks,
          result,
          cost: costPerLead(c.spend, result),
          traffic: id === "meta" && readsAsTraffic(c, ecommerce),
        };
      }),
    )
    .sort((a, b) => b.result - a.result || b.spend - a.spend);
}

/** Bu oranın altındaki değişim gelişme sayılmaz (%). */
const MIN_CHANGE = 5;
/** İki dönemde de bu kadar sonuç yoksa oran anlamlı değildir. */
const MIN_RESULTS = 5;
const MIN_CLICKS = 100;

export type Highlight = { key: string; text: string; detail: string };

/**
 * "Bu dönem iyi gidenler": sıra ve eşikler sabittir, döneme göre seçilmez.
 * Yalnız gerçek iyileşme girer; iyileşme yoksa liste boştur.
 */
export function buildHighlights(model: PresentationModel, max = 3): Highlight[] {
  const ecommerce = model.tenantType === "ecommerce";
  const money = (n: number) => formatTry(n, model.currency);
  const pct = (n: number) => `%${formatNumber(Math.abs(n), 0)}`;
  const change = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : 0);
  const out: Highlight[] = [];
  const { prev } = model;

  if (model.convComparable && Math.min(model.totalConv, prev.conv) >= MIN_RESULTS) {
    const d = change(model.totalConv, prev.conv);
    const count = (n: number) => (ecommerce ? formatNumber(n) : formatLead(n));
    if (d >= MIN_CHANGE)
      out.push({
        key: "result",
        text: `${ecommerce ? "Satış" : "Lead"} ${pct(d)} arttı`,
        detail: `${count(prev.conv)} → ${count(model.totalConv)}`,
      });
  }

  // Lead markada maliyet yalnız Meta'dan okunur (genel bakıştaki kutuyla aynı).
  const [spend, results, prevSpend, prevResults] = ecommerce
    ? [model.totalSpend, model.totalConv, prev.spend, prev.conv]
    : model.meta.status === "unknown"
      ? [0, 0, 0, 0]
      : [model.meta.spend, model.meta.conv, model.meta.prevSpend, model.meta.prevConv];
  if (Math.min(results, prevResults) >= MIN_RESULTS && spend > 0 && prevSpend > 0) {
    const [cost, prevCost] = [spend / results, prevSpend / prevResults];
    const d = change(cost, prevCost);
    if (d <= -MIN_CHANGE)
      out.push({
        key: "cost",
        text: `${ecommerce ? "Satış" : "Meta lead"} maliyeti ${pct(d)} düştü`,
        detail: `${money(prevCost)} → ${money(cost)}`,
      });
  }

  if (ecommerce && Math.min(model.totalConv, prev.conv) >= MIN_RESULTS && model.totalSpend > 0 && prev.spend > 0) {
    const [roas, prevRoas] = [(model.totalRevenue ?? 0) / model.totalSpend, (prev.revenue ?? 0) / prev.spend];
    const d = change(roas, prevRoas);
    if (d >= MIN_CHANGE)
      out.push({
        key: "roas",
        text: `Reklam getirisi ${pct(d)} arttı`,
        detail: `${formatNumber(prevRoas, 2)}x → ${formatNumber(roas, 2)}x`,
      });
  }

  const best = overviewCampaigns(model)[0];
  if (best && best.result >= 1)
    out.push({
      key: "best",
      text: `En çok ${ecommerce ? "satış" : "lead"} getiren kampanya: ${best.display}`,
      detail: `${ecommerce ? formatNumber(best.result) : formatLead(best.result)} ${ecommerce ? "satış" : "lead"}`,
    });

  if (Math.min(model.totalClicks, prev.clicks) >= MIN_CLICKS) {
    const d = change(model.totalClicks, prev.clicks);
    if (d >= MIN_CHANGE)
      out.push({
        key: "clicks",
        text: `Reklam tıklaması ${pct(d)} arttı`,
        detail: `${formatNumber(prev.clicks)} → ${formatNumber(model.totalClicks)}`,
      });
  }
  return out.slice(0, max);
}
