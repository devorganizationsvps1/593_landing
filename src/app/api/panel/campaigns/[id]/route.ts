import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/panel/audit";
import { isPanelCampaignStatus } from "@/lib/panel/panel-campaigns";
import { requirePermissionApi } from "@/lib/panel/staff-auth";

export const runtime = "nodejs";

const HEADLINE_MAX = 80;
const DETAIL_MAX = 80;

type Ctx = { params: Promise<{ id: string }> };

function cleanLine(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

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
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Kampanya bulunamadı" }, { status: 404 });
  }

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

  const data: {
    tenantId?: string;
    headline?: string;
    detail?: string;
    status?: typeof existing.status;
  } = {};

  if (body.headline !== undefined) {
    const headline = cleanLine(body.headline, HEADLINE_MAX);
    if (!headline) {
      return NextResponse.json({ error: "Kampanya metni gerekli" }, { status: 400 });
    }
    data.headline = headline;
  }
  if (body.detail !== undefined) data.detail = cleanLine(body.detail, DETAIL_MAX);
  if (body.status !== undefined) {
    if (!isPanelCampaignStatus(body.status)) {
      return NextResponse.json({ error: "Durum geçersiz" }, { status: 400 });
    }
    data.status = body.status;
  }
  if (body.tenantId !== undefined) {
    const tenantId = body.tenantId.trim();
    const tenant = await prisma.tenant.findFirst({
      where: { id: tenantId, visible: true },
      select: { id: true },
    });
    if (!tenant) {
      return NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 });
    }
    data.tenantId = tenant.id;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ ok: true });
  }

  await prisma.panelCampaign.update({ where: { id }, data });
  await audit(session, {
    action: "panel_campaign.update",
    entity: "panel_campaign",
    entityId: id,
    tenantId: data.tenantId ?? existing.tenantId,
    summary: data.headline ?? existing.headline,
    before: {
      headline: existing.headline,
      detail: existing.detail,
      status: existing.status,
    },
    after: data,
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
