import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import ControlBoard from "@/components/panel/ads-control/ControlBoard";
import { isStaffRole } from "@/lib/panel/host";
import { loadControlSnapshot } from "@/lib/panel/ads-control/load";
import { rememberMetaWinners } from "@/lib/panel/ads-control/winners-memory";
import { loadTopCreatives } from "@/lib/panel/creative-archive";
import { resolvePanelDateRange } from "@/lib/panel/period";

export const dynamic = "force-dynamic";

/** Reklam kontrol — salt okunur Meta analizi; tüm ajans personeline açık. */
export default async function AdsControlPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    start?: string;
    end?: string;
    brand?: string;
    compare?: string;
    excludeToday?: string;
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
  const snapshot = await loadControlSnapshot({
    brandSlug: params.brand,
    startDate: range.startDate,
    endDate: range.endDate,
    excludeToday: params.excludeToday === "1",
    compare: params.compare !== "0",
  });
  const [winners, topCreatives] =
    snapshot.brand != null
      ? await Promise.all([
          rememberMetaWinners(
            snapshot.brand.slug,
            snapshot.ads,
            snapshot.brand.kind,
            snapshot.brand.currency,
          ),
          loadTopCreatives(snapshot.brand.slug),
        ])
      : [[], []];
  return (
    <ControlBoard
      snapshot={snapshot}
      rangeLabel={range.label}
      winners={winners}
      topCreatives={topCreatives}
    />
  );
}
