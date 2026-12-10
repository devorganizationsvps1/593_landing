"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import {
  ACCEPTED_IMAGE_TYPES,
  coverEditableAfterPublish,
  coverSupport,
  SOCIAL_PLATFORM_LABEL,
  type SocialPlatformKey,
} from "@/lib/social/formats";
import type { PublishState, SerializedTarget } from "@/lib/social/state";

/** Sunucu ham kapak dosyasını en çok bu boyutta kabul eder. */
export const COVER_UPLOAD_MAX = 10 * 1024 * 1024;

/** Seçilen dosya kapak olarak kabul edilebilir mi; değilse Türkçe hata. */
export function coverFileError(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return "Kapak JPG, PNG veya WebP olmalı.";
  if (file.size > COVER_UPLOAD_MAX) return "Kapak dosyası en fazla 10 MB olabilir.";
  return null;
}

/**
 * Özel kapak görseli seçici (YouTube video, Instagram / Facebook Reels ve video).
 * Dosyanın yüklenmesi çağıranın işidir.
 */
export function CoverPicker({
  url,
  aspect,
  hint,
  note,
  error,
  busy,
  disabled,
  removable = true,
  onPick,
  onRemove,
}: {
  url: string | null;
  aspect: "16:9" | "9:16";
  hint: string;
  note?: string;
  error?: string | null;
  busy?: boolean;
  disabled?: boolean;
  /** false → kaldırma düğmesi yok (yayınlanmış paylaşımda kapak kaldırılamaz). */
  removable?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const box = aspect === "16:9" ? "aspect-video w-36" : "aspect-[9/16] w-20";
  return (
    <div className="text-xs text-zinc-600">
      <p>
        Kapak görseli <span className="text-zinc-400">· isteğe bağlı · {hint}</span>
      </p>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
      <div className="mt-1 flex items-center gap-2">
        {url ? (
          <div className={`relative overflow-hidden rounded-lg bg-zinc-100 ${box}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Kapak" className="h-full w-full object-cover" />
            {disabled || !removable ? null : (
              <button
                type="button"
                aria-label="Kapağı kaldır"
                className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-rose-600"
                onClick={onRemove}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        ) : null}
        {disabled ? null : (
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-medium text-zinc-700 ring-1 ring-zinc-200 hover:ring-zinc-400 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ImagePlus className="size-3.5" aria-hidden />}
            {url ? "Değiştir" : "Kapak seç"}
          </button>
        )}
      </div>
      {error ? <p className="mt-1 text-rose-700">{error}</p> : null}
      {note ? <p className="mt-1 text-zinc-400">{note}</p> : null}
    </div>
  );
}

export const COVER_NOTE: Partial<Record<SocialPlatformKey, string>> = {
  youtube: "Kanal YouTube'da telefonla doğrulanmış olmalı; değilse video kapaksız yüklenir.",
  instagram: "Profil ızgarasında kapağın ortası 4:5 / 1:1 kırpılarak görünür.",
  facebook: "Kapak video paylaşıldıktan hemen sonra eklenir.",
};

/**
 * Yayınlanmış paylaşımın kapağını değiştirir: görsel yüklenir ve hemen
 * platforma uygulanır (YouTube video, Facebook Reels / video). Instagram
 * buna izin vermediği için orada yalnızca açıklama gösterilir.
 */
export function PublishedCoverEditor({
  postId,
  target,
  singleVideo,
  onUpdated,
}: {
  postId: string;
  target: Pick<SerializedTarget, "platform" | "format" | "status" | "thumbnailUrl">;
  singleVideo: boolean;
  onUpdated: (state: PublishState) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const cover = coverSupport(target.platform, target.format, singleVideo);
  if (target.status !== "published" || !cover) return null;
  if (!coverEditableAfterPublish(target.platform, target.format, singleVideo)) {
    return target.platform === "instagram" ? (
      <p className="text-xs text-zinc-500">
        Instagram, yayınlanmış gönderinin kapağını API ile değiştirmeye izin vermiyor — kapağı Instagram uygulamasından
        değiştirebilirsiniz.
      </p>
    ) : null;
  }

  async function apply(file: File) {
    const err = coverFileError(file);
    setError(err);
    setDone(false);
    if (err) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const up = await fetch(`/api/panel/content-posts/${postId}/thumbnail`, { method: "POST", body: fd });
      const uj = (await up.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!up.ok || !uj.key) throw new Error(uj.error || "Kapak yüklenemedi");
      const res = await fetch(`/api/panel/content-posts/${postId}/cover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: target.platform, key: uj.key }),
      });
      const j = (await res.json().catch(() => ({}))) as { state?: PublishState; error?: string };
      if (!res.ok || !j.state) throw new Error(j.error || "Kapak değiştirilemedi");
      setDone(true);
      onUpdated(j.state);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kapak değiştirilemedi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <CoverPicker
        url={target.thumbnailUrl}
        aspect={cover.aspect}
        hint={`${cover.hint} · seçince hemen ${SOCIAL_PLATFORM_LABEL[target.platform]}'a uygulanır`}
        error={error}
        busy={busy}
        removable={false}
        onPick={(f) => void apply(f)}
        onRemove={() => {}}
      />
      {done ? <p className="mt-1 text-xs text-emerald-700">Kapak güncellendi.</p> : null}
    </div>
  );
}
