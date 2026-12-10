import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/panel/host";
import GoogleAnalyzeBoard from "@/components/panel/ads-publish/GoogleAnalyzeBoard";
import { loadGoogleAdsAnalyze } from "@/lib/panel/ads-publish/google-analyze";
import { resolvePanelDateRange } from "@/lib/panel/period";

export const dynamic = "force-dynamic";

export default async function GoogleAnalyzePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; start?: string; end?: string }>;
}) {
  // Salt okunur analiz: tüm ajans personeline açık.
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) redirect("/");

  const h = await headers();
  if (h.get("x-panel-mode") !== "staff") {
    redirect("/login?error=AccessDenied");
  }

  const range = await resolvePanelDateRange(await searchParams);
  const snapshot = await loadGoogleAdsAnalyze({
    startDate: range.startDate,
    endDate: range.endDate,
  });

  return <GoogleAnalyzeBoard snapshot={snapshot} rangeLabel={range.label} />;
}
