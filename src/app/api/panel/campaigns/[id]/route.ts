import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import { parseCampaignFields } from "@/lib/panel/panel-campaign-rules";
import { isCampaignAssignee, toCampaignData, toYmd } from "@/lib/panel/panel-campaigns";
import { requirePermissionApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Kampanya metnini veya durumunu günceller. Reklam hesabına dokunmaz. */
export async function PATCH(request: Request, ctx: Ctx) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;
  const { id } = await ctx.params;

  const existing = await prisma.panelCampaign.findUnique({
    where: { id },
    select: {
      id: true,
      tenantId: true,
      headline: true,
      detail: true,
      status: true,
      type: true,
      startsOn: true,
      endsOn: true,
      assigneeId: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Kampanya bulunamadı" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }

  const before = {
    headline: existing.headline,
    detail: existing.detail,
    status: existing.status,
    type: existing.type,
    startsOn: toYmd(existing.startsOn),
    endsOn: toYmd(existing.endsOn),
    assigneeId: existing.assigneeId,
  };
  const parsed = parseCampaignFields(body, before);
  if (!parsed.fields) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const fields: typeof parsed.fields & { tenantId?: string } = { ...parsed.fields };

  // Değişmeyen sorumlu yeniden doğrulanmaz; ekipten ayrılan kişi kaydı kilitlemesin.
  if (
    fields.assigneeId &&
    fields.assigneeId !== existing.assigneeId &&
    !(await isCampaignAssignee(fields.assigneeId))
  ) {
    return NextResponse.json({ error: "Sorumlu bulunamadı" }, { status: 404 });
  }
  if (body.tenantId !== undefined) {
    const tenantId = typeof body.tenantId === "string" ? body.tenantId.trim() : "";
    const tenant = await prisma.tenant.findFirst({
      where: { id: tenantId, visible: true },
      select: { id: true },
    });
    if (!tenant) {
      return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
    }
    fields.tenantId = tenant.id;
  }

  if (Object.keys(fields).length === 0) {
    return NextResponse.json({ ok: true });
  }

  await prisma.panelCampaign.update({ where: { id }, data: toCampaignData(fields) });
  await audit(session, {
    action: "panel_campaign.update",
    entity: "panel_campaign",
    entityId: id,
    tenantId: fields.tenantId ?? existing.tenantId,
    summary: fields.headline ?? existing.headline,
    before,
    after: fields,
  });

  return NextResponse.json({ ok: true });
}

/** Kampanya metnini siler. Reklam hesabına dokunmaz. */
export async function DELETE(_request: Request, ctx: Ctx) {
  const { session, error } = await requirePermissionApi("brands.edit");
  if (error || !session) return error;
  const { id } = await ctx.params;

  const existing = await prisma.panelCampaign.findUnique({
    where: { id },
    select: { id: true, tenantId: true, headline: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Kampanya bulunamadı" }, { status: 404 });
  }

  await prisma.panelCampaign.delete({ where: { id } });
  await audit(session, {
    action: "panel_campaign.delete",
    entity: "panel_campaign",
    entityId: id,
    tenantId: existing.tenantId,
    summary: existing.headline,
  });

  return NextResponse.json({ ok: true });
}
