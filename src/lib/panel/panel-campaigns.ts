import { prisma } from "@/lib/db";

export const PANEL_CAMPAIGN_STATUSES = ["active", "off", "draft", "past"] as const;

export type PanelCampaignStatus = (typeof PANEL_CAMPAIGN_STATUSES)[number];

export type PanelCampaignBrand = {
  id: string;
  slug: string;
  name: string;
  coverUrl: string | null;
};

export type PanelCampaignRow = {
  id: string;
  headline: string;
  detail: string;
  status: PanelCampaignStatus;
  brand: PanelCampaignBrand;
};

export function isPanelCampaignStatus(value: unknown): value is PanelCampaignStatus {
  return (
    typeof value === "string" &&
    (PANEL_CAMPAIGN_STATUSES as readonly string[]).includes(value)
  );
}

const brandSelect = {
  id: true,
  slug: true,
  name: true,
  coverUrl: true,
} as const;

export async function loadPanelCampaigns(): Promise<{
  campaigns: PanelCampaignRow[];
  brands: PanelCampaignBrand[];
}> {
  const [rows, brands] = await Promise.all([
    prisma.panelCampaign.findMany({
      where: { tenant: { visible: true } },
      orderBy: [{ updatedAt: "desc" }],
      select: {
        id: true,
        headline: true,
        detail: true,
        status: true,
        tenant: { select: brandSelect },
      },
    }),
    prisma.tenant.findMany({
      where: { visible: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: brandSelect,
    }),
  ]);

  return {
    campaigns: rows.map((row) => ({
      id: row.id,
      headline: row.headline,
      detail: row.detail,
      status: row.status,
      brand: row.tenant,
    })),
    brands,
  };
}
