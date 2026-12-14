/**
 * Kanalda gösterilecek metrik var mı — son sync hatası olsa bile
 * DB’deki dönem verisi ekranı gizlememeli.
 */
import type { MockTenantBundle } from "@/lib/panel/mock-data";

export function channelHasMetrics(
  bundle: MockTenantBundle,
  provider: "google" | "meta",
): boolean {
  if (provider === "meta") {
    const a = bundle.metaCurrent.account;
    return (
      bundle.metaCurrent.campaigns.length > 0 ||
      a.spend > 0 ||
      a.impr > 0 ||
      a.clicks > 0 ||
      (bundle.metaDaily?.some((d) => d.spend > 0 || (d.impr ?? 0) > 0) ??
        false) ||
      (bundle.metaAds?.some((ad) => ad.spend > 0 || ad.impr > 0) ?? false) ||
      (bundle.metaAdsets?.some((s) => s.spend > 0 || s.impr > 0) ?? false)
    );
  }
  const a = bundle.current.account;
  return (
    bundle.current.campaigns.length > 0 ||
    a.spend > 0 ||
    a.impr > 0 ||
    a.clicks > 0 ||
    (bundle.googleDaily?.some((d) => d.spend > 0 || (d.impr ?? 0) > 0) ?? false)
  );
}
