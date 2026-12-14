"use client";

import FilterListbox from "@/components/panel/ds/FilterListbox";
import { confirmDialog } from "@/components/panel/ds/confirm";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Link2, Link2Off, Loader2 } from "lucide-react";
import { btnPrimary, btnSecondary, fieldClass } from "@/components/panel/ds/buttons";
import {
  PUBLISHER_READY,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_LABEL,
  type SocialPlatformKey,
} from "@/lib/social/formats";
import type { MetaPageOption } from "@/lib/social/meta";
import type { SerializedSocialAccount } from "@/lib/social/state";

/**
 * Marka → sosyal hesaplar (otomatik paylaşım). Meta iki yoldan bağlanır:
 * "Facebook ile bağlan" (sayfayı yöneten kişinin girişi → sayfa seçimi) ya da
 * ajans BM'sinde system user'a atanmış sayfalardan seçim. Instagram sayfaya
 * bağlıysa birlikte gelir.
 */
type MetaSource = "system" | "oauth";

export default function BrandSocialAccounts({
  tenantSlug,
  initial,
  canEdit,
  oauth = {},
  metaOAuth,
}: {
  tenantSlug: string;
  initial: SerializedSocialAccount[];
  canEdit: boolean;
  /** OAuth ile bağlanan platformlar → istemci kimliği hazır mı. */
  oauth?: Partial<Record<SocialPlatformKey, { ready: boolean; hint: string | null }>>;
  /** "Facebook ile bağlan" hazır mı (META_APP_ID / META_APP_SECRET). */
  metaOAuth?: { ready: boolean; hint: string | null };
}) {
  const [accounts, setAccounts] = useState(initial);
  const [pages, setPages] = useState<MetaPageOption[] | null>(null);
  const [missingScopes, setMissingScopes] = useState<string[] | null>(null);
  const [pageId, setPageId] = useState("");
  /** Açık sayfa listesi hangi yoldan geldi. */
  const [source, setSource] = useState<MetaSource>("system");
  const [busy, setBusy] = useState<string | null>(null);
  // OAuth dönüşü: ?social=<platform> | ?social_error=<mesaj> — gösterilir, adresten temizlenir.
  const search = useSearchParams();
  const [error, setError] = useState<string | null>(() => search.get("social_error"));
  const [notice] = useState<string | null>(() => {
    const ok = search.get("social");
    return ok && !search.get("social_error")
      ? `${SOCIAL_PLATFORM_LABEL[ok as SocialPlatformKey] ?? ok} hesabı bağlandı.`
      : null;
  });
  useEffect(() => {
    const url = new URL(window.location.href);
    // Facebook girişinden dönüş: izin verilen sayfalar seçim için açılır.
    const pick = url.searchParams.get("social_pick") === "meta" && !url.searchParams.has("social_error");
    if (!url.searchParams.has("social") && !url.searchParams.has("social_error") && !url.searchParams.has("social_pick")) {
      return;
    }
    url.searchParams.delete("social");
    url.searchParams.delete("social_error");
    url.searchParams.delete("social_pick");
    window.history.replaceState(window.history.state, "", url.toString());
    if (pick) void loadPages("oauth");
    // Yalnızca ilk açılışta, adresteki dönüş parametrelerine göre çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byPlatform = new Map(accounts.map((a) => [a.platform, a]));

  async function loadPages(from: MetaSource) {
    setBusy("pages");
    setError(null);
    setSource(from);
    try {
      const res = await fetch(
        from === "oauth"
          ? `/api/panel/social/meta/pages?source=oauth&tenant=${encodeURIComponent(tenantSlug)}`
          : "/api/panel/social/meta/pages",
      );
      const json = (await res.json()) as { pages?: MetaPageOption[]; missingScopes?: string[] | null; error?: string };
      if (!res.ok) throw new Error(json.error || "Sayfalar alınamadı");
      setPages(json.pages ?? []);
      setMissingScopes(json.missingScopes ?? null);
      const list = json.pages ?? [];
      const current = byPlatform.get("facebook")?.externalId;
      const usable = list.filter((p) => p.canPost);
      // Mevcut sayfa listede varsa o; Facebook girişinde tek sayfa seçildiyse o hazır gelir.
      setPageId(
        current && list.some((p) => p.pageId === current)
          ? current
          : from === "oauth" && usable.length === 1
            ? usable[0]!.pageId
            : "",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sayfalar alınamadı");
    } finally {
      setBusy(null);
    }
  }

  async function connectMeta() {
    if (!pageId) return;
    setBusy("connect");
    setError(null);
    try {
      const res = await fetch(`/api/panel/tenants/${tenantSlug}/social-accounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: source === "oauth" ? "meta_oauth" : "meta", pageId }),
      });
      const json = (await res.json()) as { accounts?: SerializedSocialAccount[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Bağlanamadı");
      setAccounts(json.accounts ?? []);
      setPages(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bağlanamadı");
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(platform: SocialPlatformKey) {
    if (!await confirmDialog(`${SOCIAL_PLATFORM_LABEL[platform]} bağlantısı kaldırılsın mı? Bekleyen paylaşımlar hata verir.`)) return;
    setBusy(platform);
    setError(null);
    try {
      const res = await fetch(`/api/panel/tenants/${tenantSlug}/social-accounts?platform=${platform}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { accounts?: SerializedSocialAccount[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Kaldırılamadı");
      setAccounts(json.accounts ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kaldırılamadı");
    } finally {
      setBusy(null);
    }
  }

  const selected = pages?.find((p) => p.pageId === pageId);

  return (
    <section id="sosyal-hesaplar" className="scroll-mt-20 space-y-4 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div>
        <h3 className="text-base font-semibold text-[#141111]">Sosyal hesaplar</h3>
        <p className="mt-1 text-sm text-zinc-500">
          İçerik takviminden otomatik paylaşım yapılacak hesaplar. Facebook sayfası, sayfayı yöneten Facebook
          hesabıyla giriş yapılarak ya da BM&apos;de system user&apos;a atanmış sayfalardan seçilerek bağlanır; bağlı
          Instagram profesyonel hesabı birlikte eklenir. YouTube kanalı, kanalın sahibi ya da
          yöneticisi olan Google hesabıyla; TikTok hesabı, markanın TikTok hesabıyla giriş yapılarak bağlanır.
        </p>
      </div>
      {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}
      {notice ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p> : null}

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SOCIAL_PLATFORMS.map((p) => {
          const a = byPlatform.get(p);
          const ready = PUBLISHER_READY[p];
          const o = oauth[p];
          const startHref = `/api/social/oauth/${p}/start?tenant=${encodeURIComponent(tenantSlug)}`;
          return (
            <li key={p} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-[#141111]">{SOCIAL_PLATFORM_LABEL[p]}</p>
                {a ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="size-3.5" aria-hidden />
                    Bağlı
                  </span>
                ) : ready ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
                    <Link2Off className="size-3.5" aria-hidden />
                    Bağlı değil
                  </span>
                ) : (
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-500">Yakında</span>
                )}
              </div>
              {a ? (
                <div className="flex min-w-0 items-center gap-2">
                  {a.pictureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.pictureUrl} alt="" className="size-8 shrink-0 rounded-full bg-zinc-100 object-cover" />
                  ) : null}
                  <div className="min-w-0">
                    <p className="truncate text-sm text-[#141111]">{a.name}</p>
                    <p className="truncate text-xs text-zinc-500">{a.username ? `@${a.username}` : a.externalId}</p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-500">
                  {!ready
                    ? "OAuth bağlantısı sonraki aşamada."
                    : o
                      ? o.ready
                        ? p === "tiktok"
                          ? "Markanın TikTok hesabıyla giriş yapıp izin verin."
                          : "Google hesabıyla giriş yapıp kanalı seçin."
                        : o.hint
                      : p === "instagram"
                        ? "Facebook sayfasıyla birlikte bağlanır."
                        : "Aşağıdan Facebook ile bağlanın ya da sayfa seçin."}
                </p>
              )}
              {ready && o?.ready && canEdit ? (
                <a
                  href={startHref}
                  className={`${a ? "self-start text-xs font-semibold text-zinc-700 hover:underline" : `${btnSecondary} self-start`}`}
                  aria-disabled={busy !== null}
                >
                  {a ? (
                    a.status === "error" ? "Yeniden bağla" : p === "tiktok" ? "Hesabı değiştir" : "Kanalı değiştir"
                  ) : (
                    <>
                      <Link2 className="size-4" aria-hidden />
                      {p === "tiktok" ? "Hesabı bağla" : "Kanalı bağla"}
                    </>
                  )}
                </a>
              ) : null}
              {a?.lastError ? (
                <p className="flex items-start gap-1 text-xs text-rose-700">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {a.lastError}
                </p>
              ) : null}
              {a && canEdit ? (
                <button
                  type="button"
                  className="mt-auto self-start text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
                  disabled={busy !== null}
                  onClick={() => disconnect(p)}
                >
                  Bağlantıyı kaldır
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {canEdit ? (
        <div className="space-y-3 rounded-xl border border-dashed border-zinc-300 p-4">
          {pages === null ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {metaOAuth?.ready ? (
                  <a
                    href={`/api/social/oauth/meta/start?tenant=${encodeURIComponent(tenantSlug)}`}
                    className={btnPrimary}
                    aria-disabled={busy !== null}
                  >
                    {busy === "pages" && source === "oauth" ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Link2 className="size-4" aria-hidden />
                    )}
                    Facebook ile bağlan
                  </a>
                ) : null}
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={busy !== null}
                  onClick={() => loadPages("system")}
                >
                  {busy === "pages" && source === "system" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Link2 className="size-4" aria-hidden />
                  )}
                  {byPlatform.has("facebook") ? "BM sayfalarından değiştir" : "BM sayfalarından seç"}
                </button>
              </div>
              <p className="text-xs text-zinc-500">
                {metaOAuth?.ready
                  ? "Facebook ile bağlan: sayfayı yöneten Facebook hesabıyla giriş yapın, sayfayı ve Instagram hesabını seçip izin verin. Sayfa ajans BM'sine atanmışsa BM sayfalarından da seçebilirsiniz."
                  : (metaOAuth?.hint ?? "Facebook ile bağlan kapalı.") + " Şimdilik yalnızca BM sayfalarından seçilebilir."}
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm font-semibold text-[#141111]">
                {source === "oauth" ? "Facebook girişi tamam — bağlanacak sayfayı seçin" : "BM sayfalarından seçin"}
              </p>
              {missingScopes && missingScopes.length ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {source === "oauth" ? (
                    <>
                      Facebook girişinde şu izinler verilmedi:{" "}
                      <span className="font-mono">{missingScopes.join(", ")}</span>. Tekrar giriş yapıp tüm izinleri
                      onaylamadan paylaşım yapılamaz.
                    </>
                  ) : (
                    <>
                      System user token&apos;ında yayın izinleri eksik:{" "}
                      <span className="font-mono">{missingScopes.join(", ")}</span>. Token&apos;ı bu izinlerle yeniden
                      oluşturmadan paylaşım yapılamaz.
                    </>
                  )}
                </p>
              ) : null}
              {pages.length === 0 ? (
                <p className="text-sm text-zinc-600">
                  {source === "oauth"
                    ? "Facebook girişinde hiçbir sayfa seçilmedi. Tekrar giriş yapıp izin ekranında sayfayı işaretleyin."
                    : "System user'a atanmış sayfa bulunamadı."}
                </p>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-64 flex-1 text-xs text-zinc-600">
                    Facebook sayfası
                    <FilterListbox
                      variant="field"
                      label="Facebook sayfası"
                      emptyLabel="Seçin"
                      className={`${fieldClass} mt-1 w-full`}
                      value={pageId}
                      onChange={setPageId}
                      options={pages.map((p) => ({
                        value: p.pageId,
                        label: `${p.pageName}${p.instagram ? ` · IG @${p.instagram.username ?? p.instagram.id}` : " · IG yok"}${
                          p.canPost ? "" : " (içerik yetkisi yok)"
                        }`,
                        disabled: !p.canPost,
                      }))}
                    />
                  </label>
                  <button type="button" className={btnPrimary} disabled={!pageId || busy !== null} onClick={connectMeta}>
                    {busy === "connect" ? "Bağlanıyor…" : "Bağla"}
                  </button>
                  <button type="button" className={btnSecondary} disabled={busy !== null} onClick={() => setPages(null)}>
                    Vazgeç
                  </button>
                </div>
              )}
              {selected && !selected.instagram ? (
                <p className="text-xs text-zinc-500">
                  Bu sayfaya bağlı Instagram profesyonel hesabı yok — yalnızca Facebook bağlanır.
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
