import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit, diffFields } from "@/lib/panel/audit";
import {
  cleanPlatforms,
  createDesignCardForPost,
  isContentStatus,
  isPlatform,
  postInclude,
  serializePost,
} from "@/lib/panel/content-posts";
import {
  requireSocialEditApi,
  resolveStaffUserId,
  socialOutOfScope,
  socialScopeAllowsPost,
} from "@/lib/panel/staff-auth";
import { isSocialPlatform, UNAPPROVED_NOTE } from "@/lib/social/formats";
import { notifyTaskAssigned } from "@/lib/panel/task-notify";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

type PatchBody = {
  title?: string;
  platform?: string;
  platforms?: string[];
  scheduledAt?: string;
  status?: string;
  brief?: string;
  caption?: string;
  mediaUrls?: string[];
  assigneeId?: string | null;
  designerId?: string | null;
  /** true → Durum panosunda tasarım kartı aç. */
  convertToCard?: boolean;
};

function cleanUrls(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((x) => String(x).trim()).filter((x) => /^https?:\/\//i.test(x)))].slice(0, 20);
}

/**
 * Paylaşım tarihi değişince bağlı tasarım kartının son tarihi de taşınır.
 * Kartta tarih elle değiştirildiyse (paylaşım tarihinden farklıysa) dokunulmaz.
 */
async function syncCardDueDate(opts: {
  cardId: string;
  previous: Date;
  next: Date;
  actorId: string | null;
}) {
  const { count } = await prisma.boardCard.updateMany({
    where: { id: opts.cardId, dueAt: opts.previous },
    data: { dueAt: opts.next },
  });
  if (count === 0) return;
  await prisma.boardCardActivity.create({
    data: {
      cardId: opts.cardId,
      actorId: opts.actorId,
      type: "due",
      message: "Son tarih içerik takviminden güncellendi",
      meta: { dueAt: opts.next },
    },
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { session, scope, error } = await requireSocialEditApi();
  if (error || !session) return error;
  const { id } = await ctx.params;
  if (!(await socialScopeAllowsPost(scope, id))) return socialOutOfScope();
  const existing = await prisma.contentPost.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "İçerik bulunamadı" }, { status: 404 });

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "JSON gerekli" }, { status: 400 });
  }

  const data: Parameters<typeof prisma.contentPost.update>[0]["data"] = {};
  if (body.title !== undefined) data.title = body.title.trim();
  let platforms: string[] | null = null;
  if (body.platforms !== undefined) {
    platforms = cleanPlatforms(body.platforms);
    if (!platforms.length) {
      return NextResponse.json({ error: "En az bir platform seçin" }, { status: 400 });
    }
  } else if (body.platform !== undefined && isPlatform(body.platform)) {
    platforms = [body.platform];
  }
  if (platforms) {
    data.platforms = platforms;
    data.platform = platforms[0]!;
  }
  if (body.scheduledAt !== undefined) {
    const d = new Date(body.scheduledAt);
    if (Number.isNaN(d.getTime())) {
      return NextResponse.json({ error: "Geçersiz tarih" }, { status: 400 });
    }
    data.scheduledAt = d;
  }
  if (body.status !== undefined) {
    if (!isContentStatus(body.status)) {
      return NextResponse.json({ error: "Geçersiz durum" }, { status: 400 });
    }
    data.status = body.status;
  }
  if (body.brief !== undefined) data.brief = body.brief.trim();
  if (body.caption !== undefined) data.caption = body.caption.trim();
  if (body.mediaUrls !== undefined) data.mediaUrls = cleanUrls(body.mediaUrls);
  // Denetçi hesabı ekip üyesi atayamaz, durum panosunda kart açamaz.
  if (scope === null) {
    if (body.assigneeId !== undefined) data.assigneeId = body.assigneeId?.trim() || null;
    if (body.designerId !== undefined) data.designerId = body.designerId?.trim() || null;
  }

  if (Object.keys(data).length > 0) {
    const updated = await prisma.contentPost.update({ where: { id }, data });
    // Tarih değişince "onaylanmadığı için paylaşılmadı" notu düşer (yeni saat beklenir).
    if (updated.scheduledAt.getTime() !== existing.scheduledAt.getTime()) {
      await prisma.contentPostTarget.updateMany({
        where: { postId: id, status: "pending", lastError: UNAPPROVED_NOTE },
        data: { lastError: null },
      });
    }
    // Platform listeden çıkarıldıysa henüz paylaşılmamış hedefi de düşer.
    if (platforms) {
      await prisma.contentPostTarget.deleteMany({
        where: {
          postId: id,
          status: { in: ["pending", "failed"] },
          platform: { notIn: platforms.filter(isSocialPlatform) },
        },
      });
    }
    if (
      existing.boardCardId &&
      updated.scheduledAt.getTime() !== existing.scheduledAt.getTime()
    ) {
      await syncCardDueDate({
        cardId: existing.boardCardId,
        previous: existing.scheduledAt,
        next: updated.scheduledAt,
        actorId: await resolveStaffUserId(session),
      });
    }
    const diff = diffFields(
      { title: existing.title, platform: existing.platform, scheduledAt: existing.scheduledAt, status: existing.status, assigneeId: existing.assigneeId, designerId: existing.designerId },
      { title: updated.title, platform: updated.platform, scheduledAt: updated.scheduledAt, status: updated.status, assigneeId: updated.assigneeId, designerId: updated.designerId },
    );
    if (diff) {
      await audit(session, {
        action: "content_post.update",
        entity: "content_post",
        entityId: id,
        tenantId: existing.tenantId,
        summary: `İçerik güncellendi: ${updated.title || id}`,
        before: diff.before,
        after: diff.after,
      });
    }
  }

  if (body.convertToCard && scope === null) {
    const actorId = await resolveStaffUserId(session);
    const r = await createDesignCardForPost({ postId: id, actorId });
    if (r.created && r.designerId) {
      const designerId = r.designerId;
      after(() => notifyTaskAssigned({ cardId: r.cardId, userIds: [designerId], actorId }));
    }
  }

  const full = await prisma.contentPost.findUnique({ where: { id }, include: postInclude });
  return NextResponse.json({ post: full ? serializePost(full) : null });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const { session, scope, error } = await requireSocialEditApi();
  if (error || !session) return error;
  const { id } = await ctx.params;
  if (!(await socialScopeAllowsPost(scope, id))) return socialOutOfScope();
  const existing = await prisma.contentPost.findUnique({
    where: { id },
    select: { id: true, tenantId: true, title: true },
  });
  if (!existing) return NextResponse.json({ error: "İçerik bulunamadı" }, { status: 404 });
  // Paylaşım sürerken silinirse yükleme yine tamamlanır ama kaydı kaybolur.
  const busy = await prisma.contentPostTarget.count({ where: { postId: id, status: "publishing" } });
  if (busy > 0) {
    return NextResponse.json({ error: "Paylaşım sürüyor; bitince silebilirsiniz." }, { status: 409 });
  }
  await prisma.contentPost.delete({ where: { id } });
  await audit(session, {
    action: "content_post.delete",
    entity: "content_post",
    entityId: id,
    tenantId: existing.tenantId,
    summary: `İçerik silindi: ${existing.title || id}`,
  });
  return NextResponse.json({ ok: true });
}
