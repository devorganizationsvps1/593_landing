import { Braces, FilePen, GitBranch, ShieldCheck, Tag, Zap } from "lucide-react";
import { Suspense } from "react";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { StatusBadge } from "@/components/panel/StatusBadge";
import SiteVerifyButton from "@/components/panel/SiteVerifyButton";
import PanelLoadingBlock from "@/components/panel/PanelLoadingBlock";
import { BrandPage, MetricsCard } from "@/components/panel/brand/BrandUi";
import { PanelTable } from "@/components/panel/ui";
import { requireBundle } from "@/lib/panel/data";
import { fetchGtmSnapshotResolved } from "@/lib/integrations/google/gtm";
import { resolveGtmApiRef, resolveGtmPublicId } from "@/lib/panel/gtm-container-map";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import { useMockPanelData } from "@/lib/integrations/tokens";
import { formatDateTime } from "@/lib/panel/format";
import { prisma } from "@/lib/db";
import type { MockGtmSnapshot, MockTenantBundle } from "@/lib/panel/mock-data";

const VERIFY_LABEL: Record<string, string> = {
  not_tested: "Test edilmedi",
  pass: "Geçti",
  fail: "Başarısız",
  partial: "Kısmi",
  unknown: "Kontrol edilemedi",
  error: "Hata",
};

function isQuotaError(message: string) {
  return /quota|429|rate.?limit|Too Many Requests|Queries per minute/i.test(
    message,
  );
}

const UNKNOWN = "Kontrol edilemedi";
const ICON = "size-5 text-[var(--ads-accent)]";

