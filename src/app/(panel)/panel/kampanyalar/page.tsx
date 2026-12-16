import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import CampaignCatalog from "@/components/panel/CampaignCatalog";
import { isStaffRole } from "@/lib/panel/host";
import { loadPanelCampaigns } from "@/lib/panel/panel-campaigns";
import { can } from "@/lib/panel/permissions";

export const dynamic = "force-dynamic";

/** Kampanyalar — marka bazında kampanya metni. Reklam hesabını değiştirmez. */
export default async function CampaignsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) redirect("/");

  const h = await headers();
  if (h.get("x-panel-mode") !== "staff") {
    redirect("/login?error=AccessDenied");
  }

  const { campaigns, brands } = await loadPanelCampaigns();
  return (
    <CampaignCatalog
      campaigns={campaigns}
      brands={brands}
      canEdit={can(session.user.role, "brands.edit") && !session.user.viewOnly}
    />
  );
}
