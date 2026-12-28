import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import SocialPublishingDashboard from "@/components/panel/SocialPublishingDashboard";
import { istanbulDayKey } from "@/lib/panel/client-calendar";
import { isStaffRole } from "@/lib/panel/host";
import { can } from "@/lib/panel/permissions";
import { resolvePanelTenant } from "@/lib/panel/data";
import { clientSocialScope } from "@/lib/panel/staff-auth";
import {
  listSocialTargets,
  loadAccountMatrix,
  loadSocialCounts,
  loadSocialHealth,
} from "@/lib/social/overview";

export const dynamic = "force-dynamic";

/** Sosyal medya otomatik paylaşım — sistem durumu, kuyruk, geçmiş, bağlı hesaplar. */
export default async function SocialPublishingPage({
  searchParams,
}: {
  searchParams: Promise<{ social?: string; social_error?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const h = await headers();
  const mode = h.get("x-panel-mode");
  const now = new Date();

  // Müşteri hesabı: yalnızca kendi markası, sistem durumu gösterilmez.
  // Marka panelinde marka host'tan gelir (üyelik layout'ta da doğrulanır);
  // denetçi hesabı ajans portalında üyesi olduğu markaları görür.
  const memberScope = clientSocialScope(session.user);
  let ids: string[] | null = null;
  if (mode === "tenant") {
    const slug = h.get("x-tenant-slug");
    const tenant = slug ? await resolvePanelTenant(slug) : null;
    if (!tenant) notFound();
    if (!memberScope?.includes(tenant.id)) redirect("/");
    ids = [tenant.id];
  } else if (mode === "staff") {
    const reviewer = session.user.reviewer && memberScope;
    if (!isStaffRole(session.user.role) && !reviewer) redirect("/");
    if (reviewer) ids = memberScope;
  } else {
    redirect("/login?error=AccessDenied");
  }

  if (ids) {
    const [counts, targets, matrix, sp] = await Promise.all([
      loadSocialCounts(ids),
      listSocialTargets(ids),
      loadAccountMatrix(ids),
      searchParams,
    ]);
    return (
      <SocialPublishingDashboard
        health={[]}
        counts={counts}
        targets={targets}
        // Gizli marka da listelensin: hesap bağlama satırı buradan açılır.
        matrix={matrix.map((m) => ({ ...m, visible: true }))}
        canEdit
        scoped
        notice={
          sp.social_error
            ? { level: "error", text: sp.social_error }
            : sp.social === "tiktok"
              ? { level: "ok", text: "TikTok hesabı bağlandı." }
              : null
        }
        today={istanbulDayKey(now)}
        now={now.toISOString()}
      />
    );
  }

  const [health, counts, targets, matrix] = await Promise.all([
    loadSocialHealth(),
    loadSocialCounts(),
    listSocialTargets(),
    loadAccountMatrix(),
  ]);

  return (
    <SocialPublishingDashboard
      health={health}
      counts={counts}
      targets={targets}
      matrix={matrix}
      canEdit={can(session.user.role, "brands.edit")}
      today={istanbulDayKey(now)}
      now={now.toISOString()}
    />
  );
}
