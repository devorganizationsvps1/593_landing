import { headers } from "next/headers";
import { MetricsCard, Notice, PageToolbar, PanelCard } from "@/components/panel/brand/BrandUi";
import { GOOGLE_COLOR, META_COLOR } from "@/components/panel/ds/chart-theme";
import { ShareChart } from "@/components/panel/ds/viz";
import { SpendTrendChart } from "@/components/panel/charts";
import { loadBrandBudgetPlan } from "@/lib/panel/brand-budget";
import { requireBundle } from "@/lib/panel/data";
import { formatTry } from "@/lib/panel/format";
import { resolvePanelDateRange } from "@/lib/panel/period";
import { bucketSeries } from "@/lib/panel/presentation";
export default async function BudgetPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; start?: string; end?: string }>;
}) {
  const h = await headers();
  const slug = h.get("x-tenant-slug")!;
  const sp = await searchParams;
  const range = await resolvePanelDateRange(sp);
  const [bundle, budgetPlan] = await Promise.all([
    requireBundle(slug, { from: range.startDate, to: range.endDate }),
    loadBrandBudgetPlan(slug, { from: range.startDate, to: range.endDate }),
  ]);
  void budgetPlan;
  const { tenant, periodSpend, current, metaCurrent } = bundle;
  const googleSpend = current.account.spend;
  const metaSpend = metaCurrent.account.spend;

  // Harcama varsa göster — Meta/GTM hatası bütçeyi kilitlemez.
  const spent =
    periodSpend > 0 || googleSpend > 0 || metaSpend > 0 ? periodSpend : null;
  const gSeries = bucketSeries(bundle.googleDaily ?? [], range.startDate, range.endDate);
  const mSeries = bucketSeries(bundle.metaDaily, range.startDate, range.endDate);
  const daily = gSeries.map((g, i) => ({
    label: g.label,
    googleSpend: g.spend,
    metaSpend: mSeries[i]?.spend ?? 0,
    googleConv: g.conv,
    metaConv: mSeries[i]?.conv ?? 0,
  }));

  return (
    <div className="space-y-5">
      <PageToolbar label={range.label} showCompare={false} />

      {spent === null ? (
        <Notice>Harcama verisi henüz hazır değil. Bağlantı tamamlanınca burada görünecek.</Notice>
      ) : (
        <>
          <MetricsCard
            main={[
              { label: "Toplam harcama", value: formatTry(spent, tenant.currency) },
              { label: "Meta", value: formatTry(metaSpend, tenant.currency) },
              { label: "Google", value: formatTry(googleSpend, tenant.currency) },
            ]}
          />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <PanelCard title="Günlük harcama">
              <SpendTrendChart data={daily} currency={tenant.currency} />
            </PanelCard>
            <ShareChart
              title="Kanal payı"
              data={[
                { name: "Meta", value: metaSpend, color: META_COLOR },
                { name: "Google", value: googleSpend, color: GOOGLE_COLOR },
              ]}
              format="money"
              currency={tenant.currency}
            />
          </div>
        </>
      )}
    </div>
  );
}
