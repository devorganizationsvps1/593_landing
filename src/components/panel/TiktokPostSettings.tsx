"use client";

import FilterListbox from "@/components/panel/ds/FilterListbox";
import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { fieldClass } from "@/components/panel/ds/buttons";
import {
  parseTiktokOptions,
  PRIVACY_OPTIONS,
  type PublishFormat,
  type TiktokOptions,
} from "@/lib/social/formats";
import type { TiktokCreatorInfo } from "@/lib/social/tiktok";

const MUSIC_URL = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
const BC_URL = "https://www.tiktok.com/legal/page/global/bc-policy/en";

/** Aynı marka için kısa süre tekrar sorulmaz (hesap ayarı değişebilir). */
const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; p: Promise<TiktokCreatorInfo> }>();

function loadCreator(tenantId: string): Promise<TiktokCreatorInfo> {
  const hit = cache.get(tenantId);
  let p = hit && Date.now() - hit.at < CACHE_MS ? hit.p : null;
  if (!p) {
    p = fetch(`/api/panel/social/tiktok/creator-info?${new URLSearchParams({ tenantId })}`, { cache: "no-store" })
      .then(async (res) => {
        const j = (await res.json().catch(() => null)) as { creator?: TiktokCreatorInfo; error?: string } | null;
        if (!res.ok || !j?.creator) throw new Error(j?.error || "TikTok hesap bilgisi alınamadı");
        return j.creator;
      })
      .catch((err) => {
        cache.delete(tenantId);
        throw err;
      });
    cache.set(tenantId, { at: Date.now(), p });
  }
  return p;
}

/**
 * TikTok paylaşım ayarları — TikTok içerik paylaşım kurallarına göre:
 * hesap adı gösterilir, görünürlük varsayılansız seçilir, etkileşim izinleri
 * kapalı başlar, ticari içerik açıklaması ve onay metni bulunur.
 */
