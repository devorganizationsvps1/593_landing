import { prisma } from "@/lib/db";
import type {
  CampaignFields,
  PanelCampaignStatus,
  PanelCampaignType,
} from "@/lib/panel/panel-campaign-rules";

export type PanelCampaignBrand = {
  id: string;
  slug: string;
  name: string;
  coverUrl: string | null;
};

export type PanelCampaignPerson = {
  id: string;
  label: string;
  avatarUrl: string | null;
};

export type PanelCampaignRow = {
  id: string;
  headline: string;
  detail: string;
  status: PanelCampaignStatus;
  type: PanelCampaignType | null;
  /** YYYY-MM-DD */
  startsOn: string | null;
  endsOn: string | null;
  assignee: PanelCampaignPerson | null;
  brand: PanelCampaignBrand;
};

const brandSelect = {
  id: true,
  slug: true,
  name: true,
  coverUrl: true,
} as const;

const personSelect = { id: true, name: true, email: true, avatarUrl: true } as const;

function toPerson(u: {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}): PanelCampaignPerson {
  return { id: u.id, label: u.name || u.email, avatarUrl: u.avatarUrl };
}

export function toYmd(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** Doğrulanmış alanları Prisma verisine çevirir (gün → UTC gece yarısı). */
export function toCampaignData({ startsOn, endsOn, ...rest }: CampaignFields) {
  const day = (v: string | null) => (v ? new Date(`${v}T00:00:00Z`) : null);
  return {
    ...rest,
    ...(startsOn !== undefined ? { startsOn: day(startsOn) } : {}),
    ...(endsOn !== undefined ? { endsOn: day(endsOn) } : {}),
  };
}

/** Sorumlu yalnızca ajans ekibinden seçilebilir. */
export async function isCampaignAssignee(userId: string): Promise<boolean> {
  const user = await prisma.user.findFirst({
    where: { id: userId, role: { in: ["admin", "team"] } },
    select: { id: true },
  });
  return user != null;
}

export async function loadPanelCampaigns(): Promise<{
  campaigns: PanelCampaignRow[];
  brands: PanelCampaignBrand[];
  staff: PanelCampaignPerson[];
}> {
  const [rows, brands, staff] = await Promise.all([
    prisma.panelCampaign.findMany({
      where: { tenant: { visible: true } },
      orderBy: [{ updatedAt: "desc" }],
      select: {
        id: true,
        headline: true,
        detail: true,
        status: true,
        type: true,
        startsOn: true,
        endsOn: true,
        assignee: { select: personSelect },
        tenant: { select: brandSelect },
      },
    }),
    prisma.tenant.findMany({
      where: { visible: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: brandSelect,
    }),
    prisma.user.findMany({
      where: { role: { in: ["admin", "team"] } },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      select: personSelect,
    }),
  ]);

  return {
    campaigns: rows.map(({ tenant, assignee, startsOn, endsOn, ...row }) => ({
      ...row,
      startsOn: toYmd(startsOn),
      endsOn: toYmd(endsOn),
      assignee: assignee ? toPerson(assignee) : null,
      brand: tenant,
    })),
    brands,
    staff: staff.map(toPerson),
  };
}