async function GtmConfigSection({
  slug,
  mockGtm,
  tenant,
  gtmJob,
}: {
  slug: string;
  mockGtm: MockGtmSnapshot;
  tenant: MockTenantBundle["tenant"];
  gtmJob: MockTenantBundle["syncJobs"][number] | undefined;
}) {
  const gtmRef = resolveGtmApiRef(tenant);
  const expectedPublicId = resolveGtmPublicId(tenant);

  let publicId = mockGtm.publicId || expectedPublicId || "";
  let liveVersion = mockGtm.liveVersion;
  let unpublishedChanges = mockGtm.unpublishedChanges;
  let tags = mockGtm.tags;
  let triggers = mockGtm.triggers;
  let variables = mockGtm.variables;
  let liveError: string | null = null;
  let mode: "mock" | "live" | "empty" = useMockPanelData() ? "mock" : "empty";

  if (!useMockPanelData() && gtmRef && !isIntegrationDisabled(tenant, "gtm")) {
    try {
      const { snapshot, path } = await fetchGtmSnapshotResolved(gtmRef);
      publicId = snapshot.publicId || expectedPublicId || gtmRef;
      liveVersion = snapshot.liveVersion?.name
        ? `${snapshot.liveVersion.name}${snapshot.liveVersion.versionId ? ` — ${snapshot.liveVersion.versionId}` : ""}`
        : "—";
      unpublishedChanges = snapshot.workspaceHasChanges;
      tags = snapshot.tags.map((t) => ({
        name: t.name,
        type: t.type,
        paused: Boolean(t.paused),
        expected: true,
        measurementIdOk: true,
      }));
      triggers = 0;
      variables = 0;
      mode = "live";

      const numeric = `${path.accountId}/${path.containerId}`;
      if (tenant.mapping.gtmContainerId !== numeric) {
        const dbTenant = await prisma.tenant.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (dbTenant) {
          await prisma.tenantMapping.upsert({
            where: { tenantId: dbTenant.id },
            update: { gtmContainerId: numeric },
            create: { tenantId: dbTenant.id, gtmContainerId: numeric },
          });
        }
      }
    } catch (err) {
      liveError = err instanceof Error ? err.message : String(err);
      tags = [];
      mode = "empty";
      if (expectedPublicId) publicId = expectedPublicId;
    }
  } else if (!useMockPanelData() && !gtmRef) {
    liveError = "GTM container yok (map / Ayarlar)";
    tags = [];
  }

  const configUnknown =
    Boolean(liveError) ||
    gtmJob?.status === "error" ||
    (!publicId && mode !== "mock");
  const noVersion = configUnknown || !liveVersion || liveVersion === "—";

  const siteStatus = mockGtm.siteVerified;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold tracking-tight text-panel-fg">Konteyner config</h3>
        <StatusBadge
          status={configUnknown ? "unknown" : "ok"}
          reasons={
            liveError
              ? [
                  isQuotaError(liveError)
                    ? "GTM yapılandırması geçici olarak okunamıyor (API limiti)"
                    : "GTM yapılandırması okunamadı",
                ]
              : gtmJob?.status === "error"
                ? ["GTM yapılandırması son çekimde okunamadı"]
                : !publicId
                  ? ["GTM konteyneri bağlı değil"]
                  : []
          }
        />
      </div>

      {liveError ? (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm ${
            isQuotaError(liveError)
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-panel-border bg-panel-surface text-panel-fg-secondary"
          }`}
        >
          <p className="font-medium">
            {isQuotaError(liveError)
              ? "GTM API kotası aşıldı (429)"
              : "GTM config alınamadı"}
          </p>
          <p className="mt-1 text-xs leading-5 opacity-90">{liveError}</p>
          {isQuotaError(liveError) ? (
            <p className="mt-2 text-xs leading-5 opacity-80">
              Sayfa çalışıyor; Google geçici olarak isteği reddetti. 1–2 dakika
              bekleyip yenileyin.
            </p>
          ) : null}
        </div>
      ) : null}

      {!liveError && configUnknown ? (
        <div className="rounded-2xl border border-panel-border bg-panel-surface px-4 py-3 text-sm text-panel-fg-secondary">
          GTM config gösterilemiyor
          {gtmJob?.error ? (
            <span className="mt-1 block text-xs text-zinc-500">
              {gtmJob.error}
            </span>
          ) : !publicId ? (
            <span className="mt-1 block text-xs text-zinc-500">
              Public ID / container eşleşmesi yok.
            </span>
          ) : null}
        </div>
      ) : null}

      <MetricsCard
        main={[
          { label: "Public ID", value: configUnknown ? UNKNOWN : publicId || UNKNOWN, unknown: configUnknown || !publicId, icon: <Tag className={ICON} /> },
          {
            label: "Canlı sürüm",
            value: noVersion ? UNKNOWN : liveVersion,
            unknown: noVersion,
            icon: <GitBranch className={ICON} />,
          },
          {
            label: "Site doğrulama",
            metricKey: "gtmSiteVerify",
            value: configUnknown ? UNKNOWN : (VERIFY_LABEL[siteStatus] ?? siteStatus),
            unknown: configUnknown,
            icon: <ShieldCheck className={ICON} />,
          },
        ]}
        rest={
          configUnknown
            ? []
            : [
                { label: "Yayımlanmamış değişiklik", value: unpublishedChanges ? "Var" : "Yok", icon: <FilePen className={ICON} /> },
                ...(mode === "mock"
                  ? [
                      { label: "Trigger", value: String(triggers), icon: <Zap className={ICON} /> },
                      { label: "Variable", value: String(variables), icon: <Braces className={ICON} /> },
                    ]
                  : []),
              ]
        }
      />

      {!configUnknown ? (
        <>
          {tags.length > 0 ? (
            <PanelTable
              headers={[
                "Tag",
                "Tip",
                "Duraklatılmış",
                "Beklenen",
                "Measurement ID",
              ]}
            >
              {tags.map((t) => (
                <tr key={t.name} className="text-zinc-700">
                  <td className="px-3 py-2.5 font-medium text-zinc-900">
                    {t.name}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-zinc-400">
                    {t.type}
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {t.paused ? (
                      <span className="text-zinc-500">Evet</span>
                    ) : (
                      <span className="text-emerald-600">Hayır</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {t.expected ? (
                      <span className="text-emerald-600">Evet</span>
                    ) : (
                      <span className="text-amber-700">Hayır</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {t.measurementIdOk ? (
                      <span className="text-emerald-600">OK</span>
                    ) : (
                      <span className="text-rose-600">Eksik / eski</span>
                    )}
                  </td>
                </tr>
              ))}
            </PanelTable>
          ) : null}
        </>
      ) : null}
    </>
  );
}

const CLIENT_STATE: Record<string, { title: string; text: string; tone: "ok" | "warn" | "unknown" }> = {
  pass: { title: "Ölçüm çalışıyor", text: "Sitenizdeki ölçüm etiketleri son testten geçti.", tone: "ok" },
  partial: { title: "Ölçüm kısmen çalışıyor", text: "Son testte bazı adımlar geçti, bazıları geçmedi.", tone: "warn" },
  fail: { title: "Ölçümde sorun var", text: "Son testte ölçüm etiketleri beklendiği gibi çalışmadı.", tone: "warn" },
};

/** Marka görünümü: teknik ayrıntı ve ham hata yok, testin sonucu olduğu gibi. */
function ClientGtmSummary({ gtm, connected }: { gtm: MockGtmSnapshot; connected: boolean }) {
  const state = CLIENT_STATE[gtm.siteVerified] ?? {
    title: "Ölçüm henüz doğrulanmadı",
    text: "Sitenizdeki ölçüm etiketlerinin test sonucu henüz yok.",
    tone: "unknown" as const,
  };
  const scenarios = gtm.siteVerifyScenarios ?? [];
  return (
    <section className="space-y-4 rounded-2xl border border-panel-border bg-panel-surface p-5 shadow-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-panel-fg">{state.title}</h3>
          <p className="mt-1 text-sm text-panel-fg-secondary">{state.text}</p>
        </div>
        <StatusBadge
          status={state.tone}
          label={state.tone === "ok" ? "Çalışıyor" : state.tone === "warn" ? "Kontrol gerekli" : "Test edilmedi"}
        />
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-xl bg-[var(--ads-soft)] px-4 py-3">
          <dt className="text-[13px] text-zinc-600">Google Tag Manager</dt>
          <dd className="mt-0.5 font-bold text-panel-fg">{connected ? "Panele bağlı" : "Henüz bağlı değil"}</dd>
        </div>
        <div className="rounded-xl bg-[var(--ads-soft)] px-4 py-3">
          <dt className="text-[13px] text-zinc-600">Son test</dt>
          <dd className="mt-0.5 font-bold text-panel-fg">
            {gtm.siteVerifyCheckedAt ? formatDateTime(gtm.siteVerifyCheckedAt) : "—"}
          </dd>
        </div>
      </dl>
      {scenarios.length > 0 ? (
        <ul className="divide-y divide-zinc-100 text-sm">
          {scenarios.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-panel-fg">{s.label}</span>
              <span className={`shrink-0 font-semibold ${s.ok ? "text-emerald-700" : "text-orange-800"}`}>
                {s.ok ? "Çalışıyor" : "Kontrol gerekli"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default async function GtmPage() {
  const h = await headers();
  const slug = h.get("x-tenant-slug")!;
  const bundle = await requireBundle(slug);
  const session = await auth();
  const canVerify =
    session?.user.role === "admin" || session?.user.role === "team";

  const { gtm: mockGtm, tenant, syncJobs } = bundle;
  const gtmJob = syncJobs.find(
    (j) => j.service === "gtm" && (j.objective === "config" || !j.objective),
  );

  if (!canVerify) {
    return (
      <BrandPage theme="gtm" period={false}>
        <ClientGtmSummary gtm={mockGtm} connected={Boolean(resolveGtmApiRef(tenant) || resolveGtmPublicId(tenant))} />
      </BrandPage>
    );
  }

  const siteStatus = mockGtm.siteVerified;
  const siteBadge =
    siteStatus === "pass"
      ? "ok"
      : siteStatus === "fail" || siteStatus === "error"
        ? "critical"
        : siteStatus === "partial"
          ? "warn"
          : "unknown";

  return (
    <BrandPage theme="gtm" period={false} right={canVerify ? <SiteVerifyButton /> : undefined}>
      <section className="space-y-3 rounded-2xl border border-panel-border bg-panel-surface p-5 shadow-panel">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold tracking-tight text-panel-fg">
              Site tag testi · {VERIFY_LABEL[siteStatus] ?? siteStatus}
            </h3>
            <p className="mt-1 text-sm leading-6 text-panel-fg-secondary">
              GTM’de etiket görünmesi, sitede doğru çalıştığı anlamına gelmez.
              Consent (kabul / red / varsayılan) senaryoları Playwright ile
              kontrol edilir.
            </p>
          </div>
          <StatusBadge
            status={siteBadge}
            label={VERIFY_LABEL[siteStatus] ?? siteStatus}
          />
        </div>
        {mockGtm.siteVerifySummary ? (
          <p className="text-sm text-panel-fg-secondary">{mockGtm.siteVerifySummary}</p>
        ) : (
          <p className="text-sm text-panel-fg-secondary">
            Henüz test edilmedi
            {tenant.website ? ` · hedef: ${tenant.website}` : " · website yok"}.
          </p>
        )}
        {mockGtm.siteVerifyCheckedAt ? (
          <p className="text-[11px] text-panel-fg-secondary">
            Son test: {formatDateTime(mockGtm.siteVerifyCheckedAt)}
          </p>
        ) : null}

        {mockGtm.siteVerifyScenarios &&
        mockGtm.siteVerifyScenarios.length > 0 ? (
          <PanelTable headers={["Senaryo", "Sonuç", "Notlar"]}>
            {mockGtm.siteVerifyScenarios.map((s) => (
              <tr key={s.id} className="text-zinc-700">
                <td className="px-3 py-2.5 font-medium text-zinc-900">
                  {s.label}
                </td>
                <td className="px-3 py-2.5 text-xs">
                  {s.ok ? (
                    <span className="text-emerald-600">OK</span>
                  ) : (
                    <span className="text-rose-600">Fail</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-xs text-zinc-400">
                  {s.notes?.join(" · ") || "—"}
                </td>
              </tr>
            ))}
          </PanelTable>
        ) : null}
      </section>

      <Suspense
        fallback={
          <PanelLoadingBlock
            title="GTM config çekiliyor"
            detail="Google Tag Manager API çağrılıyor. Bu 10–60 sn sürebilir; 429 (kota) alırsanız 1–2 dk bekleyip yenileyin."
          />
        }
      >
        <div className="space-y-6">
          <GtmConfigSection
            slug={slug}
            mockGtm={mockGtm}
            tenant={tenant}
            gtmJob={gtmJob}
          />
        </div>
      </Suspense>
    </BrandPage>
  );
}