export default function TiktokPostSettings({
  tenantId,
  format,
  privacy,
  options,
  videoDurationSec,
  disabled,
  onChange,
}: {
  tenantId: string;
  format: PublishFormat;
  privacy: string;
  options: unknown;
  videoDurationSec?: number | null;
  disabled?: boolean;
  onChange: (patch: { privacy?: string; options?: TiktokOptions }) => void;
}) {
  const o = parseTiktokOptions(options);
  // Sonuç markaya bağlı tutulur: marka değişince eski hesap bilgisi gösterilmez.
  const [loaded, setLoaded] = useState<{ tenantId: string; creator: TiktokCreatorInfo | null; error: string | null } | null>(
    null,
  );
  const creator = loaded?.tenantId === tenantId ? loaded.creator : null;
  const error = loaded?.tenantId === tenantId ? loaded.error : null;

  useEffect(() => {
    if (!tenantId) return;
    let alive = true;
    loadCreator(tenantId)
      .then((c) => alive && setLoaded({ tenantId, creator: c, error: null }))
      .catch(
        (err) =>
          alive &&
          setLoaded({
            tenantId,
            creator: null,
            error: err instanceof Error ? err.message : "TikTok hesap bilgisi alınamadı",
          }),
      );
    return () => {
      alive = false;
    };
  }, [tenantId]);

  const set = (patch: Partial<TiktokOptions>) => onChange({ options: { ...o, ...patch } });
  const allowed = creator?.privacyOptions.length ? new Set(creator.privacyOptions) : null;
  const tooLong =
    format === "video" && creator?.maxVideoDurationSec && videoDurationSec
      ? videoDurationSec > creator.maxVideoDurationSec
      : false;

  const check = (
    label: string,
    checked: boolean,
    onToggle: (v: boolean) => void,
    off?: boolean,
    hint?: string,
  ) => (
    <label className={`inline-flex items-center gap-1.5 ${off ? "text-zinc-400" : "text-zinc-700"}`} title={hint}>
      <input
        type="checkbox"
        className="size-4 accent-[#141111]"
        checked={checked && !off}
        disabled={disabled || off}
        onChange={(e) => onToggle(e.target.checked)}
      />
      {label}
    </label>
  );

  return (
    <div className="mt-2 space-y-2.5 text-xs text-zinc-600">
      <div className="flex items-center gap-2">
        {creator?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={creator.avatarUrl} alt="" className="size-6 rounded-full bg-zinc-100 object-cover" />
        ) : null}
        <span>
          Paylaşılacak hesap:{" "}
          {creator ? (
            <strong className="text-zinc-800">
              {creator.nickname}
              {creator.username ? ` (@${creator.username})` : ""}
            </strong>
          ) : error ? null : (
            <Loader2 className="inline size-3.5 animate-spin" aria-label="Yükleniyor" />
          )}
        </span>
      </div>
      {error ? (
        <p className="flex items-start gap-1 text-amber-800">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}

      <label className="block">
        Görünürlük <span className="text-rose-600">*</span>
        <FilterListbox
          variant="field"
          label="Görünürlük"
          emptyLabel="Seçin"
          className={`${fieldClass} mt-1 w-full sm:w-72`}
          value={privacy}
          disabled={disabled}
          onChange={(v) => {
            // Markalı içerik "Yalnızca ben" ile paylaşılamaz.
            onChange({ privacy: v, ...(v === "SELF_ONLY" && o.brandContent ? { options: { ...o, brandContent: false } } : {}) });
          }}
          options={PRIVACY_OPTIONS.tiktok!.map((p) => {
            const notAllowed = allowed ? !allowed.has(p.value) : false;
            const bc = p.value === "SELF_ONLY" && o.brandContent;
            return {
              value: p.value,
              label: `${p.label}${notAllowed ? " (hesapta kapalı)" : bc ? " (markalı içerikte kullanılamaz)" : ""}`,
              disabled: notAllowed || bc,
            };
          })}
        />
      </label>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {check("Yorumlara izin ver", o.allowComment, (v) => set({ allowComment: v }), creator?.commentDisabled, "Hesap ayarlarında kapalı")}
        {format === "video" ? (
          <>
            {check("Düet'e izin ver", o.allowDuet, (v) => set({ allowDuet: v }), creator?.duetDisabled, "Hesap ayarlarında kapalı")}
            {check("Stitch'e izin ver", o.allowStitch, (v) => set({ allowStitch: v }), creator?.stitchDisabled, "Hesap ayarlarında kapalı")}
          </>
        ) : null}
      </div>

      <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-zinc-200">
        <label className="flex items-center justify-between gap-2 text-zinc-700">
          <span>
            Ticari içerik açıklaması
            <span className="block text-zinc-400">Bir ürünü, markayı ya da hizmeti tanıtıyorsanız açın.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="size-4 accent-[#141111]"
            checked={o.commercial}
            disabled={disabled}
            onChange={(e) => set({ commercial: e.target.checked, brandOrganic: false, brandContent: false })}
          />
        </label>
        {o.commercial ? (
          <div className="mt-2 space-y-1.5">
            {check("Kendi markanız — gönderi “Tanıtım içeriği” olarak etiketlenir", o.brandOrganic, (v) => set({ brandOrganic: v }))}
            {check(
              "Markalı içerik — gönderi “Ücretli iş birliği” olarak etiketlenir",
              o.brandContent,
              (v) => set({ brandContent: v }),
              privacy === "SELF_ONLY",
              "“Yalnızca ben” görünürlüğünde kullanılamaz",
            )}
            {!o.brandOrganic && !o.brandContent ? (
              <p className="text-amber-800">Ticari içerik için en az bir seçenek işaretleyin.</p>
            ) : null}
          </div>
        ) : null}
      </div>

      {tooLong ? (
        <p className="text-rose-700">Bu hesap en fazla {creator!.maxVideoDurationSec} saniyelik video paylaşabilir.</p>
      ) : null}
      <p className="text-zinc-400">
        Paylaşarak TikTok&apos;un{" "}
        {o.brandContent ? (
          <>
            <a href={BC_URL} target="_blank" rel="noopener noreferrer" className="underline">
              Markalı İçerik Politikası
            </a>{" "}
            ve{" "}
          </>
        ) : null}
        <a href={MUSIC_URL} target="_blank" rel="noopener noreferrer" className="underline">
          Müzik Kullanım Onayı
        </a>
        &apos;nı kabul etmiş olursunuz. Paylaşımın TikTok&apos;ta görünmesi birkaç dakika sürebilir.
      </p>
    </div>
  );
}
