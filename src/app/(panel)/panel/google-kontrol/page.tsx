import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import GoogleControlBoard from "@/components/panel/ads-control/GoogleControlBoard";
import { isStaffRole } from "@/lib/panel/host";
import { loadGoogleControlSnapshot } from "@/lib/panel/ads-control/google-load";
import { resolvePanelDateRange } from "@/lib/panel/period";

export const dynamic = "force-dynamic";

/** Google Ads kontrol — salt okunur analiz; tüm ajans personeline açık. */
export default async function GoogleControlPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; start?: string; end?: string; brand?: string }>;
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
  const snapshot = await loadGoogleControlSnapshot({
    brandSlug: params.brand,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  return <GoogleControlBoard snapshot={snapshot} rangeLabel={range.label} />;
}
