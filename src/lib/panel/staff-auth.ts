import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { isStaffRole } from "@/lib/panel/host";
import { can, type Permission } from "@/lib/panel/permissions";

/** Staff-only API guard (admin/team on agency portal). */
export async function requireStaffApi() {
  const session = await auth();
  if (!session?.user) {
    return {
      session: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!isStaffRole(session.user.role)) {
    return {
      session: null,
      error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { session, error: null };
}

/** İçerik takvimini okuma: staff veya görüntüleyici hesap. */
export async function requirePortalViewApi() {
  const session = await auth();
  if (!session?.user) {
    return {
      session: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!isStaffRole(session.user.role) && !session.user.viewOnly) {
    return {
      session: null,
      error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { session, error: null };
}

/** Staff + belirli yetki (bkz. permissions.ts). */
export async function requirePermissionApi(permission: Permission) {
  const result = await requireStaffApi();
  if (result.error || !result.session) return result;
  if (!can(result.session.user.role, permission)) {
    return {
      session: null,
      error: NextResponse.json(
        { error: "Bu işlem için yetkiniz yok" },
        { status: 403 },
      ),
    };
  }
  return result;
}

/**
 * JWT’deki id DB’de yoksa (reseed sonrası) e-posta ile çöz.
 * FK için güvenli User.id döner; bulunamazsa null.
 */
export async function resolveStaffUserId(session: {
  user: { id?: string | null; email?: string | null };
}): Promise<string | null> {
  const id = session.user.id?.trim();
  if (id) {
    const byId = await prisma.user.findFirst({
      where: { id, role: { in: ["admin", "team"] } },
      select: { id: true },
    });
    if (byId) return byId.id;
  }

  const email = session.user.email?.trim().toLowerCase();
  if (email) {
    const byEmail = await prisma.user.findFirst({
      where: { email, role: { in: ["admin", "team"] } },
      select: { id: true },
    });
    if (byEmail) return byEmail.id;
  }

  return null;
}

/** Paylaşım akışında çağıranın eriştiği marka kümesi: `null` = tüm markalar (ajans). */
export type SocialScope = string[] | null;

/**
 * Paylaşım akışı (içerik, medya, yayın, hesap bağlama) için kapı.
 * - Ajans (`brands.edit`): tüm markalar, `scope: null`.
 * - Müşteri hesabı (marka üyesi; denetçi hesabı da bir müşteri hesabıdır): yalnızca
 *   üyesi olduğu markalar. Bu hesap başka hiçbir staff kapısından geçemez
 *   (oturumdaki rolü `client`), yani erişimi bu fonksiyonu çağıran rotalarla sınırlıdır.
 *   Görüntüleyici hesabın üyeliği oturumda boştur, buradan geçemez.
 * Kapsamlı çağrıda her rota hedef markayı `socialScopeAllows*` ile doğrulamalıdır.
 */
export async function requireSocialEditApi() {
  const session = await auth();
  if (!session?.user) {
    return {
      session: null,
      scope: null as SocialScope,
      userId: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (isStaffRole(session.user.role) && can(session.user.role, "brands.edit")) {
    return { session, scope: null as SocialScope, userId: await resolveStaffUserId(session), error: null };
  }
  const memberScope = clientSocialScope(session.user);
  if (memberScope) {
    return {
      session,
      scope: memberScope as SocialScope,
      userId: session.user.id || null,
      error: null,
    };
  }
  return {
    session: null,
    scope: null as SocialScope,
    userId: null,
    error: NextResponse.json({ error: "Bu işlem için yetkiniz yok" }, { status: 403 }),
  };
}

/** Müşteri hesabının paylaşım kapsamı (üyesi olduğu markalar); müşteri değilse ya da üyeliği yoksa null. */
export function clientSocialScope(user: { role?: string | null; tenantIds?: string[] }): string[] | null {
  if (user.role !== "client" || !user.tenantIds?.length) return null;
  return [...user.tenantIds];
}

export function socialScopeAllowsTenant(scope: SocialScope, tenantId: string): boolean {
  return scope === null || scope.includes(tenantId);
}

/** İçerik kapsam içinde mi (ajans için sorgu yapılmaz). */
export async function socialScopeAllowsPost(scope: SocialScope, postId: string): Promise<boolean> {
  if (scope === null) return true;
  const post = await prisma.contentPost.findUnique({ where: { id: postId }, select: { tenantId: true } });
  return Boolean(post && scope.includes(post.tenantId));
}

/** Kapsam dışı içerik: varlık bilgisi sızdırmamak için 404. */
export function socialOutOfScope() {
  return NextResponse.json({ error: "İçerik bulunamadı" }, { status: 404 });
}
