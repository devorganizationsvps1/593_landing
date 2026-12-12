import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import GoogleControlBoard from "@/components/panel/ads-control/GoogleControlBoard";
import { isStaffRole } from "@/lib/panel/host";
import { loadGoogleControlSnapshot } from "@/lib/panel/ads-control/google-load";
import { rememberGoogleWinners } from "@/lib/panel/ads-control/winners-memory";
import { loadGoogleAdsAnalyze } from "@/lib/panel/ads-publish/google-analyze";
import { resolvePanelDateRange } from "@/lib/panel/period";

export const dynamic = "force-dynamic";

/**
 * Google Ads kontrol — salt okunur analiz; tüm ajans personeline açık.
 * İki görünüm: marka analizi (kural kitabı) ve tüm markalar (eski "Google analiz").
 */
export default async function GoogleControlPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    start?: string;
    end?: string;
    brand?: string;
    view?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) redirect("/");

  const h = await headers();
  if (h.get("x-panel-mode") !== "staff") {
    redirect("/login?error=AccessDenied");
  }

  const params = await searchParams;
  const range = await resolvePanelDateRange(params);

  // Tüm markalar görünümü yalnızca veritabanını okur; canlı Google Ads sorgusu atılmaz.
  if (params.view === "all") {
    const overview = await loadGoogleAdsAnalyze({
      startDate: range.startDate,
      endDate: range.endDate,
    });
    return (
      <GoogleControlBoard view="all" snapshot={null} overview={overview} rangeLabel={range.label} />
    );
  }

  const snapshot = await loadGoogleControlSnapshot({
    brandSlug: params.brand,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  const winners =
    snapshot.brand != null
      ? await rememberGoogleWinners(
          snapshot.brand.slug,
          snapshot.keywords,
          snapshot.terms,
          snapshot.brand.kind,
          snapshot.brand.currency,
        )
      : [];
  return (
    <GoogleControlBoard
      view="brand"
      snapshot={snapshot}
      overview={null}
      rangeLabel={range.label}
      winners={winners}
    />
  );
}
