export type InsightPlatform = "instagram" | "youtube";
export type PostFormat = "image" | "carousel" | "reel" | "video" | "short";

export type InsightPost = {
  id: string;
  format: PostFormat;
  /** Kapakta / listede görünen kısa başlık. */
  title: string;
  caption: string;
  publishedAt: string;
  /** null → hesap sahibi gizlemiş ya da platform vermiyor. */
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  /** Reklamdan gelenler dahil (Instagram). */
  totalLikes: number | null;
  totalComments: number | null;
  /** Instagram'da istatistik izni ister. */
  views: number | null;
  /** Aşağıdakiler yalnız Instagram ve istatistik izniyle gelir. */
  reach: number | null;
  follows: number | null;
  profileVisits: number | null;
  /** Yalnız Reels. */
  avgWatchSec: number | null;
  /** İlk 3 saniyede geçenler, %. */
  skipRate: number | null;
  durationSec: number | null;
  thumbUrl: string | null;
  url: string | null;
  /** Bu gönderiyi kullanan Meta reklamları; hiç yoksa null. */
  ad: InsightAd | null;
};

export type InsightAd = {
  active: boolean;
  ads: number;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  /** Harcama olan ilk ve son gün. */
  from: string | null;
  to: string | null;
  currency: string;
};

/** `followers`: o günkü net artış; kayıt yoksa null. */
export type DailyPoint = { date: string; followers: number | null; views: number | null; reach: number | null };

export type Share = { name: string; value: number };
/** 30 günlük pencerenin toplamı. Erişim ve etkileşen hesap tekil kişidir: pencereler toplanmaz. */
export type IgPeriod = { reach: number | null; views: number | null; engaged: number | null; interactions: number | null; linkTaps: number | null };
export type IgDetails = {
  /** [0] son 30 gün, [1] ondan önceki 30 gün … */
  periods: IgPeriod[];
  /** Kısa dönemler: gün sayısı → [bu dönem, önceki dönem]. */
  short: Record<string, IgPeriod[]>;
  /** Son 30 gün, kişi. */
  reachBy: Share[];
  contentReach: Share[];
  /** Takipçiler, %. */
  ages: Share[];
  genders: Share[];
  cities: Share[];
};

export type BrandImage = { src: string; fit: "cover" | "contain" };

export type InsightAccount = {
  id: string;
  platform: InsightPlatform;
  name: string;
  username: string;
  bio: string;
  pictureUrl: string | null;
  /** Profil fotoğrafı yoksa ya da açılmazsa: Markalar panelindeki kapak / logo. */
  brandImage: BrandImage | null;
  url: string | null;
  followers: number | null;
  following: number | null;
  postCount: number | null;
  /** Son başarılı okuma. */
  syncedAt: string | null;
  /** Yalnız ajansa gösterilir. */
  error: string | null;
  /** Markanın Meta reklam hesabı bağlı: reklam eşleştirmesi yapılabilir. */
  adsConnected: boolean;
  /** Kendi günlük kaydımız (Instagram) / YouTube Analytics. */
  daily: DailyPoint[];
  posts: InsightPost[];
  /** Günlük artış platformun bildirdiği yeni takipçi sayısı: ayrılanlar düşülmez (Instagram). */
  grossFollowers: boolean;
  /** Yalnız Instagram, istatistik izniyle. */
  instagram: IgDetails | null;
  /** Yalnız YouTube. */
  audience: Array<{ name: string; value: number }>;
  traffic: Array<{ name: string; value: number }>;
};

export type InsightBrand = {
  slug: string;
  name: string;
  accounts: InsightAccount[];
};
