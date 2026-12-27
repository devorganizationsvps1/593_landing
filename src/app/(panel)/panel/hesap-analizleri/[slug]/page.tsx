import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import AccountInsights from "@/components/panel/social-insights/AccountInsights";
import { SampleNotice } from "@/components/panel/social-insights/parts";
import BackLink from "@/components/panel/ds/BackLink";
import { insightsOpenToStaff } from "@/lib/social-insights/access";
import { loadInsights } from "@/lib/social-insights/load";

/** Ajans portalında tek markanın hesapları. Marka panelinde 404. */
export default async function BrandInsightsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ platform?: string }> }) {
  if ((await headers()).get("x-panel-mode") !== "staff" || !insightsOpenToStaff((await auth())?.user?.role)) notFound();
  const [{ slug }, { platform }] = await Promise.all([params, searchParams]);
  const now = new Date().getTime();
  const { brands, sample } = await loadInsights(slug);
  const brand = brands[0];
  if (!brand) notFound();
  return (
    <div className="space-y-5">
      {sample ? <SampleNotice /> : null}
      <BackLink href="/hesap-analizleri">Hesap analizleri</BackLink>
      <AccountInsights staff accounts={brand.accounts} now={now} initial={platform} reportUrl={sample ? undefined : `/api/panel/social-insights/report?brand=${encodeURIComponent(brand.slug)}&`} refreshSlug={sample ? undefined : brand.slug} />
    </div>
  );
}
