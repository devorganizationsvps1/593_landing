/** Rapor için ek veriler: reklam yapısı, Google kampanya türü ve reklam görselleri. */
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { fetchAdsCampaignLostShare } from "@/lib/integrations/google/ads";
import { loadControlSnapshot, type ControlSnapshot } from "@/lib/panel/ads-control/load";
import { creativeImageUrl, downloadWebp } from "@/lib/panel/creative-archive";
import type { MockTenantBundle } from "@/lib/panel/mock-data";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import { resolveMetaAccountId } from "@/lib/panel/meta-ad-account-map";
import type { ChannelId } from "@/lib/panel/presentation";

const GOOGLE_TIMEOUT_MS = 15_000;

/** Reklam ayrıntısı okunamazsa rapor yine çıkar; kampanyalar kendi hedefinden okunur. */
export async function loadReportSnapshot(slug: string, from: string, to: string): Promise<ControlSnapshot | null> {
  try {
    const snap = await loadControlSnapshot({ brandSlug: slug, startDate: from, endDate: to, compare: false });
    // Yükleyici, markayı bulamazsa listedeki ilk markayı döndürür: başka müşterinin reklamı rapora girmesin.
    return snap.brand?.slug === slug ? snap : null;
  } catch (err) {
    console.warn(`[report] ${slug}: reklam ayrıntısı okunamadı:`, err instanceof Error ? err.message : err);
    return null;
  }
}

/** Kampanya kimliği → SEARCH, PERFORMANCE_MAX… (kayıtta tutulmaz, Google'dan okunur). */
export async function loadGoogleTypes(tenant: MockTenantBundle["tenant"], from: string, to: string): Promise<Map<string, string>> {
  const customerId = resolveAdsCustomerId(tenant);
  if (!customerId || isIntegrationDisabled(tenant, "google_ads")) return new Map();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const rows = await Promise.race([
      fetchAdsCampaignLostShare({ customerId, from, to }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Google yanıt vermedi")), GOOGLE_TIMEOUT_MS);
      }),
    ]);
    return new Map(rows.flatMap((r) => (r.channelType ? [[r.campaignId, r.channelType.toUpperCase()] as const] : [])));
  } catch (err) {
    console.warn(`[report] ${tenant.slug}: Google kampanya türü okunamadı:`, err instanceof Error ? err.message : err);
    return new Map();
  } finally {
    clearTimeout(timer);
  }
}

/** Hesabı tanımlı olmayan ya da kapatılmış kanallar. */
export function unusedChannels(tenant: MockTenantBundle["tenant"]): ChannelId[] {
  const out: ChannelId[] = [];
  if (!resolveMetaAccountId(tenant) || isIntegrationDisabled(tenant, "meta")) out.push("meta");
  if (!resolveAdsCustomerId(tenant) || isIntegrationDisabled(tenant, "google_ads")) out.push("google");
  return out;
}

const STORED_PREFIX = creativeImageUrl("");

/** PDF'e gömülecek JPEG'ler; alınamayan görsel null döner. */
export async function loadAdImages(tenantId: string, urls: (string | null)[]): Promise<(Uint8Array | null)[]> {
  const ids = urls.flatMap((u) => (u?.startsWith(STORED_PREFIX) ? [u.slice(STORED_PREFIX.length)] : []));
  const stored = new Map(
    ids.length
      ? (
          await prisma.metaCreativeImage.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, data: true } })
        ).map((r) => [r.id, r.data])
      : [],
  );
  return Promise.all(
    urls.map(async (url) => {
      if (!url) return null;
      try {
        let source: Uint8Array | undefined;
        if (url.startsWith(STORED_PREFIX)) source = stored.get(url.slice(STORED_PREFIX.length));
        else {
          const r = await downloadWebp([url]);
          source = "webp" in r ? r.webp : undefined;
        }
        if (!source) return null;
        return new Uint8Array(await sharp(source).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer());
      } catch {
        return null;
      }
    }),
  );
}
