import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import AccountInsights from "@/components/panel/social-insights/AccountInsights";
import InsightsHome from "@/components/panel/social-insights/InsightsHome";
import { SampleNotice } from "@/components/panel/social-insights/parts";
import { insightsOpenToBrands, insightsOpenToStaff } from "@/lib/social-insights/access";
import { loadBrandPanelInsights, loadInsights, loadUnconnectedBrands } from "@/lib/social-insights/load";

/** Hesap analizleri: ajansta hesap listesi, marka panelinde markanın kendi hesabı. Erişimi layout denetler. */
export default async function SocialInsightsPage() {
  const h = await headers();
  const now = new Date().getTime();
  if (h.get("x-panel-mode") !== "staff") {
    if (!insightsOpenToBrands()) notFound();
    // Marka her zaman adresten (host) gelir, URL parametresinden değil.
    const slug = h.get("x-tenant-slug");
    if (!slug) notFound();
    const { brand, sample } = await loadBrandPanelInsights(slug);
    return (
      <div className="space-y-6">
        {sample ? <SampleNotice /> : null}
        <AccountInsights accounts={brand?.accounts ?? []} reportUrl={sample ? undefined : "/api/panel/social-insights/report?"} now={now} />
      </div>
    );
  }
  if (!insightsOpenToStaff((await auth())?.user?.role)) notFound();
  const [{ brands, sample }, unconnected] = await Promise.all([loadInsights(), loadUnconnectedBrands()]);
  return (
    <div className="space-y-6">
      {sample ? <SampleNotice /> : null}
      <InsightsHome brands={brands} unconnected={unconnected} now={now} />
    </div>
  );
}
