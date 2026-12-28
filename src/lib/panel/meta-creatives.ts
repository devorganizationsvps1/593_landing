/** Yayındaki Meta kreatifleri: kampanya → reklam seti → reklam. */
import type { MockMetaAdPerformance } from "@/lib/panel/mock-data";

export type CreativeSet = { key: string; name: string; spend: number; ads: MockMetaAdPerformance[] };
export type CreativeCampaign = { key: string; name: string; spend: number; adCount: number; sets: CreativeSet[]; traffic?: boolean };

type CampaignRef = { campaign: string; campaignId?: string; effectiveStatus?: string; traffic?: boolean };

const bySpend = (a: { spend: number }, b: { spend: number }) => b.spend - a.spend;

/**
 * Dönemde harcaması olmayan yayındaki reklam da listelenir. Kampanyası yayında
 * olmadığı bilinen reklam listelenmez. Gruplama kimlikle, kimlik yoksa adla yapılır.
 */
export function groupActiveCreatives(ads: MockMetaAdPerformance[], campaigns: CampaignRef[]): CreativeCampaign[] {
  const stoppedIds = new Set<string>();
  const stoppedNames = new Set<string>();
  for (const c of campaigns) {
    if (!c.effectiveStatus || c.effectiveStatus === "ACTIVE") continue;
    if (c.campaignId) stoppedIds.add(c.campaignId);
    else stoppedNames.add(c.campaign);
  }

  const traffic = new Set(campaigns.filter((c) => c.traffic).map((c) => c.campaignId || c.campaign));

  const groups = new Map<string, CreativeCampaign>();
  for (const ad of [...ads].sort(bySpend)) {
    if (ad.effectiveStatus !== "ACTIVE") continue;
    if (ad.campaignId ? stoppedIds.has(ad.campaignId) : stoppedNames.has(ad.campaignName)) continue;

    const key = ad.campaignId || ad.campaignName;
    let group = groups.get(key);
    if (!group) {
      group = { key, name: ad.campaignName || "Adsız kampanya", spend: 0, adCount: 0, sets: [], traffic: traffic.has(key) };
      groups.set(key, group);
    }
    const setKey = ad.adsetId || ad.adsetName;
    let set = group.sets.find((s) => s.key === setKey);
    if (!set) {
      set = { key: setKey, name: ad.adsetName || "Adsız reklam seti", spend: 0, ads: [] };
      group.sets.push(set);
    }
    set.ads.push(ad);
    set.spend += ad.spend;
    group.spend += ad.spend;
    group.adCount += 1;
  }
  return [...groups.values()].map((g) => ({ ...g, sets: g.sets.sort(bySpend) })).sort(bySpend);
}
