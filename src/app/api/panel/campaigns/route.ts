import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import { parseCampaignFields } from "@/lib/panel/panel-campaign-rules";
import { isCampaignAssignee, toCampaignData } from "@/lib/panel/panel-campaigns";
import { requirePermissionApi, resolveStaffUserId } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

/** Yeni kampanya metni. Reklam hesabına dokunmaz. */
export async function POST(request: Request) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }

  // Başlık zorunlu: hiç gönderilmediyse de boş sayılıp reddedilir.
  const parsed = parseCampaignFields({ ...body, headline: body.headline ?? "" });
  if (!parsed.fields) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const { fields } = parsed;
  const headline = fields.headline ?? "";
  const tenantId = typeof body.tenantId === "string" ? body.tenantId.trim() : "";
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

  if (fields.assigneeId && !(await isCampaignAssignee(fields.assigneeId))) {
    return NextResponse.json({ error: "Sorumlu bulunamadı" }, { status: 404 });
  }

  const createdById = await resolveStaffUserId(session);
  const created = await prisma.panelCampaign.create({
    data: { ...toCampaignData(fields), headline, tenantId, createdById },
    select: { id: true },
  });

  await audit(session, {
    action: "panel_campaign.create",
    entity: "panel_campaign",
    entityId: created.id,
    tenantId,
    summary: `${tenant.name}: ${headline}`,
    after: fields,
  });

  return NextResponse.json({ id: created.id });
}
