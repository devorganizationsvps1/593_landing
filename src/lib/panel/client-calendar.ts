/**
 * Marka (müşteri) panelindeki paylaşım takvimi — salt okunur, yalnızca o marka.
 * Ajans takvimiyle aynı bileşen ve aynı veri şekli kullanılır; ajans içi alanlar
 * (brief, sorumlu, tasarımcı, pano kartı, ham hata mesajları, hesap kimlikleri)
 * buradan ASLA dönmez — boşaltılarak serileştirilir.
 */
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { listContentPosts, type SerializedPost } from "@/lib/panel/content-posts";
import { resolvePanelTenant } from "@/lib/panel/data";
import { loadPublishState, type PublishState } from "@/lib/social/state";

const TZ = "Europe/Istanbul";

/** Müşteriye gösterilen genel paylaşım hatası (platformun ham hata metni yerine). */
export const CLIENT_PUBLISH_ERROR = "Paylaşım sırasında bir sorun oluştu; ekibimiz ilgileniyor.";

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function istanbulDayKey(d: Date): string {
  return dayFmt.format(d);
}

/** Markanın en az bir takvim içeriği var mı → menüde "Paylaşım takvimi" görünür. */
export async function tenantHasCalendar(tenantId: string): Promise<boolean> {
  const row = await prisma.contentPost.findFirst({
    where: { tenantId },
    select: { id: true },
  });
  return Boolean(row);
}

/** Ajans içi alanları boşaltır. */
function clientPost(p: SerializedPost): SerializedPost {
  return {
    ...p,
    brief: "",
    assigneeId: null,
    assigneeLabel: null,
    designerId: null,
    designerLabel: null,
    boardCard: null,
  };
}

/** Yalnızca verilen markanın içerikleri — ajans takvimiyle aynı şekilde. */
export async function listClientContentPosts(opts: {
  tenantId: string;
  from: Date;
  to: Date;
}): Promise<SerializedPost[]> {
  return (await listContentPosts(opts)).map(clientPost);
}

/**
 * İçeriğin paylaşım detayı (medya, platform formatları, durum, canlı bağlantı).
 * İçerik başka markaya aitse null — varlık bilgisi sızmaz.
 */
export async function loadClientPublishState(
  postId: string,
  tenantId: string,
): Promise<PublishState | null> {
  const state = await loadPublishState(postId);
  if (!state || state.post.tenantId !== tenantId) return null;
  return {
    ...state,
    accounts: state.accounts.map((a) => ({ ...a, externalId: "", status: "active", lastError: null })),
    targets: state.targets.map((t) => ({
      ...t,
      attempts: 0,
      lastError: t.lastError && t.status !== "published" ? CLIENT_PUBLISH_ERROR : null,
    })),
  };
}

/**
 * Marka paneli API koruması: marka her zaman host'tan (proxy başlığı) gelir,
 * istekten değil; oturum o markanın üyesi olmalı (layout ile aynı kural).
 */
export async function requireTenantMemberApi(): Promise<
  { tenantId: string; error: null } | { tenantId: null; error: NextResponse }
> {
  const session = await auth();
  if (!session?.user) {
    return { tenantId: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const h = await headers();
  const slug = h.get("x-panel-mode") === "tenant" ? h.get("x-tenant-slug") : null;
  const tenant = slug ? await resolvePanelTenant(slug) : null;
  if (!slug || !tenant) {
    return { tenantId: null, error: NextResponse.json({ error: "Marka bulunamadı" }, { status: 404 }) };
  }
  const ids = session.user.tenantIds;
  const member =
    ids.includes(tenant.id) ||
    (ids.length > 0 &&
      Boolean(await prisma.tenant.findFirst({ where: { id: { in: ids }, slug }, select: { id: true } })));
  if (!member) {
    return { tenantId: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { tenantId: tenant.id, error: null };
}

/** Oturumdaki marka üyelikleri bu içeriğin markasını kapsıyor mu (medya / kapak önizlemesi). */
export async function memberCanViewPost(tenantIds: string[], postId: string): Promise<boolean> {
  if (tenantIds.length === 0) return false;
  const post = await prisma.contentPost.findUnique({
    where: { id: postId },
    select: { tenantId: true, tenant: { select: { slug: true } } },
  });
  if (!post) return false;
  if (tenantIds.includes(post.tenantId)) return true;
  // Oturum eski tenant id tutuyorsa slug ile doğrula (layout ile aynı kural).
  return Boolean(
    await prisma.tenant.findFirst({
      where: { id: { in: tenantIds }, slug: post.tenant.slug },
      select: { id: true },
    }),
  );
}
