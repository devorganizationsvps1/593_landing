import Link from "next/link";
import { ArrowLeft, Link2, RefreshCw } from "lucide-react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import AlertActions from "@/components/panel/AlertActions";
import AuditLogTable from "@/components/panel/AuditLogTable";
import BrandIntegrationToggles from "@/components/panel/BrandIntegrationToggles";
import BrandOwnerSelect from "@/components/panel/BrandOwnerSelect";
import BrandBudgetPlanner from "@/components/panel/BrandBudgetPlanner";
import BrandMeetingsList from "@/components/panel/BrandMeetingsList";
import BrandGeoPanel from "@/components/panel/BrandGeoPanel";
import BrandNotes from "@/components/panel/BrandNotes";
import BrandReportPanel from "@/components/panel/BrandReportPanel";
import BrandDetailHeaderActions from "@/components/panel/BrandDetailHeaderActions";
import BrandPanelLinkActions from "@/components/panel/BrandPanelLinkActions";
import BrandPanelPassword from "@/components/panel/BrandPanelPassword";
import { StatusBadge } from "@/components/panel/StatusBadge";
import TenantSettingsForm from "@/components/panel/TenantSettingsForm";
import AgencyBrandPerformance from "@/components/panel/AgencyBrandPerformance";
import BrandCampaignTable, {
  PROVIDER_LABEL,
  ProviderMark,
  controlHref,
} from "@/components/panel/brands/BrandCampaignTable";
import BrandHeaderMenu from "@/components/panel/brands/BrandHeaderMenu";
import BrandImage from "@/components/panel/brands/BrandImage";
import BrandOverview, { SetupSteps, type ChannelRow } from "@/components/panel/brands/BrandOverview";
import { StatusPill, TYPE_LABEL } from "@/components/panel/brands/brand-parts";
import BrandStatusExplainer from "@/components/panel/BrandStatusExplainer";
import BrandSocialAccounts from "@/components/panel/BrandSocialAccounts";
import BrandDetailTabs from "@/components/panel/BrandDetailTabs";
import { oauthAvailability } from "@/lib/social/oauth-providers";
import { metaOAuthAvailability } from "@/lib/social/meta-oauth";
import { PanelTable } from "@/components/panel/ui";
import { prisma } from "@/lib/db";
import { loadPlatformCampaigns } from "@/lib/panel/brand-directory";
import {
  buildCampaignRows,
  buildSetupSteps,
  conversionParts,
  dailyTrend,
  totalsOf,
  withTodaySpend,
} from "@/lib/panel/brand-overview";
import { countCampaigns, type AdProvider } from "@/lib/panel/campaign-status";
import { isSpendKnown, loadTodaySpend, spendSyncedThrough } from "@/lib/panel/today-spend";
import { canAccessAdsPublish } from "@/lib/panel/ads-publish/access-policy";
import { loadBrandBudgetPlan, tenantHasBudgetPlan } from "@/lib/panel/brand-budget";
import { getBrandMissingIntegrations } from "@/lib/panel/brand-onboarding";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { resolveMetaAccountId } from "@/lib/panel/meta-ad-account-map";
import { listAuditLogs, listStaffOptions } from "@/lib/panel/audit-query";
import { meetingInclude, serializeMeeting } from "@/lib/panel/meetings";
import { loadGeoState } from "@/lib/panel/geo-store";
import { listBrandNotes, type SerializedNote } from "@/lib/panel/brand-notes";
import { listBrandReports, type SerializedReport } from "@/lib/panel/brand-report";
import { SETUP_CHECK_LABEL, expectedSetupChecks, loadSetupChecks, type SetupCheckRow } from "@/lib/panel/setup-checks";
import { listNotifications, type SerializedNotification } from "@/lib/panel/notify";
import { fixedTeamOrderBy, fixedTeamWhere } from "@/lib/panel/teams";
import { getTenantBundle } from "@/lib/panel/data";
import { formatDateTime, formatTry } from "@/lib/panel/format";
import { isStaffRole, rootDomain } from "@/lib/panel/host";
import { can } from "@/lib/panel/permissions";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { formatYmdTr } from "@/lib/date/tr";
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
          select: { ownerId: true, disabledIntegrations: true, metaCurrency: true },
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

  const today = await getIstanbulTodayYmd();
  const geoState = existsInDb ? await loadGeoState(bundle.tenant.id) : null;
  const [platformBy, hourlyBy, self] = await Promise.all([
    loadPlatformCampaigns([bundle.tenant.id]),
    loadTodaySpend([bundle.tenant.id], today),
    prisma.user.findFirst({
      where: session.user.email ? { email: session.user.email } : { id: session.user.id ?? "" },
      select: { name: true, email: true, role: true },
    }),
  ]);
  const { slug: tenantSlug, currency } = bundle.tenant;
  const platform = platformBy.get(bundle.tenant.id) ?? { list: [], known: [], unknown: [] };
  const campaigns = buildCampaignRows(bundle, platform);
  const setup = buildSetupSteps({
    checks: setupRows,
    expected: expectedSetupChecks(disabledIntegrations).map((key) => ({ key, label: SETUP_CHECK_LABEL[key] })),
    missing,
  });
  const utm = setupRows.find((r) => r.key === "utm");

  const accountIds: Record<AdProvider, string | null> = {
    meta: resolveMetaAccountId(bundle.tenant),
    google: resolveAdsCustomerId(bundle.tenant),
  };
  const hourly =
    range.startDate <= today && range.endDate >= today ? (hourlyBy.get(bundle.tenant.id) ?? {}) : {};
  const daily = withTodaySpend(bundle.dailySpend, today, hourly);
  const periods = {
    meta: { cur: bundle.metaCurrent, prev: bundle.metaPrevious },
    google: { cur: bundle.current, prev: bundle.previous },
  };
  const channels = (["meta", "google"] as const).map((provider): ChannelRow => {
    const state = disabledIntegrations.includes(provider === "meta" ? "meta" : "google_ads")
      ? "off"
      : accountIds[provider]
        ? "connected"
        : "none";
    const hasRows = periods[provider].cur.campaigns.length > 0;
    const known =
      hasRows ||
      (state === "connected" &&
        isSpendKnown(syncJobs, provider, { hasRows, hasHourly: hourly[provider] != null }));
    return { provider, state, spend: known ? daily.reduce((sum, d) => sum + d[provider], 0) : null };
  });
  const totalsFor = (when: "cur" | "prev") => {
    const of = ({ provider, spend }: ChannelRow) => {
      const { account, campaigns: list } = periods[provider][when];
      if (spend == null) return null;
      return when === "cur" ? { ...account, spend } : list.length > 0 ? account : null;
    };
    return totalsOf(of(channels[0]!), of(channels[1]!));
  };
  const totals = totalsFor("cur");
  const previous = totalsFor("prev");
  const syncedThrough = channels
    .filter((c) => c.spend != null)
    .map((c) => spendSyncedThrough(syncJobs, c.provider))
    .filter((d) => d != null)
    .sort()[0];
  const zones = {
    meta: bundle.tenant.timezone,
    google: bundle.tenant.mapping.adsTimezone ?? bundle.tenant.timezone,
  };
  const dataNotes = [
    previous
      ? `Karşılaştırma: ${formatYmdTr(bundle.previous.from)} – ${formatYmdTr(bundle.previous.to)} (aynı uzunlukta önceki dönem)${
          range.endDate === today ? ". Bugün henüz tamamlanmadı" : ""
        }`
      : null,
    ...channels.flatMap((c) => [
      c.state === "connected" && c.spend == null && totals
        ? `${PROVIDER_LABEL[c.provider]} verisi alınamadı, toplamlara dahil değil`
        : null,
      c.state === "connected" && zones[c.provider] !== "Europe/Istanbul"
        ? `${PROVIDER_LABEL[c.provider]} günleri ${zones[c.provider]} saatine göre raporlanır`
        : null,
    ]),
    ownerRow?.metaCurrency && ownerRow.metaCurrency !== currency
      ? `Meta hesabı ${ownerRow.metaCurrency}, marka ${currency} kullanıyor; tutarlar kur çevrimi yapılmadan toplanır`
      : null,
  ].filter((n) => n != null);
  const lastSync = syncJobs.reduce<string | null>(
    (last, j) => (j.lastSuccessAt && (!last || j.lastSuccessAt > last) ? j.lastSuccessAt : last),
    null,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/brands" className="inline-flex items-center gap-1.5 text-sm font-semibold text-panel-accent hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          Markalar
        </Link>
        <div className="flex items-center gap-3">
          <p className="flex items-center gap-2 text-[13px] tabular-nums text-panel-fg-secondary">
            <RefreshCw className="size-4" aria-hidden />
            Son güncelleme: {lastSync ? formatDateTime(lastSync) : "henüz yok"}
          </p>
          <BrandHeaderMenu slug={tenantSlug} panelUrl={panelUrl} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-96 items-start gap-4 sm:gap-5">
          <BrandImage
            slug={tenantSlug}
            name={bundle.tenant.name}
            coverUrl={bundle.tenant.coverUrl ?? null}
            className="size-20 sm:size-28"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-[28px] font-bold leading-tight tracking-tight text-panel-fg">{bundle.tenant.name}</h1>
              <StatusPill tone={bundle.tenant.visible ? "ok" : "muted"}>
                {bundle.tenant.visible ? "Aktif" : "Devre dışı"}
              </StatusPill>
            </div>
            <p className="mt-1 text-sm text-panel-fg-secondary">
              {TYPE_LABEL[bundle.tenant.type]} · {tenantSlug}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="flex min-w-0 items-center gap-1.5">
                <Link2 className="size-4 shrink-0 text-panel-fg-secondary" aria-hidden />
                <a href={panelUrl} target="_blank" rel="noreferrer" className="break-all font-medium text-panel-fg hover:underline">
                  {panelHost}
                </a>
                <BrandPanelLinkActions panelHost={panelHost} panelUrl={panelUrl} />
              </span>
              {existsInDb ? (
                <BrandOwnerSelect
                  tenantSlug={tenantSlug}
                  ownerId={ownerRow?.ownerId ?? null}
                  staff={staffOptions}
                  disabled={!can(session.user.role, "brands.edit")}
                />
              ) : null}
              {utm ? (
                <StatusPill
                  tone={utm.status === "ok" ? "ok" : utm.status === "missing" ? "warn" : "muted"}
                  title={utm.detail ?? undefined}
                >
                  UTM: {utm.status === "ok" ? "Aktif" : utm.status === "missing" ? "Eksik" : "Kontrol edilemedi"}
                </StatusPill>
              ) : null}
            </div>
            {existsInDb && clientOk && can(session.user.role, "brands.viewPanelPassword") ? (
              <BrandPanelPassword tenantSlug={tenantSlug} />
            ) : null}
          </div>
        </div>

        <BrandDetailHeaderActions
          tenantSlug={tenantSlug}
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

      <BrandDetailTabs
        defaultTab="genel"
        tabs={[
          { id: "genel", label: "Genel" },
          { id: "kampanyalar", label: `Kampanyalar (${campaigns.length})` },
          { id: "hesaplar", label: "Reklam Hesapları" },
          ...(canAccessAdsPublish(self)
            ? [{ id: "performans" as const, label: "Performans" }]
            : []),
          { id: "butce", label: "Bütçe" },
          {
            id: "uyarilar",
            label: "Uyarılar",
            badge: openAlerts.length || null,
          },
          { id: "icerik", label: "İçerik" },
          ...(geoState ? [{ id: "geo" as const, label: "GEO" }] : []),
          { id: "baglanti", label: "UTM & Entegrasyon" },
          { id: "ayarlar", label: "Ayarlar" },
        ]}
        panels={{
          genel: (
            <BrandOverview
              slug={tenantSlug}
              currency={currency}
              periodLabel={range.label}
              totals={totals}
              previous={previous}
              trend={dailyTrend(daily, range.startDate, range.endDate, syncedThrough ?? null)}
              channels={channels}
              campaigns={campaigns}
              campaignCount={countCampaigns(platform)}
              conversions={conversionParts(bundle)}
              notes={dataNotes}
              setup={setup}
              attention={
                tenantStatus ? (
                  <BrandStatusExplainer status={tenantStatus} openAlerts={openAlerts} />
                ) : null
              }
            />
          ),
          kampanyalar: (
            <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
              <h3 className="text-base font-bold tracking-tight text-panel-fg">Reklam kampanyaları</h3>
              <p className="mb-4 mt-1 text-xs text-panel-fg-secondary">
                {range.label} · Meta ve Google kampanyaları: dönemde harcaması olanlar ve platformda aktif olanlar. Ajans kampanyaları Kampanyalar ekranındadır.
              </p>
              <BrandCampaignTable
                rows={campaigns}
                slug={tenantSlug}
                currency={currency}
                emptyText="Bu dönemde harcaması olan reklam kampanyası yok."
              />
            </section>
          ),
          hesaplar: (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                {channels.map((c) => {
                  const health = bundle.accounts?.[c.provider];
                  return (
                    <section
                      key={c.provider}
                      className="space-y-3 rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5"
                    >
                      <div className="flex items-center gap-3">
                        <ProviderMark provider={c.provider} className="size-8" />
                        <h3 className="flex-1 text-base font-bold text-panel-fg">{PROVIDER_LABEL[c.provider]}</h3>
                        <StatusPill tone={c.state === "connected" ? "ok" : c.state === "none" ? "warn" : "muted"}>
                          {c.state === "connected" ? "Bağlı" : c.state === "none" ? "Bağlı değil" : "Kullanılmıyor"}
                        </StatusPill>
                      </div>
                      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                        <dt className="text-panel-fg-secondary">Hesap</dt>
                        <dd className="break-all text-right font-mono text-xs leading-5 text-panel-fg">{accountIds[c.provider] ?? "—"}</dd>
                        <dt className="text-panel-fg-secondary">Hesap durumu</dt>
                        <dd className="text-right text-panel-fg" title={health?.detail ?? undefined}>{health?.label ?? "—"}</dd>
                        <dt className="text-panel-fg-secondary">Dönem harcaması</dt>
                        <dd className="text-right font-semibold tabular-nums text-panel-fg">{c.spend == null ? "Veri yok" : formatTry(c.spend, currency)}</dd>
                        <dt className="text-panel-fg-secondary">Son çekim</dt>
                        <dd className="text-right tabular-nums text-panel-fg">{latestProviderSync(syncJobs, c.provider)}</dd>
                      </dl>
                      <Link href={controlHref(c.provider, tenantSlug)} className="inline-block text-sm font-semibold text-panel-accent hover:underline">
                        Kontrol ekranını aç
                      </Link>
                    </section>
                  );
                })}
              </div>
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
            </div>
          ),
          performans: canAccessAdsPublish(self) ? <AgencyBrandPerformance slug={tenantSlug} /> : null,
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
              <div id="rapor" className="scroll-mt-20">
                <BrandReportPanel
                  tenantSlug={bundle.tenant.slug}
                  defaultFrom={range.startDate}
                  defaultTo={range.endDate}
                  frequency={reportSettings?.reportFrequency ?? "none"}
                  emails={reportSettings?.reportEmails ?? []}
                  recent={recentReports}
                  canEdit={can(session.user.role, "brands.edit")}
                />
              </div>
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
          geo: geoState ? (
            <BrandGeoPanel
              tenantSlug={tenantSlug}
              brandName={bundle.tenant.name}
              initialState={geoState}
              today={today}
              canEdit={can(session.user.role, "brands.edit")}
            />
          ) : null,
          baglanti: (
            <div className="space-y-5">
              <section className="space-y-4 rounded-panel-md border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
                <h3 className="text-sm font-semibold text-panel-fg">Kurulum kontrolü · %{setup.pct}</h3>
                <SetupSteps steps={setup.steps} details />
                {setupRows.length === 0 ? (
                  <p className="text-xs text-panel-fg-secondary">
                    UTM, GA4 ve Pixel/CAPI kontrolleri ilk veri çekiminden sonra dolar.
                  </p>
                ) : null}
              </section>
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
