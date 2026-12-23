import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import SocialPublishingDashboard from "@/components/panel/SocialPublishingDashboard";
import { istanbulDayKey } from "@/lib/panel/client-calendar";
import { isStaffRole } from "@/lib/panel/host";
import { can } from "@/lib/panel/permissions";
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
  // Denetçi hesabı: yalnızca üyesi olduğu markalar, sistem durumu gösterilmez.
  const reviewer = session.user.reviewer && session.user.tenantIds.length > 0;
  if (!isStaffRole(session.user.role) && !reviewer) redirect("/");
  const h = await headers();
  if (h.get("x-panel-mode") !== "staff") redirect("/login?error=AccessDenied");

  const now = new Date();

  if (reviewer) {
    const ids = session.user.tenantIds;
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
