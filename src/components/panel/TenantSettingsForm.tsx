"use client";

import FilterListbox from "@/components/panel/ds/FilterListbox";
import { confirmDialog } from "@/components/panel/ds/confirm";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { TenantType } from "@prisma/client";
import BrandCoverUpload from "@/components/panel/BrandCoverUpload";
import BrandVisibilityToggle from "@/components/panel/BrandVisibilityToggle";
import { TenantSyncActions } from "@/components/panel/SyncButton";
import { resolveBrandLogo } from "@/lib/panel/brand-logos";
import {
  brandMapHintsFor,
  draftMetaAccountId,
} from "@/lib/panel/brand-map-hints";
import {
  assertClientEmailForPanel,
  clientEmailForPanel,
  emailLocalPart,
  normalizePanelSlug,
} from "@/lib/panel/client-email";
import { isPlaceholderMetaAccountId } from "@/lib/panel/mapping-placeholders";

export type TenantSettingsInitial = {
  name: string;
  slug: string;
  metaAccountId: string;
  type: TenantType;
  website: string;
  timezone: string;
  currency: string;
  visible: boolean;
  coverUrl: string | null;
  mapping: {
    adsCustomerId: string;
    ga4PropertyId: string;
    gtmContainerId: string;
    gscSiteUrl: string;
    merchantId: string;
  };
  thresholds: {
    budgetPaceWarnPct: string;
    convDropoutDays: string;
    minSpendForAlert: string;
    /** CPL / CPA hedefi (boş = hedef yok). */
    cplTarget: string;
  };
  clientUsers: Array<{
    id: string;
    email: string;
    name: string | null;
    hasPassword: boolean;
    passwordPlain: string | null;
  }>;
};

