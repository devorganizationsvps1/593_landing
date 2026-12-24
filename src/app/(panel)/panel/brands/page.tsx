import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import AddBrandWizard from "@/components/panel/AddBrandWizard";
import AgencyBrandTable from "@/components/panel/AgencyBrandTable";
import BrandDirectory, { type BrandStatus } from "@/components/panel/brands/BrandDirectory";
import { listStaffOptions } from "@/lib/panel/audit-query";
import { formatBudgetMonthLabel } from "@/lib/panel/brand-budget";
import { loadAgencyResults } from "@/lib/panel/agency-results";
import { loadBrandDirectory } from "@/lib/panel/brand-directory";
import { loadBrandTable } from "@/lib/panel/brand-table";
import { getHourlySyncState } from "@/lib/panel/hourly-sync";
import { isStaffRole, rootDomain } from "@/lib/panel/host";
import { canAccessAdsPublish } from "@/lib/panel/ads-publish/access-policy";
import { prisma } from "@/lib/db";
import { can } from "@/lib/panel/permissions";

/**
 * Sadece admin/team — ajans portalında (admin.*) tüm markalar.
 * Marka subdomain’lerinde müşteri kendi paneline girer; admin orada oturum açamaz.
 */
export default async function BrandsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; view?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) {
    redirect("/");
  }

  const h = await headers();
  const panelMode = h.get("x-panel-mode");
  if (panelMode !== "staff") {
    redirect("/login?error=AccessDenied");
  }

  const root = rootDomain();
  const sp = await searchParams;
  const status: BrandStatus =
    sp.status === "active" || sp.status === "inactive" ? sp.status : "all";
  const tableView = sp.view === "table";
  const access = {
    role: session.user.role,
    tenantIds: session.user.tenantIds,
    hostSlug: "admin",
  };

  const [directory, table, staff, hourlySync] = await Promise.all([
    loadBrandDirectory(access),
    tableView ? loadBrandTable({ ...access, visible: status !== "inactive" }) : null,
    tableView ? listStaffOptions() : Promise.resolve([]),
    tableView
      ? getHourlySyncState()
      : Promise.resolve({ running: false, lastSuccessAt: null, lastError: null }),
  ]);

  const results = table
    ? await loadAgencyResults({
        tenants: table.rows,
        today: table.today,
        month: table.month,
      })
    : null;

  const self = await prisma.user.findFirst({
    where: session.user.email
      ? { email: session.user.email }
      : { id: session.user.id ?? "" },
    select: { name: true, email: true, role: true },
  });
  const canViewPerformance = canAccessAdsPublish(self);

  return (
    <div className="space-y-5">
      <BrandDirectory
        key={tableView ? "table" : "card"}
        data={directory}
        initialStatus={status}
        addBrand={
          can(session.user.role, "brands.create") ? (
            <AddBrandWizard rootDomain={root} />
          ) : null
        }
        table={
          table && results ? (
            <AgencyBrandTable
              rows={table.rows}
              monthLabel={formatBudgetMonthLabel(table.month)}
              today={table.today}
              daysInMonth={table.daysInMonth}
              currentHour={table.currentHour}
              hourlySync={hourlySync}
              results={results}
              staff={staff}
              canViewPerformance={canViewPerformance}
            />
          ) : null
        }
      />

      {tableView ? null : (
        <details className="group rounded-panel-md border border-panel-border bg-panel-surface-muted/60 px-4 py-2.5 text-sm text-panel-fg-secondary">
          <summary className="cursor-pointer list-none font-medium text-panel-fg marker:content-none [&::-webkit-details-marker]:hidden">
            Yeni marka kurulumu{" "}
            <span className="font-normal text-panel-fg-muted group-open:hidden">
              · adımlar
            </span>
          </summary>
          <ol className="mt-2 space-y-1 text-xs leading-relaxed">
            <li>
              1. Meta’da hesap BM’de olsun · system user’a varlık ata (
              <code className="text-panel-fg-muted">act_…</code>).
            </li>
            <li>
              2. <span className="font-medium text-panel-fg">Yeni marka</span> —
              slug + Meta act_ + Google ID’ler.
            </li>
            <li>3. İsteğe bağlı müşteri e-posta / şifre.</li>
            <li>
              4. Marka detayından{" "}
              <span className="font-medium text-panel-fg">Meta</span> sonra{" "}
              <span className="font-medium text-panel-fg">Google</span> çek.
            </li>
            <li>5. Bütçe planı — marka aylık / kampanya günlük-aylık.</li>
            <li>
              6.{" "}
              <code className="text-panel-fg-muted">
                {"{slug}"}.{root}
              </code>{" "}
              ile müşteri girişini doğrula.
            </li>
          </ol>
        </details>
      )}
    </div>
  );
}
