/**
 * Otomatik paylaşım: platform → desteklenen formatlar ve medya kuralları.
 * İstemci (takvim formu) ve sunucu (yayın motoru) aynı doğrulamayı kullanır —
 * sunucu-özel import eklemeyin.
 */

export const SOCIAL_PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type SocialPlatformKey = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_PLATFORM_LABEL: Record<SocialPlatformKey, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
};

/** Yayın motoru bu platformu çalıştırabiliyor mu (diğerleri hesap bağlansa da beklemede). */
export const PUBLISHER_READY: Record<SocialPlatformKey, boolean> = {
  instagram: true,
  facebook: true,
  tiktok: true,
  youtube: true,
};

export type PublishFormat = "post" | "reel" | "story" | "video" | "short" | "photo";

export const FORMAT_LABEL: Record<PublishFormat, string> = {
  post: "Gönderi / Carousel",
  reel: "Reels",
  story: "Hikâye",
  video: "Video",
  short: "Shorts",
  photo: "Fotoğraf (carousel)",
};

export const PLATFORM_FORMATS: Record<SocialPlatformKey, PublishFormat[]> = {
  instagram: ["post", "reel", "story"],
  facebook: ["post", "reel", "story"],
  tiktok: ["video", "photo"],
  youtube: ["video", "short"],
};

export const PRIVACY_OPTIONS: Partial<Record<SocialPlatformKey, { value: string; label: string }[]>> = {
  youtube: [
    { value: "public", label: "Herkese açık" },
    { value: "unlisted", label: "Liste dışı" },
    { value: "private", label: "Gizli" },
  ],
  tiktok: [
    { value: "PUBLIC_TO_EVERYONE", label: "Herkese açık" },
    { value: "FOLLOWER_OF_CREATOR", label: "Takipçiler" },
    { value: "MUTUAL_FOLLOW_FRIENDS", label: "Arkadaşlar (karşılıklı takip)" },
    { value: "SELF_ONLY", label: "Yalnızca ben" },
  ],
};

/**
 * Varsayılan görünürlük. TikTok'ta varsayılan yoktur: içerik paylaşım
 * kuralları gereği görünürlüğü kullanıcı her paylaşımda kendisi seçer.
 */
export function defaultPrivacy(platform: SocialPlatformKey): string {
  if (platform === "tiktok") return "";
  return PRIVACY_OPTIONS[platform]?.[0]?.value ?? "";
}

/**
 * TikTok paylaşım ayarları (hedefin `options` alanı). TikTok kuralları gereği
 * etkileşim izinleri varsayılan olarak kapalıdır; kullanıcı açar.
 */
export type TiktokOptions = {
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  /** Ticari içerik açıklaması açık mı. */
  commercial: boolean;
  /** "Kendi markanız" — markanın kendi ürün / hizmetini tanıtıyor. */
  brandOrganic: boolean;
  /** "Markalı içerik" — üçüncü bir markayla ücretli iş birliği. */
  brandContent: boolean;
  /** Videoda kapak olarak kullanılacak karenin zamanı (ms); null → 1. saniye. */
  coverMs: number | null;
};

/** Kapak karesi seçilmemişse kullanılan zaman. */
export const TIKTOK_DEFAULT_COVER_MS = 1000;

export const DEFAULT_TIKTOK_OPTIONS: TiktokOptions = {
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  commercial: false,
  brandOrganic: false,
  brandContent: false,
  coverMs: null,
};

/** Veritabanındaki / istekteki serbest JSON'dan güvenli TikTok ayarı. */
export function parseTiktokOptions(v: unknown): TiktokOptions {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const b = (k: keyof TiktokOptions) => o[k] === true;
  const commercial = b("commercial");
  return {
    allowComment: b("allowComment"),
    allowDuet: b("allowDuet"),
    allowStitch: b("allowStitch"),
    commercial,
    brandOrganic: commercial && b("brandOrganic"),
    brandContent: commercial && b("brandContent"),
    coverMs:
      typeof o.coverMs === "number" && Number.isFinite(o.coverMs) && o.coverMs >= 0
        ? Math.min(Math.round(o.coverMs), 4 * 3600_000)
        : null,
  };
}

export const CAPTION_LIMIT: Record<SocialPlatformKey, number> = {
  instagram: 2200,
  facebook: 63206,
  tiktok: 2200,
  youtube: 5000,
};