export default function TenantSettingsForm({
  initial,
  tenantSlug,
  rootDomain,
  allowDelete = false,
  canManageClientUser = true,
  canEditIdentity = true,
  detailBasePath = "/settings",
}: {
  initial: TenantSettingsInitial;
  /** Required on staff host (admin.*) where there is no x-tenant-slug. */
  tenantSlug: string;
  rootDomain: string;
  /** DB’de gerçek tenant varsa silmeye izin ver. */
  allowDelete?: boolean;
  /** Müşteri hesabı oluşturma/güncelleme (yalnızca admin). */
  canManageClientUser?: boolean;
  /** Marka adı, slug ve tür (yalnızca admin). */
  canEditIdentity?: boolean;
  /**
   * Slug değişince / silinince nereye gideceği.
   * `/brands` → `/brands/{slug}` ; `/settings` → `/settings?tenant=`
   */
  detailBasePath?: "/brands" | "/settings";
}) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(false);
  const [clientPending, setClientPending] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);
  const [clientForm, setClientForm] = useState({
    userId: initial.clientUsers[0]?.id ?? "",
    panelSlug: tenantSlug,
    email: initial.clientUsers[0]?.email ?? clientEmailForPanel(tenantSlug, rootDomain),
    name: initial.clientUsers[0]?.name ?? "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showStoredPassword, setShowStoredPassword] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const [passwordCopied, setPasswordCopied] = useState(false);
  const hasExistingClient = initial.clientUsers.length > 0;
  const storedPassword = initial.clientUsers[0]?.passwordPlain ?? null;
  const clientPanelHint = `${clientForm.panelSlug.trim() || tenantSlug}.${rootDomain}`;
  const clientEmailMismatch = Boolean(
    clientForm.email.trim() &&
      assertClientEmailForPanel(
        clientForm.email,
        clientForm.panelSlug || tenantSlug,
        rootDomain,
      ),
  );

  const hints = useMemo(
    () =>
      brandMapHintsFor({
        slug: form.slug.trim() || tenantSlug,
        name: form.name,
      }),
    [form.slug, form.name, tenantSlug],
  );

  const metaLooksPlaceholder = isPlaceholderMetaAccountId(form.metaAccountId);

  function setField<K extends keyof TenantSettingsInitial>(
    key: K,
    value: TenantSettingsInitial[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setMessage(null);
    try {
      const meta = draftMetaAccountId(form.metaAccountId) || null;
      const res = await fetch("/api/panel/tenant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug,
          name: form.name.trim(),
          slug: form.slug.trim().toLowerCase(),
          metaAccountId: meta,
          type: form.type,
          website: form.website || null,
          timezone: form.timezone,
          currency: form.currency,
          visible: form.visible,
          mapping: {
            adsCustomerId: form.mapping.adsCustomerId || null,
            ga4PropertyId: form.mapping.ga4PropertyId || null,
            gtmContainerId: form.mapping.gtmContainerId || null,
            gscSiteUrl: form.mapping.gscSiteUrl || null,
            merchantId: form.mapping.merchantId || null,
          },
          thresholds: {
            budgetPaceWarnPct: Number(form.thresholds.budgetPaceWarnPct) || 85,
            convDropoutDays: Number(form.thresholds.convDropoutDays) || 3,
            minSpendForAlert: Number(form.thresholds.minSpendForAlert) || 100,
            cplTarget: form.thresholds.cplTarget.trim()
              ? Number(form.thresholds.cplTarget)
              : null,
          },
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        slugChanged?: boolean;
        slug?: string;
      };
      if (!res.ok) {
        setMessage(json.error || "Kayıt başarısız");
      } else {
        setMessage(
          json.slugChanged
            ? `Kaydedildi — slug değişti. Panel: ${json.slug}.${rootDomain}`
            : "Kaydedildi",
        );
        if (json.slugChanged && json.slug) {
          const next =
            detailBasePath === "/brands"
              ? `/brands/${encodeURIComponent(json.slug)}#ayarlar`
              : `/settings?tenant=${encodeURIComponent(json.slug)}`;
          router.replace(next);
        }
        router.refresh();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Network error");
    } finally {
      setPending(false);
    }
  }

  async function onSaveClient(e: React.FormEvent) {
    e.preventDefault();
    setClientPending(true);
    setMessage(null);
    const panelSlug = normalizePanelSlug(clientForm.panelSlug);
    const email = clientForm.email.trim().toLowerCase();
    const matchErr = assertClientEmailForPanel(email, panelSlug, rootDomain);
    if (matchErr) {
      setMessage(matchErr);
      setClientPending(false);
      return;
    }
    try {
      const res = await fetch(
        `/api/panel/tenants/${encodeURIComponent(tenantSlug)}/client-user`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: clientForm.userId || undefined,
            panelSlug,
            email,
            password: clientForm.password,
            name: clientForm.name.trim() || null,
          }),
        },
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        passwordUpdated?: boolean;
        slugChanged?: boolean;
        slug?: string;
      };
      if (!res.ok) {
        setMessage(json.error || "Müşteri kaydı başarısız");
      } else {
        setMessage(
          json.slugChanged && json.slug
            ? `Kaydedildi — panel: ${json.slug}.${rootDomain} (Dokploy’da da ekleyin)`
            : json.passwordUpdated
              ? "Müşteri hesabı kaydedildi (şifre güncellendi)"
              : "Müşteri hesabı kaydedildi",
        );
        setClientForm((f) => ({
          ...f,
          password: "",
          panelSlug: json.slug ?? panelSlug,
          email,
        }));
        setForm((f) => ({ ...f, slug: json.slug ?? panelSlug }));
        setShowPassword(false);
        if (json.slugChanged && json.slug) {
          const next =
            detailBasePath === "/brands"
              ? `/brands/${encodeURIComponent(json.slug)}#ayarlar`
              : `/settings?tenant=${encodeURIComponent(json.slug)}`;
          router.replace(next);
        }
        router.refresh();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Network error");
    } finally {
      setClientPending(false);
    }
  }

  function onPanelSlugChange(raw: string) {
    const panelSlug = raw.toLowerCase().replace(/[^a-z0-9-]/g, "");
    setClientForm((f) => {
      const prevLocal = emailLocalPart(f.email);
      const syncedFromPanel =
        !f.email.trim() ||
        prevLocal === f.panelSlug ||
        prevLocal === normalizePanelSlug(f.panelSlug);
      return {
        ...f,
        panelSlug,
        email: syncedFromPanel
          ? clientEmailForPanel(panelSlug || f.panelSlug, rootDomain)
          : f.email,
      };
    });
  }

  function onClientEmailChange(raw: string) {
    const email = raw.toLowerCase();
    const local = emailLocalPart(email);
    setClientForm((f) => ({
      ...f,
      email,
      // Local-part yazılınca panel adresi de hizalanır (eşleşme kuralı).
      panelSlug:
        local && /^[a-z0-9-]*$/.test(local)
          ? local
          : f.panelSlug,
    }));
  }

  async function copyEmail() {
    const email = clientForm.email.trim();
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const el = document.createElement("textarea");
      el.value = email;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setEmailCopied(true);
    window.setTimeout(() => setEmailCopied(false), 1500);
  }

  async function copyStoredPassword() {
    if (!storedPassword) return;
    try {
      await navigator.clipboard.writeText(storedPassword);
    } catch {
      const el = document.createElement("textarea");
      el.value = storedPassword;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setPasswordCopied(true);
    window.setTimeout(() => setPasswordCopied(false), 1500);
  }

  async function onDeleteBrand() {
    if (confirmSlug.trim().toLowerCase() !== tenantSlug) {
      setDeleteMessage("Silmek için slug’ı aynen yazın");
      return;
    }
    const ok = await confirmDialog(
      `"${form.name}" markasını ve tüm panel verisini kalıcı silmek istiyor musunuz? Bu geri alınamaz.`,
    );
    if (!ok) return;

    setDeletePending(true);
    setDeleteMessage(null);
    try {
      const res = await fetch("/api/panel/tenant", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug,
          confirmSlug: confirmSlug.trim().toLowerCase(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setDeleteMessage(json.error || "Silme başarısız");
        return;
      }
      router.push(detailBasePath === "/brands" ? "/brands" : "/settings");
      router.refresh();
    } catch (err) {
      setDeleteMessage(err instanceof Error ? err.message : "Network error");
    } finally {
      setDeletePending(false);
    }
  }

  const panelHint = `${form.slug.trim() || tenantSlug}.${rootDomain}`;

  return (
    <div className="space-y-8">
      <BrandCoverUpload
        tenantSlug={tenantSlug}
        brandName={form.name}
        coverUrl={form.coverUrl}
        fallbackSrc={resolveBrandLogo(form.slug || tenantSlug, form.name)}
        onChanged={(next) => setField("coverUrl", next)}
      />
      <form onSubmit={onSubmit} className="space-y-8">
        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-zinc-800">Kimlik</h3>
          <p className="text-xs text-zinc-500">
            Panel adresi:{" "}
            <code className="text-zinc-600">{panelHint}</code>
            {" — "}
            {canEditIdentity
              ? "slug değişince DNS / Dokploy’u da güncelleyin."
              : "ad, panel adresi ve tipi yalnızca admin değiştirebilir."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Marka adı">
              <input
                className={inputClass}
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                disabled={!canEditIdentity}
                required
              />
            </Field>
            <Field label="Slug (subdomain)">
              <input
                className={inputClass}
                value={form.slug}
                onChange={(e) =>
                  setField(
                    "slug",
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9-]/g, ""),
                  )
                }
                disabled={!canEditIdentity}
                required
              />
            </Field>
            <Field label="Tip (rapor modeli)">
              <FilterListbox
                variant="field"
                label="Tip (rapor modeli)"
                emptyLabel={null}
                className={inputClass}
                value={form.type}
                onChange={(v) => setField("type", v as TenantType)}
                disabled={!canEditIdentity}
                options={[
                  { value: "ecommerce", label: "E-ticaret (satış / getiri)" },
                  { value: "lead", label: "Lead / form (iletişim)" },
                ]}
              />
            </Field>
            <Field label="Website">
              <input
                className={inputClass}
                value={form.website}
                onChange={(e) => setField("website", e.target.value)}
                placeholder="https://ornek.com"
              />
            </Field>
            <Field label="Para birimi">
              <input
                className={inputClass}
                value={form.currency}
                onChange={(e) => setField("currency", e.target.value)}
              />
            </Field>
            <Field label="Timezone">
              <input
                className={inputClass}
                value={form.timezone}
                onChange={(e) => setField("timezone", e.target.value)}
              />
            </Field>
          </div>
          <BrandVisibilityToggle
            tenantSlug={tenantSlug}
            visible={form.visible}
            variant="settings"
            onChanged={(next) => setField("visible", next)}
          />
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-zinc-800">
            Meta (Facebook / Instagram)
          </h3>
          <p className="text-xs text-zinc-500">
            Ajans BM + system user ile çekilir. Buradaki{" "}
            <code className="text-zinc-600">act_…</code> önceliklidir; boş /
            sahteyse kod map yedek olur.
          </p>
          <Field label="Meta reklam hesabı (act_…)">
            <input
              className={inputClass}
              value={form.metaAccountId}
              onChange={(e) => setField("metaAccountId", e.target.value)}
              onBlur={() =>
                setField(
                  "metaAccountId",
                  draftMetaAccountId(form.metaAccountId) || form.metaAccountId,
                )
              }
              placeholder={hints.metaAccountId || "act_123…"}
            />
          </Field>
          {hints.metaAccountId ? (
            <HintRow
              text={`Kod map: ${hints.metaAccountId}`}
              onUse={() => setField("metaAccountId", hints.metaAccountId!)}
            />
          ) : (
            <p className="text-[11px] text-amber-700">
              Bu slug için Meta map yok — act_ doğru değilse sync boş kalır.
            </p>
          )}
          {metaLooksPlaceholder ? (
            <p className="text-[11px] text-amber-700">
              Kayıtlı Meta ID placeholder görünüyor — gerçek act_ yazın veya
              map’ten doldurun.
            </p>
          ) : null}
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-zinc-800">
            Google eşleştirmeleri
          </h3>
          <p className="text-xs text-zinc-500">
            MCC altındaki hesaplar. DB öncelikli; boşsa ilgili kod map yedek.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Field label="Google Ads müşteri ID">
                <input
                  className={inputClass}
                  value={form.mapping.adsCustomerId}
                  onChange={(e) =>
                    setField("mapping", {
                      ...form.mapping,
                      adsCustomerId: e.target.value,
                    })
                  }
                  placeholder={hints.adsCustomerId || "1234567890"}
                />
              </Field>
              {hints.adsCustomerId ? (
                <HintRow
                  text={`Map: ${hints.adsCustomerId}`}
                  onUse={() =>
                    setField("mapping", {
                      ...form.mapping,
                      adsCustomerId: hints.adsCustomerId!,
                    })
                  }
                />
              ) : null}
            </div>
            <div className="space-y-1">
              <Field label="GA4 property">
                <input
                  className={inputClass}
                  value={form.mapping.ga4PropertyId}
                  onChange={(e) =>
                    setField("mapping", {
                      ...form.mapping,
                      ga4PropertyId: e.target.value,
                    })
                  }
                  placeholder={hints.ga4PropertyId || "properties/123456"}
                />
              </Field>
              {hints.ga4PropertyId ? (
                <HintRow
                  text={`Map: ${hints.ga4PropertyId}`}
                  onUse={() =>
                    setField("mapping", {
                      ...form.mapping,
                      ga4PropertyId: hints.ga4PropertyId!,
                    })
                  }
                />
              ) : null}
            </div>
            <div className="space-y-1">
              <Field label="GTM container">
                <input
                  className={inputClass}
                  value={form.mapping.gtmContainerId}
                  onChange={(e) =>
                    setField("mapping", {
                      ...form.mapping,
                      gtmContainerId: e.target.value,
                    })
                  }
                  placeholder={hints.gtmContainerId || "GTM-XXXX"}
                />
              </Field>
              {hints.gtmContainerId ? (
                <HintRow
                  text={`Map: ${hints.gtmContainerId}`}
                  onUse={() =>
                    setField("mapping", {
                      ...form.mapping,
                      gtmContainerId: hints.gtmContainerId!,
                    })
                  }
                />
              ) : null}
            </div>
            <Field label="Search Console site URL">
              <input
                className={inputClass}
                value={form.mapping.gscSiteUrl}
                onChange={(e) =>
                  setField("mapping", {
                    ...form.mapping,
                    gscSiteUrl: e.target.value,
                  })
                }
                placeholder="https://ornek.com/"
              />
            </Field>
            <Field label="Merchant Center ID (e-ticaret)">
              <input
                className={inputClass}
                value={form.mapping.merchantId}
                onChange={(e) =>
                  setField("mapping", {
                    ...form.mapping,
                    merchantId: e.target.value,
                  })
                }
              />
            </Field>
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-zinc-800">Uyarı eşikleri</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dönüşüm kesintisi (gün)">
              <input
                className={inputClass}
                type="number"
                min={1}
                max={31}
                value={form.thresholds.convDropoutDays}
                onChange={(e) =>
                  setField("thresholds", {
                    ...form.thresholds,
                    convDropoutDays: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Min harcama (uyarı için)">
              <input
                className={inputClass}
                type="number"
                min={0}
                value={form.thresholds.minSpendForAlert}
                onChange={(e) =>
                  setField("thresholds", {
                    ...form.thresholds,
                    minSpendForAlert: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Lead / satış maliyeti hedefi (aşılınca uyarı)">
              <input
                className={inputClass}
                type="number"
                min={0}
                placeholder="Boş = hedef yok"
                value={form.thresholds.cplTarget}
                onChange={(e) =>
                  setField("thresholds", {
                    ...form.thresholds,
                    cplTarget: e.target.value,
                  })
                }
              />
            </Field>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-[#e91825] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#c91420] disabled:opacity-50"
          >
            {pending ? "Kaydediliyor…" : "Kaydet"}
          </button>
          {message ? (
            <p className="text-xs text-zinc-500">{message}</p>
          ) : null}
        </div>
      </form>

      <section className="space-y-3 border-t border-zinc-100 pt-8">
        <h3 className="text-sm font-semibold text-zinc-800">Veri çek</h3>
        {form.visible ? (
          <>
            <p className="text-xs text-zinc-500">
              Bu marka için Meta ve Google’ı ayrı ayrı yenileyin. Meta: kampanya +
              kreatif (720 gün). Google: Ads / GA4 / GTM / GSC.
            </p>
            <TenantSyncActions tenantSlug={tenantSlug} />
          </>
        ) : (
          <p className="text-xs text-zinc-500">
            Marka devre dışı — Meta / Google verisi çekilmez. Aktif etmek için
            yukarıdaki durumdan değiştirin.
          </p>
        )}
      </section>

      {canManageClientUser ? (
        <form
          onSubmit={onSaveClient}
          className="space-y-4 border-t border-zinc-100 pt-8"
        >
          <h3 className="text-sm font-semibold text-zinc-800">Müşteri hesabı</h3>
          <p className="text-xs text-zinc-500">
            Marka paneli girişi:{" "}
            <code className="text-zinc-400">{clientPanelHint}</code>
            . E-postanın @ öncesi kısmı panel adresi ile aynı olmalı (
            <code className="text-zinc-400">
              {clientEmailForPanel(
                clientForm.panelSlug.trim() || tenantSlug,
                rootDomain,
              )}
            </code>
            ). Harici domain kabul edilmez. Panel adresini Dokploy’da da
            tanımlayın.
          </p>

          {hasExistingClient ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Kayıtlı giriş
              </p>
              <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-zinc-500">Panel adresi</dt>
                  <dd className="mt-0.5 font-mono text-sm font-medium text-zinc-900">
                    {tenantSlug}.{rootDomain}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-zinc-500">Kullanıcı (e-posta)</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-medium text-zinc-900">
                      {initial.clientUsers[0]?.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyEmail()}
                      className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-zinc-100"
                    >
                      {emailCopied ? "Kopyalandı" : "Kopyala"}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-zinc-500">Şifre</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                    {storedPassword ? (
                      <>
                        <span className="font-mono text-sm font-medium text-zinc-900">
                          {showStoredPassword ? storedPassword : "••••••••"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowStoredPassword((v) => !v)}
                          className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-zinc-100"
                        >
                          {showStoredPassword ? "Gizle" : "Göster"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyStoredPassword()}
                          className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-zinc-100"
                        >
                          {passwordCopied ? "Kopyalandı" : "Kopyala"}
                        </button>
                      </>
                    ) : (
                      <span className="text-sm text-amber-800">
                        Eski kayıt — şifre görüntülenemez. Aşağıya yeni şifre
                        yazıp kaydedin; sonra Göster ile görünür.
                      </span>
                    )}
                  </dd>
                </div>
                {initial.clientUsers[0]?.name ? (
                  <div>
                    <dt className="text-[11px] text-zinc-500">Ad</dt>
                    <dd className="mt-0.5 text-sm text-zinc-800">
                      {initial.clientUsers[0].name}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {assertClientEmailForPanel(
                initial.clientUsers[0]?.email ?? "",
                tenantSlug,
                rootDomain,
              ) ? (
                <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  Eşleşme yok: e-posta local-part ile panel adresi (
                  <code>{tenantSlug}</code>) farklı. Aşağıdan panel adresi veya
                  e-postayı düzeltip kaydedin; Dokploy host’unu da güncelleyin.
                </p>
              ) : null}
              {initial.clientUsers.length > 1 ? (
                <p className="mt-2 text-[11px] text-zinc-500">
                  +{initial.clientUsers.length - 1} ek müşteri üyeliği var; form
                  birincisini düzenler.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Henüz müşteri hesabı yok — aşağıdan oluşturun.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Müşteri adı">
              <input
                className={inputClass}
                value={clientForm.name}
                onChange={(e) =>
                  setClientForm((f) => ({ ...f, name: e.target.value }))
                }
                autoComplete="off"
              />
            </Field>
            <Field label="Panel adresi (subdomain)">
              <input
                className={inputClass}
                value={clientForm.panelSlug}
                onChange={(e) => onPanelSlugChange(e.target.value)}
                required
                autoComplete="off"
                placeholder={tenantSlug}
              />
              <span className="mt-1 block text-[11px] text-zinc-500">
                Tam adres:{" "}
                <code className="text-zinc-600">{clientPanelHint}</code>
              </span>
            </Field>
            <Field label="Kullanıcı adı (e-posta)">
              <input
                className={inputClass}
                type="email"
                value={clientForm.email}
                onChange={(e) => onClientEmailChange(e.target.value)}
                required
                autoComplete="off"
              />
              {clientEmailMismatch ? (
                <span className="mt-1 block text-[11px] text-amber-700">
                  Beklenen:{" "}
                  {clientEmailForPanel(
                    clientForm.panelSlug.trim() || tenantSlug,
                    rootDomain,
                  )}
                </span>
              ) : null}
            </Field>
            <div className="sm:col-span-2">
              <Field
                label={
                  hasExistingClient
                    ? "Yeni şifre (boş = değiştirme)"
                    : "Şifre (min. 8)"
                }
              >
                <div className="flex gap-2">
                  <input
                    key={showPassword ? "pw-visible" : "pw-hidden"}
                    className={inputClass}
                    type={showPassword ? "text" : "password"}
                    name="client-new-password"
                    value={clientForm.password}
                    onChange={(e) =>
                      setClientForm((f) => ({ ...f, password: e.target.value }))
                    }
                    required={!hasExistingClient}
                    minLength={hasExistingClient ? undefined : 8}
                    autoComplete="new-password"
                    placeholder={
                      hasExistingClient
                        ? "Değiştirmek için yeni şifre yazın"
                        : ""
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="shrink-0 rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    {showPassword ? "Gizle" : "Göster"}
                  </button>
                </div>
              </Field>
            </div>
          </div>
          <button
            type="submit"
            disabled={clientPending}
            className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
          >
            {clientPending
              ? "Kaydediliyor…"
              : hasExistingClient
                ? "Müşteri hesabını güncelle"
                : "Müşteri hesabı oluştur"}
          </button>
        </form>
      ) : null}

      {allowDelete ? (
        <section className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
          <div>
            <h3 className="text-sm font-semibold text-red-900">
              Tehlikeli alan · markayı sil
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-red-800/80">
              Bu markayı, sync verilerini, uyarıları ve müşteri üyeliklerini
              kalıcı siler. Meta BM hesabı silinmez; yalnızca panel kaydı gider.
              Geri alınamaz.
            </p>
          </div>
          <Field label={`Onay için slug yazın: ${tenantSlug}`}>
            <input
              className={inputClass}
              value={confirmSlug}
              onChange={(e) => setConfirmSlug(e.target.value)}
              placeholder={tenantSlug}
              autoComplete="off"
            />
          </Field>
          <button
            type="button"
            disabled={
              deletePending ||
              confirmSlug.trim().toLowerCase() !== tenantSlug
            }
            onClick={() => void onDeleteBrand()}
            className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-800 disabled:opacity-50"
          >
            {deletePending ? "Siliniyor…" : "Markayı kalıcı sil"}
          </button>
          {deleteMessage ? (
            <p className="text-xs text-red-900/80">{deleteMessage}</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function HintRow({ text, onUse }: { text: string; onUse: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
      <span>{text}</span>
      <button
        type="button"
        onClick={onUse}
        className="font-medium text-[#e91825] hover:underline"
      >
        Kullan
      </button>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-zinc-500">
        {label}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none ring-[#e91825]/40 placeholder:text-zinc-600 focus:ring-2 disabled:cursor-not-allowed disabled:text-zinc-500";
