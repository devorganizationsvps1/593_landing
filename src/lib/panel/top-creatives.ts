/**
 * En iyi Meta kreatifleri — saf sıralama kuralları (DB'siz, testli).
 * Aynı görsel birden çok reklamda kullanıldıysa tek kreatif sayılır.
 */
import { addDaysYmd } from "@/lib/date/tr";
import type { CreativeIdentity } from "@/lib/panel/meta-creative-period";

export const TOP_CREATIVE_DAYS = 90;
export const TOP_CREATIVE_LIMIT = 10;
/** Reklam yayından kalktıktan sonra görselin saklandığı süre. */
export const CREATIVE_IMAGE_KEEP_DAYS = 30;

export function creativeMediaKey(id: CreativeIdentity): string {
  return id.imageHash || id.effectiveObjectStoryId || id.creativeId;
}

export function topCreativeRange(todayYmd: string): { from: string; to: string } {
  return { from: addDaysYmd(todayYmd, -(TOP_CREATIVE_DAYS - 1)), to: todayYmd };
}

export type TopInsightRow = {
  date: string;
  adId: string;
  adName: string;
  campaignName: string;
  spend: number;
  impressions: number;
  conversions: number;
  convValue: number;
};

export type AdVersion = CreativeIdentity & { validFrom: string; validTo: string | null };

export type AdInfo = CreativeIdentity & { active: boolean };

export type RankedCreative = Pick<CreativeIdentity, "imageHash" | "effectiveObjectStoryId"> & {
  /** Görsel anahtarı; kreatifi bilinmeyen reklamda `ad:<adId>`. */
  key: string;
  creativeId: string;
  /** En çok dönüşüm getiren reklam. */
  adId: string;
  name: string;
  campaign: string;
  adIds: string[];
  active: boolean;
  spend: number;
  impressions: number;
  conversions: number;
  convValue: number;
  firstDay: string;
  lastDay: string;
};

/** O gün yayında olan sürüm; sürüm kaydı yoksa reklamın güncel kreatifi. */
function identityOn(
  date: string,
  versions: AdVersion[] | undefined,
  ad: AdInfo | undefined,
): CreativeIdentity | undefined {
  return (
    versions?.find((v) => v.validFrom <= date && (v.validTo == null || date <= v.validTo)) ?? ad
  );
}

export function rankTopCreatives(opts: {
  rows: TopInsightRow[];
  ads: Map<string, AdInfo>;
  versions: Map<string, AdVersion[]>;
  limit?: number;
}): RankedCreative[] {
  type Acc = RankedCreative & { perAd: Map<string, { conv: number; row: TopInsightRow }> };
  const byKey = new Map<string, Acc>();

  for (const row of opts.rows) {
    if (row.spend <= 0 && row.conversions <= 0) continue;
    const ad = opts.ads.get(row.adId);
    const identity = identityOn(row.date, opts.versions.get(row.adId), ad);
    const key = (identity && creativeMediaKey(identity)) || `ad:${row.adId}`;
    let acc = byKey.get(key);
    if (!acc) {
      acc = {
        key,
        creativeId: identity?.creativeId ?? "",
        imageHash: identity?.imageHash ?? "",
        effectiveObjectStoryId: identity?.effectiveObjectStoryId ?? "",
        adId: row.adId,
        name: row.adName,
        campaign: row.campaignName,
        adIds: [],
        active: false,
        spend: 0,
        impressions: 0,
        conversions: 0,
        convValue: 0,
        firstDay: row.date,
        lastDay: row.date,
        perAd: new Map(),
      };
      byKey.set(key, acc);
    }
    acc.spend += row.spend;
    acc.impressions += row.impressions;
    acc.conversions += row.conversions;
    acc.convValue += row.convValue;
    if (row.date < acc.firstDay) acc.firstDay = row.date;
    if (row.date > acc.lastDay) acc.lastDay = row.date;
    // Reklam yayında ama bu görsel eski sürümse "yayında" sayılmaz.
    if (ad?.active && (creativeMediaKey(ad) || `ad:${row.adId}`) === key) acc.active = true;
    const per = acc.perAd.get(row.adId);
    acc.perAd.set(row.adId, {
      conv: (per?.conv ?? 0) + row.conversions,
      row: per && per.row.date > row.date ? per.row : row,
    });
  }

  return [...byKey.values()]
    .filter((c) => c.conversions > 0)
    .sort(
      (a, b) =>
        b.conversions - a.conversions ||
        b.convValue - a.convValue ||
        a.spend - b.spend ||
        a.key.localeCompare(b.key),
    )
    .slice(0, opts.limit ?? TOP_CREATIVE_LIMIT)
    .map(({ perAd, ...c }) => {
      const ranked = [...perAd.entries()].sort((a, b) => b[1].conv - a[1].conv);
      const [adId, best] = ranked[0]!;
      return {
        ...c,
        adId,
        name: best.row.adName,
        campaign: best.row.campaignName,
        adIds: ranked.map(([id]) => id),
      };
    });
}

export type TopCreativeSort = "conversions" | "cost" | "roas";

export function sortTopCreatives<
  T extends { conversions: number; spend: number; convValue: number },
>(items: T[], sort: TopCreativeSort): T[] {
  const cost = (c: T) => c.spend / c.conversions;
  const roas = (c: T) => (c.spend > 0 ? c.convValue / c.spend : 0);
  return [...items].sort((a, b) =>
    sort === "cost"
      ? cost(a) - cost(b)
      : sort === "roas"
        ? roas(b) - roas(a)
        : b.conversions - a.conversions,
  );
}