export const YOUTUBE_TITLE_LIMIT = 100;

/** Takvim içeriğinden varsayılan YouTube başlığı: içerik başlığı, yoksa metnin ilk satırı. */
export function youtubeTitleFrom(title: string | null | undefined, caption: string | null | undefined): string | null {
  const t = (title?.trim() || caption?.trim().split("\n")[0] || "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, YOUTUBE_TITLE_LIMIT) : null;
}

/**
 * Özel kapak görseli destekleniyor mu? Yalnızca videolu paylaşımlarda:
 * YouTube normal video (Shorts'ta API kapağı kullanmıyor), Instagram ve
 * Facebook Reels ya da tek videolu gönderi. TikTok API'si özel görsel kabul
 * etmez (yalnızca videodan kare seçilir), hikâyelerde ve carousel'de kapak yoktur.
 * `singleVideo`: medya tek bir video mu (gönderi biçiminde gerekli); bilinmiyorsa
 * (sunucuda ayar kaydı) true verilir.
 */
export function coverSupport(
  platform: SocialPlatformKey,
  format: PublishFormat,
  singleVideo: boolean,
): { aspect: "16:9" | "9:16"; hint: string } | null {
  if (platform === "youtube") {
    return format === "video" ? { aspect: "16:9", hint: "16:9, en az 640 px genişlik (önerilen 1280×720)" } : null;
  }
  if (platform === "instagram" || platform === "facebook") {
    if (format === "reel" || (format === "post" && singleVideo)) {
      return { aspect: "9:16", hint: "dikey 9:16 önerilir (1080×1920), en az 640 px genişlik" };
    }
  }
  return null;
}

/**
 * Yayınlanmış paylaşımın kapağı sonradan değiştirilebilir mi? YouTube ve
 * Facebook videolarında evet; Instagram API'si yayınlanmış gönderiyi
 * düzenlemeye izin vermez.
 */
export function coverEditableAfterPublish(
  platform: SocialPlatformKey,
  format: PublishFormat,
  singleVideo: boolean,
): boolean {
  return (platform === "youtube" || platform === "facebook") && coverSupport(platform, format, singleVideo) !== null;
}

/** Yükleme sınırları. */
export const MAX_MEDIA_PER_POST = 35;
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPTED_VIDEO_TYPES = ["video/mp4", "video/quicktime"];

export function isSocialPlatform(v: unknown): v is SocialPlatformKey {
  return typeof v === "string" && (SOCIAL_PLATFORMS as readonly string[]).includes(v);
}

export function isFormatFor(platform: SocialPlatformKey, v: unknown): v is PublishFormat {
  return typeof v === "string" && (PLATFORM_FORMATS[platform] as string[]).includes(v);
}

export type MediaShape = {
  kind: string;
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
};

export type TargetShape = {
  platform: SocialPlatformKey;
  format: PublishFormat;
  title?: string | null;
  privacy?: string | null;
  /** Platforma özel ayarlar (TikTok: `TiktokOptions`). */
  options?: unknown;
};

/**
 * Hedef + medya uyumlu mu? Sorun varsa Türkçe açıklama listesi döner
 * (boş liste = paylaşılabilir).
 */
export function validateTarget(target: TargetShape, media: MediaShape[], caption: string): string[] {
  const errs: string[] = [];
  const images = media.filter((m) => m.kind === "image").length;
  const videos = media.filter((m) => m.kind === "video").length;
  const total = media.length;
  const label = SOCIAL_PLATFORM_LABEL[target.platform];
  const v = media.find((m) => m.kind === "video");

  // Kural: medya ve açıklama olmadan paylaşım yapılmaz — hikâyenin açıklaması
  // olmaz (platform almıyor), orada yalnızca medya gerekir.
  const story = target.format === "story";
  if (total === 0) errs.push(`${label}: medya olmadan paylaşılamaz.`);
  if (!story && !caption.trim()) errs.push(`${label}: açıklama olmadan paylaşılamaz.`);
  if (!story && caption.length > CAPTION_LIMIT[target.platform]) {
    errs.push(`${label}: metin en fazla ${CAPTION_LIMIT[target.platform]} karakter olabilir.`);
  }

  switch (`${target.platform}:${target.format}`) {
    case "instagram:post":
      if (total > 10) errs.push("Instagram carousel en fazla 10 öğe alır.");
      break;
    case "instagram:reel":
    case "facebook:reel":
      if (videos !== 1 || images > 0) errs.push(`${label} Reels için yalnızca 1 video gerekli.`);
      if (v?.durationSec && v.durationSec > 15 * 60) errs.push(`${label} Reels en fazla 15 dakika olabilir.`);
      break;
    case "instagram:story":
    case "facebook:story":
      if (total > 1) errs.push(`${label} hikâyesi için tek görsel veya video seçin.`);
      break;
    case "facebook:post":
      if (videos > 0 && (videos > 1 || images > 0)) {
        errs.push("Facebook gönderisinde video tek başına olmalı (fotoğrafla karışık olamaz).");
      }
      if (images > 10) errs.push("Facebook gönderisi en fazla 10 fotoğraf alır.");
      break;
    case "tiktok:video":
    case "tiktok:photo": {
      if (target.format === "video") {
        if (videos !== 1 || images > 0) errs.push("TikTok videosu için yalnızca 1 video gerekli.");
        if (v?.durationSec && v.durationSec < 3) errs.push("TikTok videosu en az 3 saniye olmalı.");
        if (v?.durationSec && v.durationSec > 10 * 60) errs.push("TikTok videosu en fazla 10 dakika olabilir.");
      } else {
        if (images === 0 || videos > 0) errs.push("TikTok fotoğraf gönderisi yalnızca görsel alır.");
        if (images > 35) errs.push("TikTok fotoğraf gönderisi en fazla 35 görsel alır.");
      }
      if (!target.privacy || !PRIVACY_OPTIONS.tiktok!.some((o) => o.value === target.privacy)) {
        errs.push("TikTok görünürlüğünü seçin.");
      }
      const o = parseTiktokOptions(target.options);
      if (o.commercial && !o.brandOrganic && !o.brandContent) {
        errs.push("TikTok ticari içerik: “Kendi markanız” veya “Markalı içerik”ten en az birini seçin.");
      }
      if (o.brandContent && target.privacy === "SELF_ONLY") {
        errs.push("TikTok markalı içerik “Yalnızca ben” görünürlüğüyle paylaşılamaz.");
      }
      break;
    }
    case "youtube:video":
    case "youtube:short":
      if (videos !== 1 || images > 0) errs.push("YouTube için yalnızca 1 video gerekli.");
      if (!target.title?.trim()) errs.push("YouTube video başlığı gerekli.");
      if ((target.title?.length ?? 0) > YOUTUBE_TITLE_LIMIT) {
        errs.push(`YouTube başlığı en fazla ${YOUTUBE_TITLE_LIMIT} karakter olabilir.`);
      }
      if (target.format === "short" && v?.durationSec && v.durationSec > 180) {
        errs.push("YouTube Shorts en fazla 3 dakika olabilir.");
      }
      break;
    default:
      errs.push(`${label} için geçersiz format.`);
  }
  return errs;
}

/** Varsayılan format. Instagram / Facebook'ta her zaman gönderi (tekil video gönderisi Instagram'da Reels olarak gider). */
export function defaultFormat(platform: SocialPlatformKey, media: MediaShape[]): PublishFormat {
  const onlyVideo = media.length === 1 && media[0]!.kind === "video";
  const v = media[0];
  const vertical = v?.width && v?.height ? v.height > v.width : false;
  switch (platform) {
    case "instagram":
    case "facebook":
      return "post";
    case "tiktok":
      return media.some((m) => m.kind === "video") ? "video" : "photo";
    case "youtube":
      return onlyVideo && vertical && (v?.durationSec ?? 0) <= 180 ? "short" : "video";
  }
}

/**
 * Saati geçmiş ama onaylanmamış içeriğin hedefine yazılan not. Hedef beklemede
 * kalır; içerik "Onaylandı" yapılınca zamanlayıcı hemen paylaşır.
 */
export const UNAPPROVED_NOTE = "Onaylanmadığı için saatinde paylaşılmadı — onaylanınca hemen paylaşılır.";

export const PUBLISH_STATUS_LABEL: Record<string, string> = {
  pending: "Sırada",
  publishing: "Paylaşılıyor",
  published: "Paylaşıldı",
  failed: "Hata",
};
