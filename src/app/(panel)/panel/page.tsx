import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/auth";
import PresentationDashboard from "@/components/panel/PresentationDashboard";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { loadBrandBudgetPlan } from "@/lib/panel/brand-budget";
import { requireBundle } from "@/lib/panel/data";
import { withMetaPeriodReach } from "@/lib/panel/meta-reach";
import { resolvePanelDateRange } from "@/lib/panel/period";
import { buildPresentation } from "@/lib/panel/presentation";
import { loadTenantStatus } from "@/lib/panel/tenant-status";

/**
 * Marka paneli ana sayfa — yalnızca host subdomain markasının üyesi.
 * Sync / ajans: admin.* portalı.
 */
export default async function PanelHomePage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    start?: string;
    end?: string;
    compare?: string;
  }>;
}) {
  const h = await headers();
  const hostSlug = h.get("x-tenant-slug");
  if (!hostSlug) redirect("/login");

  const session = await auth();
  if (!session?.user) redirect("/login");

  const sp = await searchParams;
  const compareOn = sp.compare === "1";
  const range = await resolvePanelDateRange(sp);
  const [bundle, budgetPlan] = await Promise.all([
    withMetaPeriodReach(
      await requireBundle(hostSlug, {
        from: range.startDate,
        to: range.endDate,
      }),
      { from: range.startDate, to: range.endDate },
    ),
    loadBrandBudgetPlan(hostSlug, {
      from: range.startDate,
      to: range.endDate,
    }),
  ]);
  const status = await loadTenantStatus(bundle, budgetPlan);
  const model = buildPresentation(bundle, range.label, status);

  return (
    <div className="space-y-6">
      <Suspense fallback={null}>
        <PeriodFilterBar label={range.label} />
      </Suspense>

      <PresentationDashboard
        model={model}
        compare={compareOn}
        periodEndYmd={range.endDate}
      />
    </div>
  );
}
