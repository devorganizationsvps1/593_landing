import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import {
  isPanelCampaignStatus,
  type PanelCampaignStatus,
} from "@/lib/panel/panel-campaigns";
import { requirePermissionApi, resolveStaffUserId } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

const HEADLINE_MAX = 80;
const DETAIL_MAX = 80;

function cleanLine(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Yeni kampanya metni. Reklam hesabına dokunmaz. */
export async function POST(request: Request) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;

  let body: {
    tenantId?: string;
    headline?: string;
    detail?: string;
    status?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }

  const headline = cleanLine(body.headline, HEADLINE_MAX);
  const detail = cleanLine(body.detail, DETAIL_MAX);
  const tenantId = body.tenantId?.trim() ?? "";
  const status: PanelCampaignStatus = isPanelCampaignStatus(body.status)
    ? body.status
    : "draft";
  if (!headline) {
    return NextResponse.json({ error: "Kampanya metni gerekli" }, { status: 400 });
  }
  if (!tenantId) {
    return NextResponse.json({ error: "Marka seçin" }, { status: 400 });
  }

  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, visible: true },
    select: { id: true, name: true },
  });
  if (!tenant) {
    return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
  }

  const createdById = await resolveStaffUserId(session);
  const created = await prisma.panelCampaign.create({
    data: { tenantId, headline, detail, status, createdById },
    select: { id: true },
  });

  await audit(session, {
    action: "panel_campaign.create",
    entity: "panel_campaign",
    entityId: created.id,
    tenantId,
    summary: `${tenant.name}: ${headline}`,
    after: { headline, detail, status },
  });

  return NextResponse.json({ id: created.id });
}
