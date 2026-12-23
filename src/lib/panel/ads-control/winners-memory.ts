/**
 * Kazanan hafızası — iyi giden Meta kreatif / Google kelimeleri kalıcı tutar.
 * AppSetting JSON; sync/kontrol yükünde güncellenir, dönem filtresinden bağımsız okunur.
 */
import { prisma } from "@/lib/db";
import {
  primaryConversions,
  type TenantKind,
} from "@/lib/panel/ads-control/core";
import type { ControlCreative } from "@/lib/panel/ads-control/load";
import type { GRow } from "@/lib/panel/ads-control/google-load";
import { formatNumber, formatTry } from "@/lib/panel/format";

export type WinnerKind =
  | "meta_creative"
  | "google_keyword_conv"
  | "google_keyword_ctr"
  | "google_term_conv";

export type WinnerItem = {
  id: string;
  kind: WinnerKind;
  name: string;
  parent: string;
  /** Sıralama skoru (yüksek = daha iyi). */
  score: number;
  metricLabel: string;
  metricValue: string;
  spend: number;
  thumbnailUrl?: string | null;
  seenAt: string;
};

type Store = { items: WinnerItem[]; updatedAt: string };

const MAX_PER_KIND = 12;
const MAX_TOTAL = 48;

function settingKey(tenantSlug: string, platform: "meta" | "google") {
  return `ads-winners:${platform}:${tenantSlug}`;
}

async function readStore(
  tenantSlug: string,
  platform: "meta" | "google",
): Promise<Store> {
  const row = await prisma.appSetting.findUnique({
    where: { key: settingKey(tenantSlug, platform) },
  });
  if (!row?.value || typeof row.value !== "object") {
    return { items: [], updatedAt: new Date().toISOString() };
  }
  const v = row.value as { items?: WinnerItem[]; updatedAt?: string };
  return {
    items: Array.isArray(v.items) ? v.items : [],
    updatedAt: v.updatedAt ?? new Date().toISOString(),
  };
}

async function writeStore(
  tenantSlug: string,
  platform: "meta" | "google",
  store: Store,
): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key: settingKey(tenantSlug, platform) },
    create: { key: settingKey(tenantSlug, platform), value: store },
    update: { value: store },
  });
}

function mergeWinners(prev: WinnerItem[], incoming: WinnerItem[]): WinnerItem[] {
  const byId = new Map<string, WinnerItem>();
  for (const w of prev) byId.set(`${w.kind}:${w.id}`, w);
  for (const w of incoming) {
    const key = `${w.kind}:${w.id}`;
    const old = byId.get(key);
    if (!old || w.score >= old.score) byId.set(key, w);
  }
  const all = [...byId.values()].sort((a, b) => b.score - a.score);
  const perKind = new Map<WinnerKind, number>();
  const out: WinnerItem[] = [];
  for (const w of all) {
    const n = perKind.get(w.kind) ?? 0;
    if (n >= MAX_PER_KIND) continue;
    perKind.set(w.kind, n + 1);
    out.push(w);
    if (out.length >= MAX_TOTAL) break;
  }
  return out;
}

/** Meta: iyi ROAS / düşük CPA kreatifler. */
export function pickMetaCreativeWinners(
  ads: ControlCreative[],
  kind: TenantKind,
  currency: string,
): WinnerItem[] {
  const now = new Date().toISOString();
  const scored: WinnerItem[] = [];
  for (const ad of ads) {
    const t = ad.totals;
    const conv = primaryConversions(t, ad.destination);
    if (t.spend < 50) continue;
    if ((ad.goal === "sales" ? ad.resultKind : kind) === "ecommerce") {
      if (t.convValue <= 0 || t.spend <= 0) continue;
      const roas = t.convValue / t.spend;
      if (roas < 1.5 && conv < 2) continue;
      scored.push({
        id: ad.id,
        kind: "meta_creative",
        name: ad.name,
        parent: ad.parent,
        score: roas * Math.log10(t.spend + 10),
        metricLabel: "Getiri",
        metricValue: `${formatNumber(roas, 2)}x`,
        spend: t.spend,
        thumbnailUrl: ad.thumbnailUrl,
        seenAt: now,
      });
      continue;
    }
    if (conv < 1) continue;
    const cpa = t.spend / conv;
    const score = (conv / Math.max(cpa, 1)) * Math.log10(t.spend + 10);
    const isMsg =
      ad.destination === "messaging" ||
      (ad.destination !== "website" && t.messagingStarts > 0 && t.formLeads <= 0);
    scored.push({
      id: ad.id,
      kind: "meta_creative",
      name: ad.name,
      parent: ad.parent,
      score,
      metricLabel: isMsg ? "Mesaj CPA" : ad.destination === "website" ? "Lead CPA" : "Form CPA",
      metricValue: formatTry(cpa, currency),
      spend: t.spend,
      thumbnailUrl: ad.thumbnailUrl,
      seenAt: now,
    });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, MAX_PER_KIND);
}

