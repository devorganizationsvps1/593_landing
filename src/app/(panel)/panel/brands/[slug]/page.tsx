import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import AlertActions from "@/components/panel/AlertActions";
import AuditLogTable from "@/components/panel/AuditLogTable";
import BrandIntegrationToggles from "@/components/panel/BrandIntegrationToggles";
import BrandOwnerSelect from "@/components/panel/BrandOwnerSelect";
import BrandBudgetPlanner from "@/components/panel/BrandBudgetPlanner";
import BrandMeetingsList from "@/components/panel/BrandMeetingsList";
import BrandNotes from "@/components/panel/BrandNotes";
import BrandReportPanel from "@/components/panel/BrandReportPanel";
import BrandDetailHeaderActions from "@/components/panel/BrandDetailHeaderActions";
import BrandPanelLinkActions from "@/components/panel/BrandPanelLinkActions";
import BrandPanelPassword from "@/components/panel/BrandPanelPassword";
import { StatusBadge } from "@/components/panel/StatusBadge";
import TenantSettingsForm from "@/components/panel/TenantSettingsForm";
import BrandStatusExplainer from "@/components/panel/BrandStatusExplainer";
import BrandSocialAccounts from "@/components/panel/BrandSocialAccounts";
import BrandDetailTabs from "@/components/panel/BrandDetailTabs";
import { oauthAvailability } from "@/lib/social/oauth-providers";
import { metaOAuthAvailability } from "@/lib/social/meta-oauth";
import { PanelTable } from "@/components/panel/ui";
import { prisma } from "@/lib/db";
import {
  brandInitials,
  resolveBrandCover,
} from "@/lib/panel/brand-logos";
import { loadBrandBudgetPlan, tenantHasBudgetPlan } from "@/lib/panel/brand-budget";
import { getBrandMissingIntegrations } from "@/lib/panel/brand-onboarding";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { resolveMetaAccountId } from "@/lib/panel/meta-ad-account-map";
import { listAuditLogs, listStaffOptions } from "@/lib/panel/audit-query";
import { meetingInclude, serializeMeeting } from "@/lib/panel/meetings";
import { listBrandNotes, type SerializedNote } from "@/lib/panel/brand-notes";
import { listBrandReports, type SerializedReport } from "@/lib/panel/brand-report";
import { loadSetupChecks, type SetupCheckRow } from "@/lib/panel/setup-checks";
import { listNotifications, type SerializedNotification } from "@/lib/panel/notify";
import { fixedTeamOrderBy, fixedTeamWhere } from "@/lib/panel/teams";
import { getTenantBundle } from "@/lib/panel/data";
import { formatDateTime, formatNumber, formatTry } from "@/lib/panel/format";
import { isStaffRole, rootDomain } from "@/lib/panel/host";
import { can } from "@/lib/panel/permissions";
import { resolvePanelDateRange } from "@/lib/panel/period";
import { loadTenantSettingsInitial } from "@/lib/panel/tenant-settings";
import { loadTenantStatus } from "@/lib/panel/tenant-status";
import { useMockPanelData } from "@/lib/integrations/tokens";
import { serializeAccount } from "@/lib/social/state";
import type { MockSyncJob } from "@/lib/panel/mock-data";

const SYNC_LABEL = {
  pending: "Bekliyor",
  running: "Çalışıyor",
  success: "Başarılı",
  error: "Hata",
} as const;

function latestProviderSync(
  jobs: MockSyncJob[],
  provider: "meta" | "google",
): string {
  let best: string | null = null;
  for (const j of jobs) {
    if (j.provider !== provider || !j.lastSuccessAt) continue;
    if (!best || new Date(j.lastSuccessAt) > new Date(best)) {
      best = j.lastSuccessAt;
    }
  }
  return best ? formatDateTime(best) : "Henüz çekilmedi";
}

