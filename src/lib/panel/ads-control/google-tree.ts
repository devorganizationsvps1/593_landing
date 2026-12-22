import type { GAdGroupRow, GAdRow, GCampaignRow } from "./google-load";
import { addG, emptyG, type GTotals } from "./google-rules";

export type GTreeAdGroup = {
  key: string;
  name: string;
  totals: GTotals;
  ads: GAdRow[];
};

const PARENT_SEP = " › ";
const NO_GROUP = "(grup yok)";

function parseParent(parent: string): { campaign: string; adGroup: string } {
  const i = parent.indexOf(PARENT_SEP);
  if (i < 0) return { campaign: parent, adGroup: NO_GROUP };
  return {
    campaign: parent.slice(0, i),
    adGroup: parent.slice(i + PARENT_SEP.length) || NO_GROUP,
  };
}

/**
 * Kampanya kimliği → reklam grupları (maliyete göre sıralı, reklamlarıyla).
 * Eşleme önce kampanya kimliğiyle, kimlik yoksa adla yapılır. Grup toplamı canlı
 * sorgudan gelir; gelmediyse gruptaki tüm reklamlardan toplanır.
 */
export function buildAdGroupTree(
  campaigns: Array<Pick<GCampaignRow, "id" | "name">>,
  adGroups: GAdGroupRow[],
  ads: GAdRow[],
): Map<string, GTreeAdGroup[]> {
  const ids = new Set(campaigns.map((c) => c.id));
  const idByName = new Map(campaigns.map((c) => [c.name, c.id]));
  const resolve = (campaignId: string | undefined, name: string) =>
    campaignId && ids.has(campaignId) ? campaignId : idByName.get(name);

  const tree = new Map<string, Map<string, GTreeAdGroup & { live: boolean }>>(
    campaigns.map((c) => [c.id, new Map()]),
  );

  for (const g of adGroups) {
    const groups = tree.get(resolve(g.campaignId, g.parent) ?? "");
    if (!groups) continue;
    const key = g.adGroupId || g.name;
    groups.set(key, { key, name: g.name, totals: g.totals, ads: [], live: true });
  }

  for (const ad of ads) {
    const { campaign, adGroup } = parseParent(ad.parent);
    const groups = tree.get(resolve(ad.campaignId, campaign) ?? "");
    if (!groups) continue;
    const key = ad.adGroupId || adGroup;
    let group = groups.get(key);
    if (!group) {
      group = { key, name: adGroup, totals: emptyG(), ads: [], live: false };
      groups.set(key, group);
    }
    if (!group.live) addG(group.totals, ad.totals);
    group.ads.push(ad);
  }

  return new Map(
    [...tree].map(([id, groups]) => [
      id,
      [...groups.values()]
        .map(({ key, name, totals, ads: list }) => ({
          key,
          name,
          totals,
          ads: [...list].sort((a, b) => b.totals.cost - a.totals.cost),
        }))
        .sort((a, b) => b.totals.cost - a.totals.cost),
    ]),
  );
}
