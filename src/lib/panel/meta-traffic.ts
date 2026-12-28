/** Marka panelinde trafik reklamı kuralları (saf hesap). */
import { metaGoal } from "@/lib/panel/ads-control/core";
import { metaLeads } from "@/lib/panel/metrics/lead";
import type { MockCampaignMetric } from "@/lib/panel/mock-data";

/** Meta'daki hedefi trafik / profil ziyareti olan kampanya. Satış veya lead hedefli kampanya adı ne olursa olsun girmez. */
export function isTrafficCampaign(c: Pick<MockCampaignMetric, "campaign" | "objective">): boolean {
  const goal = metaGoal(c.objective, c.campaign);
  return goal === "traffic" || goal === "profile";
}

/**
 * Kart tıklamayla mı okunsun? Lead markada trafik kampanyası mesaj / form
 * getirdiyse sonucu yine lead olarak gösterilir.
 */
export function readsAsTraffic(c: MockCampaignMetric, ecommerce: boolean): boolean {
  if (!isTrafficCampaign(c)) return false;
  return ecommerce || metaLeads({ messages: c.messages, formLeads: c.formLeads, conv: c.conv }) <= 0;
}

/** Trafik reklamları hariç getiri; ayrım yoksa null. Toplam getirinin yerine geçmez, yanında yazılır. */
export function roasWithoutTraffic(campaigns: MockCampaignMetric[]): number | null {
  const spent = campaigns.filter((c) => c.spend > 0);
  const rest = campaigns.filter((c) => !isTrafficCampaign(c));
  const spend = rest.reduce((s, c) => s + c.spend, 0);
  if (spend <= 0 || !spent.some(isTrafficCampaign)) return null;
  return rest.reduce((s, c) => s + c.convValue, 0) / spend;
}
