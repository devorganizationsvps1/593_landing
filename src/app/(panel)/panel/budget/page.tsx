import { ChartLine } from "lucide-react";
import { headers } from "next/headers";
import { MetricsCard, Notice, BrandPage, PanelCard } from "@/components/panel/brand/BrandUi";
import { GoogleAdsMark, MetaMark } from "@/components/panel/ds/BrandMarks";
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
    <BrandPage theme="budget" label={range.label} showCompare={false}>

      {spent === null ? (
        <Notice>Harcama verisi henüz hazır değil. Bağlantı tamamlanınca burada görünecek.</Notice>
      ) : (
        <>
          <MetricsCard
            main={[
              { label: "Toplam harcama", value: formatTry(spent, tenant.currency) },
              { label: "Meta", value: formatTry(metaSpend, tenant.currency), icon: <MetaMark className="size-6 [&>path]:fill-[#7C3AED]" /> },
              { label: "Google", value: formatTry(googleSpend, tenant.currency), icon: <GoogleAdsMark className="size-6" /> },
            ]}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <PanelCard title="Günlük harcama" icon={ChartLine}>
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
    </BrandPage>
  );
}
