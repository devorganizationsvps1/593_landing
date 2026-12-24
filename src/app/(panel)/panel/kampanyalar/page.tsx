import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import CampaignCatalog from "@/components/panel/CampaignCatalog";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { isStaffRole } from "@/lib/panel/host";
import { loadPanelCampaigns } from "@/lib/panel/panel-campaigns";
import { can } from "@/lib/panel/permissions";

export const dynamic = "force-dynamic";

/** Kampanyalar — marka bazında kampanya metni. Reklam hesabını değiştirmez. */
export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ marka?: string; gorunum?: string; yeni?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) redirect("/");

  const h = await headers();
  if (h.get("x-panel-mode") !== "staff") {
    redirect("/login?error=AccessDenied");
  }

  const [{ campaigns, brands, staff }, today] = await Promise.all([
    loadPanelCampaigns(),
    getIstanbulTodayYmd(),
  ]);
  const sp = await searchParams;
  return (
    <CampaignCatalog
      initial={{
        brandId: brands.find((b) => b.slug === sp.marka)?.id ?? null,
        calendar: sp.gorunum === "takvim",
        create: sp.yeni === "1",
      }}
      campaigns={campaigns}
      brands={brands}
      staff={staff}
      today={today}
      canEdit={can(session.user.role, "brands.edit") && !session.user.viewOnly}
    />
  );
}