/** Google: dönüşüm getiren + yüksek CTR kelimeler. */
export function pickGoogleKeywordWinners(
  keywords: GRow[],
  kind: TenantKind,
  currency: string,
): WinnerItem[] {
  const now = new Date().toISOString();
  const convWinners = keywords
    .filter((k) => k.totals.conv > 0 && k.totals.cost >= 20)
    .map((k) => {
      const roas =
        kind === "ecommerce" && k.totals.convValue > 0 && k.totals.cost > 0
          ? k.totals.convValue / k.totals.cost
          : null;
      const cpa = k.totals.cost / k.totals.conv;
      const score =
        (roas != null ? roas * 10 : k.totals.conv * 5) *
        Math.log10(k.totals.cost + 10);
      return {
        id: k.id,
        kind: "google_keyword_conv" as const,
        name: k.name,
        parent: k.parent,
        score,
        metricLabel: roas != null ? "Getiri" : Ebm(kind),
        metricValue:
          roas != null ? `${formatNumber(roas, 2)}x` : formatTry(cpa, currency),
        spend: k.totals.cost,
        seenAt: now,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PER_KIND);

  const ctrWinners = keywords
    .filter((k) => k.totals.impr >= 200 && (k.metrics.ctr ?? 0) >= 5)
    .map((k) => {
      const ctr = k.metrics.ctr ?? 0;
      return {
        id: k.id,
        kind: "google_keyword_ctr" as const,
        name: k.name,
        parent: k.parent,
        score: ctr * Math.log10(k.totals.impr + 10),
        metricLabel: "CTR",
        metricValue: `%${formatNumber(ctr, 1)}`,
        spend: k.totals.cost,
        seenAt: now,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PER_KIND);

  return [...convWinners, ...ctrWinners];
}

function Ebm(kind: TenantKind) {
  return kind === "ecommerce" ? "CPA" : "EBM";
}

export function pickGoogleTermWinners(
  terms: GRow[],
  kind: TenantKind,
  currency: string,
): WinnerItem[] {
  const now = new Date().toISOString();
  return terms
    .filter((t) => t.totals.conv > 0 && t.totals.cost >= 15)
    .map((t) => {
      const cpa = t.totals.cost / t.totals.conv;
      const roas =
        kind === "ecommerce" && t.totals.convValue > 0 && t.totals.cost > 0
          ? t.totals.convValue / t.totals.cost
          : null;
      return {
        id: t.id,
        kind: "google_term_conv" as const,
        name: t.name,
        parent: t.parent,
        score:
          (roas != null ? roas * 10 : t.totals.conv * 5) *
          Math.log10(t.totals.cost + 10),
        metricLabel: roas != null ? "Getiri" : Ebm(kind),
        metricValue:
          roas != null ? `${formatNumber(roas, 2)}x` : formatTry(cpa, currency),
        spend: t.totals.cost,
        seenAt: now,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PER_KIND);
}

export async function rememberMetaWinners(
  tenantSlug: string,
  ads: ControlCreative[],
  kind: TenantKind,
  currency: string,
): Promise<WinnerItem[]> {
  const incoming = pickMetaCreativeWinners(ads, kind, currency);
  const prev = await readStore(tenantSlug, "meta");
  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    select: { id: true },
  });
  let kept = prev.items;
  if (tenant) {
    const ids = [
      ...new Set(
        prev.items.filter((i) => i.kind === "meta_creative").map((i) => i.id),
      ),
    ];
    if (ids.length > 0) {
      // META_AD_QUERY: ALL — yalnızca varlık kontrolü; duraklatılan kazanan hafızada kalır.
      const known = new Set(
        (
          await prisma.metaAd.findMany({
            where: { tenantId: tenant.id, adId: { in: ids } },
            select: { adId: true },
          })
        ).map((a) => a.adId),
      );
      kept = prev.items.filter(
        (i) => i.kind !== "meta_creative" || known.has(i.id),
      );
    }
  }
  const items = mergeWinners(kept, incoming);
  const store = { items, updatedAt: new Date().toISOString() };
  await writeStore(tenantSlug, "meta", store);
  return items;
}

export async function rememberGoogleWinners(
  tenantSlug: string,
  keywords: GRow[],
  terms: GRow[],
  kind: TenantKind,
  currency: string,
): Promise<WinnerItem[]> {
  const incoming = [
    ...pickGoogleKeywordWinners(keywords, kind, currency),
    ...pickGoogleTermWinners(terms, kind, currency),
  ];
  const prev = await readStore(tenantSlug, "google");
  const items = mergeWinners(prev.items, incoming);
  const store = { items, updatedAt: new Date().toISOString() };
  await writeStore(tenantSlug, "google", store);
  return items;
}

export async function loadMetaWinners(tenantSlug: string): Promise<WinnerItem[]> {
  return (await readStore(tenantSlug, "meta")).items.filter(
    (i) => i.kind === "meta_creative",
  );
}

export async function loadGoogleWinners(
  tenantSlug: string,
): Promise<WinnerItem[]> {
  return (await readStore(tenantSlug, "google")).items;
}