function IconSpend({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path
        d="M12 3v18M16.5 7.5C16.5 5.57 14.49 4 12 4S7.5 5.57 7.5 7.5 9.51 11 12 11s4.5 1.57 4.5 3.5S14.49 18 12 18s-4.5-1.57-4.5-3.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconConvert({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path
        d="M7 7h11M18 7l-3-3M18 7l-3 3M17 17H6M6 17l3-3M6 17l3 3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconClock({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M12 8v4.5l3 1.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M8.5 12.5 11 15l4.5-5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconLink({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path
        d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10.5 5.43"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07L13.5 18.57"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconAlert({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path
        d="M12 4.5 20.5 19h-17L12 4.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M12 10v4M12 16.5v.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconSync({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path
        d="M4.5 12a7.5 7.5 0 0 1 12.7-5.4L19 9M19.5 12a7.5 7.5 0 0 1-12.7 5.4L5 15"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19 5v4h-4M5 19v-4h4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    month?: string;
    period?: string;
    start?: string;
    end?: string;
  }>;
};

export default async function BrandDetailPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) {
    redirect("/");
  }

  const h = await headers();
  const panelMode = h.get("x-panel-mode");
  if (panelMode !== "staff") {
    redirect("/login?error=AccessDenied");
  }

  const { slug: rawSlug } = await params;
  const slug = decodeURIComponent(rawSlug).trim().toLowerCase();
  if (!slug) notFound();

  const range = await resolvePanelDateRange(await searchParams);
  const bundle = await getTenantBundle(slug, {
    from: range.startDate,
    to: range.endDate,
  });
  if (!bundle) notFound();

  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const isLocal = host.includes("localhost") || host.startsWith("127.");
  const root = rootDomain();
  const panelHost = isLocal
    ? `${bundle.tenant.slug}.localhost:3006`
    : `${bundle.tenant.slug}.${root}`;
  const panelProto = isLocal ? "http" : "https";
  const panelUrl = `${panelProto}://${panelHost}/`;

  let clientOk = useMockPanelData();
  if (!clientOk) {
    const count = await prisma.membership.count({
      where: {
        tenantId: bundle.tenant.id,
        user: { role: "client" },
      },
    });
    clientOk = count > 0;
  }

  const isUnknown = bundle.health === "unknown";
  const cover = resolveBrandCover({
    slug: bundle.tenant.slug,
    name: bundle.tenant.name,
    coverUrl: bundle.tenant.coverUrl,
  });

  const openAlerts = bundle.alerts.filter((a) => !a.resolved);
  const { thresholds, syncJobs } = bundle;
  const { initial: loadedSettings, existsInDb } =
    await loadTenantSettingsInitial(slug, bundle);
  // Müşteri şifreleri yalnızca yetkili role gönderilir (RSC payload'a girmesin).
  const settingsInitial = can(session.user.role, "users.viewPasswords")
    ? loadedSettings
    : {
        ...loadedSettings,
        clientUsers: loadedSettings.clientUsers.map((u) => ({
          ...u,
          passwordPlain: null,
        })),
      };
  const [budgetOk, budgetPlan] = existsInDb
    ? await Promise.all([
        tenantHasBudgetPlan(bundle.tenant.id),
        loadBrandBudgetPlan(slug, {
          from: range.startDate,
          to: range.endDate,
        }),
      ])
    : ([true, null] as const);
  const [ownerRow, staffOptions, recentAudit, recentMeetings] = existsInDb
    ? await Promise.all([
        prisma.tenant.findUnique({
          where: { id: bundle.tenant.id },
          select: { ownerId: true, disabledIntegrations: true },
        }),
        listStaffOptions(),
        listAuditLogs({ tenantId: bundle.tenant.id, take: 10 }),
        prisma.meeting.findMany({
          where: { tenantId: bundle.tenant.id },
          include: meetingInclude,
          orderBy: { startsAt: "desc" },
          take: 5,
        }),
      ])
    : [
        null,
        [] as Awaited<ReturnType<typeof listStaffOptions>>,
        { rows: [], nextBefore: null } as Awaited<ReturnType<typeof listAuditLogs>>,
        [],
      ];
  const disabledIntegrations = ownerRow?.disabledIntegrations ?? [];
  const socialAccounts = existsInDb
    ? (
        await prisma.socialAccount.findMany({
          where: { tenantId: bundle.tenant.id },
          orderBy: { platform: "asc" },
        })
      ).map(serializeAccount)
    : [];
  const tenantStatus = bundle.tenant.visible
    ? await loadTenantStatus(bundle, budgetPlan)
    : null;
  const [notes, setupRows, noteTeams, recentReports, reportSettings, notifications] = existsInDb
    ? await Promise.all([
        listBrandNotes(bundle.tenant.id),
        loadSetupChecks([bundle.tenant.id]).then((m) => m.get(bundle.tenant.id) ?? []),
        prisma.team.findMany({
          where: fixedTeamWhere,
          orderBy: fixedTeamOrderBy,
          select: { id: true, name: true, color: true },
        }),
        listBrandReports(bundle.tenant.id, 5),
        prisma.tenant.findUnique({
          where: { id: bundle.tenant.id },
          select: { reportFrequency: true, reportEmails: true },
        }),
        listNotifications(bundle.tenant.id, 10),
      ])
    : [
        [] as SerializedNote[],
        [] as SetupCheckRow[],
        [] as Array<{ id: string; name: string; color: string }>,
        [] as SerializedReport[],
        null,
        [] as SerializedNotification[],
      ];
  const missing = getBrandMissingIntegrations({
    disabled: disabledIntegrations,
    tenant: bundle.tenant,
    clientOk,
    budgetOk,
  });

  const setupMissing = setupRows.filter((r) => r.status === "missing");
  const setupOk =
    missing.length === 0 && setupMissing.length === 0 && setupRows.length > 0;

  return (
    <div className="space-y-6">
      <p className="text-xs text-panel-fg-secondary">
        <Link href="/brands" className="text-panel-accent hover:underline">
          ← Markalar
        </Link>
      </p>

      <div className="flex flex-wrap items-start gap-4">
        <div className="size-20 shrink-0 overflow-hidden rounded-panel-lg border border-panel-border bg-panel-surface-muted sm:size-24">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cover.src}
              alt=""
              className={
                cover.fit === "cover"
                  ? "h-full w-full object-cover"
                  : "h-full w-full object-contain p-3"
              }
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-2xl font-semibold text-panel-fg-muted">
              {brandInitials(bundle.tenant.name)}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight text-panel-fg">
            {bundle.tenant.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {bundle.tenant.visible ? null : (
              <span className="rounded-md border border-panel-border bg-panel-surface-muted px-2 py-1 text-xs font-semibold text-panel-fg-secondary">
                Devre dışı
              </span>
            )}
            <span className="rounded-md bg-panel-surface-muted px-2 py-1 text-xs font-medium text-panel-fg-secondary">
              {bundle.tenant.type === "ecommerce" ? "E-ticaret" : "Lead"}
            </span>
            <code className="text-xs text-panel-fg-muted">{bundle.tenant.slug}</code>
            {existsInDb ? (
              <BrandOwnerSelect
                tenantSlug={bundle.tenant.slug}
                ownerId={ownerRow?.ownerId ?? null}
                staff={staffOptions}
                disabled={!can(session.user.role, "brands.edit")}
              />
            ) : null}
          </div>
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 text-xs text-panel-fg-secondary">
            <IconLink className="size-3.5 shrink-0 text-panel-fg-muted" />
            <a
              href={panelUrl}
              className="min-w-0 break-all font-mono text-panel-fg hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              {panelHost}
            </a>
            <BrandPanelLinkActions panelHost={panelHost} panelUrl={panelUrl} />
            {existsInDb &&
            clientOk &&
            can(session.user.role, "brands.viewPanelPassword") ? (
              <BrandPanelPassword tenantSlug={bundle.tenant.slug} />
            ) : null}
          </div>
        </div>

        <BrandDetailHeaderActions
          tenantSlug={bundle.tenant.slug}
          metaLastSynced={latestProviderSync(syncJobs, "meta")}
          googleLastSynced={latestProviderSync(syncJobs, "google")}
          active={bundle.tenant.visible}
        />
      </div>

      {!bundle.tenant.visible ? (
        <p className="rounded-panel-md border border-panel-border bg-panel-surface-muted px-4 py-3 text-sm text-panel-fg-secondary">
          Bu marka devre dışı. Meta ve Google’dan yeni veri çekilmez. Ayarlardan
          tekrar aktif edebilirsiniz.
        </p>
      ) : null}

      {openAlerts.length > 0 ? (
        <a
          href="#uyarilar"
          className="flex items-center justify-between gap-3 rounded-panel-md border border-amber-200 bg-panel-warn-bg px-4 py-3 text-sm text-panel-fg hover:opacity-95"
        >
          <span>
            <strong className="font-semibold">{openAlerts.length} açık uyarı</strong>{" "}
            — atamak veya &ldquo;Çözüldü&rdquo; için uyarılar bölümüne gidin.
          </span>
          <span className="shrink-0 font-medium">Uyarılara git ↓</span>
        </a>
      ) : null}

      {tenantStatus ? (
        <BrandStatusExplainer status={tenantStatus} openAlerts={openAlerts} />
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="min-w-0 rounded-panel-md border border-panel-border bg-panel-surface px-4 py-3 shadow-panel">
          <p className="flex items-center gap-1.5 text-xs font-medium text-panel-fg-secondary">
            <IconSpend className="size-3.5 shrink-0 text-panel-fg-muted" />
            Harcama
          </p>
          <p className="mt-2 text-xl font-semibold tracking-tight text-panel-fg tabular-nums">
            {isUnknown
              ? "—"
              : formatTry(bundle.periodSpend, bundle.tenant.currency)}
          </p>
        </div>
        <div className="min-w-0 rounded-panel-md border border-panel-border bg-panel-surface px-4 py-3 shadow-panel">
          <p className="flex items-center gap-1.5 text-xs font-medium text-panel-fg-secondary">
            <IconConvert className="size-3.5 shrink-0 text-panel-fg-muted" />
            Dönüşüm
          </p>
          <p className="mt-2 text-xl font-semibold tracking-tight text-panel-fg tabular-nums">
            {isUnknown ? "—" : formatNumber(bundle.periodConv)}
          </p>
        </div>
        <div className="col-span-2 min-w-0 rounded-panel-md border border-panel-border bg-panel-surface px-4 py-3 shadow-panel sm:col-span-1">
          <p className="flex items-center gap-1.5 text-xs font-medium text-panel-fg-secondary">
            <IconClock className="size-3.5 shrink-0 text-panel-fg-muted" />
            Son kontrol
          </p>
          <p className="mt-2 text-base font-semibold tracking-tight text-panel-fg tabular-nums">
            {formatDateTime(bundle.lastCheckAt)}
          </p>
        </div>
      </div>

      <BrandDetailTabs
        defaultTab="genel"
        tabs={[
          { id: "genel", label: "Genel" },
          { id: "butce", label: "Bütçe" },
          {
            id: "uyarilar",
            label: "Uyarılar",
            badge: openAlerts.length || null,
          },
          { id: "icerik", label: "İçerik" },
          { id: "baglanti", label: "Bağlantılar" },
          { id: "ayarlar", label: "Ayarlar" },
        ]}
        panels={{
          genel: (
            <div className="space-y-4">
              <section className="rounded-panel-md border border-panel-border bg-panel-surface p-4 shadow-panel">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-panel-fg">
                  <IconCheck className="size-4 text-panel-fg-muted" />
                  Kurulum
                  {setupOk ? (
                    <span className="text-xs font-medium text-panel-ok">Tamam</span>
                  ) : missing.length + setupMissing.length > 0 ? (
                    <span className="text-xs font-medium text-panel-warn">
                      {missing.length + setupMissing.length} eksik
                    </span>
                  ) : null}
                </h3>
                <div className="mt-3 space-y-2">
                  {missing.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {missing.map((m) => (
                        <span
                          key={m}
                          className="rounded bg-panel-warn-bg px-1.5 py-0.5 text-xs font-medium text-panel-warn ring-1 ring-amber-200"
                        >
                          {m}
                        </span>
                      ))}
                      <a
                        href="#ayarlar"
                        className="text-xs font-medium text-panel-accent hover:underline"
                      >
                        Eksikleri tamamla
                      </a>
                    </div>
                  ) : null}
                  <ul className="grid gap-1 sm:grid-cols-2">
                    {setupRows.map((r) => (
                      <li
                        key={r.key}
                        className="flex items-center gap-1.5 text-xs"
                        title={r.detail ?? undefined}
                      >
                        <span
                          className={
                            r.status === "ok"
                              ? "font-bold text-panel-ok"
                              : r.status === "missing"
                                ? "font-bold text-panel-critical"
                                : "text-panel-fg-muted"
                          }
                        >
                          {r.status === "ok"
                            ? "✓"
                            : r.status === "missing"
                              ? "✕"
                              : "?"}
                        </span>
                        <span className="text-panel-fg-secondary">{r.label}</span>
                      </li>
                    ))}
                    {setupRows.length === 0 ? (
                      <li className="text-xs text-panel-fg-muted">
                        UTM, GA4, Pixel/CAPI — senkron sonrası dolar
                      </li>
                    ) : null}
                  </ul>
                </div>
              </section>
            </div>
          ),
          butce: (
            <BrandBudgetPlanner plan={budgetPlan} existsInDb={existsInDb} />
          ),
          uyarilar: (
            <section className="space-y-4 rounded-panel-md border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-panel-fg">
                  <IconAlert className="size-4 text-panel-fg-muted" />
                  Uyarılar
                </h3>
                <p className="mt-1 text-xs text-panel-fg-secondary">
                  Atama · çözüm · eşikler
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <div className="rounded-panel-md border border-panel-border bg-panel-surface-muted px-4 py-3">
                  <p className="text-xs text-panel-fg-secondary">
                    Dönüşüm kesintisi
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {thresholds.convDropoutDays} gün
                  </p>
                </div>
                <div className="rounded-panel-md border border-panel-border bg-panel-surface-muted px-4 py-3">
                  <p className="text-xs text-panel-fg-secondary">Min harcama</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {thresholds.minSpendForAlert} {bundle.tenant.currency}
                  </p>
                </div>
              </div>
              {openAlerts.length === 0 ? (
                <p className="text-sm text-panel-fg-secondary">Açık uyarı yok.</p>
              ) : (
                <PanelTable
                  headers={[
                    "Önem",
                    "Tür",
                    "Mesaj",
                    "Sorumlu / işlem",
                    "Güncelleme",
                  ]}
                >
                  {openAlerts.map((a) => (
                    <tr key={a.id} className="text-panel-fg">
                      <td className="px-3 py-2.5">
                        <StatusBadge status={a.severity} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-panel-fg-muted">
                        {a.type}
                      </td>
                      <td className="px-3 py-2.5 text-sm">{a.message}</td>
                      <td className="px-3 py-2.5">
                        <AlertActions alertId={a.id} assignee={a.assignee} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-panel-fg-secondary">
                        {formatDateTime(a.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </PanelTable>
              )}
              {notifications.length > 0 ? (
                <div className="space-y-2 border-t border-panel-border pt-3">
                  <p className="text-xs font-medium text-panel-fg-secondary">
                    Son bildirimler
                  </p>
                  <ul className="divide-y divide-panel-border text-xs">
                    {notifications.map((n) => (
                      <li
                        key={n.id}
                        className="flex flex-wrap items-center gap-2 py-1.5"
                      >
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            n.status === "sent"
                              ? "bg-panel-ok-bg text-panel-ok"
                              : n.status === "failed"
                                ? "bg-panel-critical-bg text-panel-critical"
                                : "bg-panel-surface-muted text-panel-fg-secondary"
                          }`}
                        >
                          {n.channel === "whatsapp"
                            ? "WhatsApp"
                            : n.channel === "email"
                              ? "E-posta"
                              : "—"}{" "}
                          ·{" "}
                          {n.status === "sent"
                            ? "gönderildi"
                            : n.status === "failed"
                              ? "başarısız"
                              : "atlandı"}
                        </span>
                        <span className="text-panel-fg">{n.recipient}</span>
                        <span className="ml-auto text-panel-fg-muted">
                          {formatDateTime(n.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ),
          icerik: existsInDb ? (
            <div className="space-y-5">
              <BrandNotes
                tenantSlug={bundle.tenant.slug}
                initialNotes={notes}
                teams={noteTeams}
                canEdit={can(session.user.role, "brands.edit")}
              />
              <BrandReportPanel
                tenantSlug={bundle.tenant.slug}
                defaultFrom={range.startDate}
                defaultTo={range.endDate}
                frequency={reportSettings?.reportFrequency ?? "none"}
                emails={reportSettings?.reportEmails ?? []}
                recent={recentReports}
                canEdit={can(session.user.role, "brands.edit")}
              />
              <BrandMeetingsList
                meetings={recentMeetings.map(serializeMeeting)}
                tenantSlug={bundle.tenant.slug}
                canManage={can(session.user.role, "meetings.manage")}
              />
            </div>
          ) : (
            <p className="text-sm text-panel-fg-secondary">
              Not / rapor / toplantı için markanın DB’de olması gerekir.
            </p>
          ),
          baglanti: (
            <div className="space-y-5">
              {existsInDb ? (
                <BrandIntegrationToggles
                  tenantSlug={bundle.tenant.slug}
                  disabled={disabledIntegrations}
                  canEdit={can(session.user.role, "brands.edit")}
                  connections={{
                    meta: resolveMetaAccountId(bundle.tenant),
                    google_ads: resolveAdsCustomerId(bundle.tenant),
                    ga4: bundle.tenant.mapping.ga4PropertyId ?? null,
                    gtm: bundle.tenant.mapping.gtmContainerId ?? null,
                    gsc: bundle.tenant.mapping.gscSiteUrl ?? null,
                  }}
                />
              ) : null}
              {existsInDb ? (
                <BrandSocialAccounts
                  tenantSlug={bundle.tenant.slug}
                  initial={socialAccounts}
                  canEdit={can(session.user.role, "brands.edit")}
                  oauth={oauthAvailability()}
                  metaOAuth={metaOAuthAvailability()}
                />
              ) : null}
              <section className="space-y-3 rounded-panel-md border border-panel-border bg-panel-surface p-4 shadow-panel">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-panel-fg">
                  <IconSync className="size-4 text-panel-fg-muted" />
                  Veri çekimi ({syncJobs.length})
                </h3>
                <p className="text-xs text-panel-fg-secondary">
                  <Link
                    href="/brands/sync"
                    className="text-panel-accent hover:underline"
                  >
                    Tüm markalar
                  </Link>
                </p>
                {syncJobs.length === 0 ? (
                  <p className="text-sm text-panel-fg-secondary">
                    Henüz sync kaydı yok.
                  </p>
                ) : (
                  <PanelTable
                    headers={[
                      "Provider",
                      "Servis",
                      "Durum",
                      "Son başarı",
                      "Hata",
                    ]}
                  >
                    {syncJobs.map((j) => (
                      <tr
                        key={`${j.provider}-${j.service}-${j.objective ?? "default"}`}
                        className="text-panel-fg"
                      >
                        <td className="px-3 py-2.5 capitalize">{j.provider}</td>
                        <td className="px-3 py-2.5 font-mono text-xs">
                          {j.service}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={
                              j.status === "success"
                                ? "text-panel-ok"
                                : j.status === "error"
                                  ? "text-panel-critical"
                                  : "text-panel-fg-muted"
                            }
                          >
                            {SYNC_LABEL[j.status]}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs text-panel-fg-secondary">
                          {formatDateTime(j.lastSuccessAt)}
                        </td>
                        <td className="max-w-xs px-3 py-2.5 text-xs text-panel-critical">
                          {j.status === "error" ? (j.error ?? "—") : "—"}
                        </td>
                      </tr>
                    ))}
                  </PanelTable>
                )}
              </section>
              {existsInDb ? (
                <section className="space-y-3 rounded-panel-md border border-panel-border bg-panel-surface p-4 shadow-panel">
                  <h3 className="text-sm font-semibold text-panel-fg">
                    Son işlemler
                  </h3>
                  <p className="text-xs text-panel-fg-secondary">
                    <Link
                      href={`/audit?tenant=${encodeURIComponent(bundle.tenant.slug)}`}
                      className="text-panel-accent hover:underline"
                    >
                      Tümü
                    </Link>
                  </p>
                  <AuditLogTable rows={recentAudit.rows} showTenant={false} />
                </section>
              ) : null}
            </div>
          ),
          ayarlar: (
            <div className="space-y-4">
              {!existsInDb ? (
                <div className="rounded-panel-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  Bu marka henüz DB’de yok (yalnızca mock). Kaydetmek için seed
                  veya Meta provision çalıştırın.
                </div>
              ) : null}
              <TenantSettingsForm
                initial={settingsInitial}
                tenantSlug={slug}
                rootDomain={root}
                allowDelete={
                  existsInDb && can(session.user.role, "brands.delete")
                }
                canManageClientUser={can(session.user.role, "users.manage")}
                canEditIdentity={can(session.user.role, "brands.editIdentity")}
                detailBasePath="/brands"
              />
            </div>
          ),
        }}
      />
    </div>
  );
}
