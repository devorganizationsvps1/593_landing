/** Uydurma hesaplar: geliştirmede bağlı hesap yokken ve testlerde kullanılır. */
import type { DailyPoint, IgDetails, InsightAccount, InsightBrand, InsightPlatform, InsightPost, PostFormat } from "./types";

const DAY = 86_400_000;
/** [tür, başlık, tutma katsayısı, kaç gün önce, saat (TR), süre sn] */
type Row = [PostFormat, string, number, number, number, number?];

const MOBILYA_IG: Row[] = [
  ["reel", "38 m² eve sığan yemek masası", 1.2, 1, 19, 24],
  ["carousel", "Masif ahşap nasıl temizlenir?", 1.7, 4, 20],
  ["image", "Yeni sezon: Lina koltuk", 0.7, 6, 11],
  ["reel", "Tek duvara 4 metre dolap", 3.4, 9, 20, 31],
  ["image", "Hafta sonuna özel %20", 0.6, 12, 10],
  ["reel", "Bir sandalye 14 saatte nasıl çıkıyor?", 2.1, 15, 19, 42],
  ["carousel", "Dar salonda yapılan 5 hata", 2.6, 18, 20],
  ["image", "Meşe konsol artık üç renkte", 0.9, 21, 12],
  ["reel", "Koltuk kumaşı seçerken", 0.8, 24, 13, 18],
  ["carousel", "Kumaş lekesine 3 adım", 1.2, 27, 19],
  ["reel", "Kapı arkası neden boş kalsın?", 1.9, 31, 20, 27],
  ["image", "Bornova'da bir çalışma köşesi", 1.6, 35, 18],
  ["image", "Kargo bizden", 0.5, 38, 10],
  ["reel", "Cila öncesi son zımpara", 1.0, 41, 14, 20],
  ["carousel", "Lina mı, Mira mı?", 0.9, 45, 11],
  ["reel", "Taşındılar, salon üç günde bitti", 1.3, 49, 19, 36],
  ["image", "Yuvarlak sehpa", 1.0, 53, 13],
  ["carousel", "Tek odalı evde bölme fikirleri", 1.8, 57, 20],
  ["reel", "Çekmece rayı farkı", 0.7, 61, 12, 15],
  ["image", "Alaçatı'da taş ev", 1.3, 66, 18],
  ["carousel", "Set alımında fiyatlar", 0.5, 70, 10],
  ["reel", "Ağaç neden çatlar?", 0.9, 75, 15, 29],
  ["image", "Berjer geri döndü", 1.1, 80, 11],
  ["carousel", "Yağ mı, cila mı?", 1.0, 85, 13],
];
const MOBILYA_YT: Row[] = [
  ["short", "Kapı arkasına gizli raf", 1.3, 2, 19, 34],
  ["video", "Kütükten yemek masasına: 21 gün", 2.8, 8, 18, 742],
  ["short", "Su lekesini ütüyle çıkarmak", 2.4, 14, 20, 41],
  ["video", "38 m² evi baştan döşedik", 1.7, 22, 18, 615],
  ["short", "Zıvana birleştirme", 1.0, 29, 13, 28],
  ["video", "Koltuk alırken nelere bakmalı?", 0.9, 36, 12, 488],
  ["short", "Merdiven altı ne olur?", 1.6, 44, 19, 37],
  ["video", "Masif masa yenileme", 1.0, 52, 18, 533],
  ["short", "Sünger yoğunluğu farkı", 0.6, 60, 11, 22],
  ["video", "Atölye turu", 0.7, 69, 12, 904],
  ["short", "Gıcırdayan sandalye", 0.9, 78, 14, 30],
];
const KAHVE_IG: Row[] = [
  ["reel", "Evde soğuk demleme, 2 malzeme", 2.9, 5, 9, 26],
  ["image", "Yağmurda cam kenarı", 1.4, 8, 17],
  ["carousel", "Etiyopya mı, Kolombiya mı?", 1.8, 12, 9],
  ["image", "Balkabaklı latte geldi", 0.8, 17, 12],
  ["reel", "French press'te en sık hata", 2.2, 21, 8, 33],
  ["image", "Moda şubesi açıldı", 1.9, 26, 18],
  ["reel", "Bir günde 312 fincan", 1.1, 32, 14, 40],
  ["carousel", "Paketteki harfler ne diyor?", 1.0, 37, 10],
  ["image", "Fıstıklı kurabiye", 0.9, 43, 13],
  ["reel", "Latte art: kuğu", 0.8, 48, 15, 19],
  ["reel", "Mokapot kaç dakika?", 1.4, 55, 9, 30],
  ["image", "Pazar kalabalığı", 1.0, 61, 12],
  ["carousel", "Kavurma tarihi neden önemli?", 0.9, 68, 11],
  ["image", "Yaz menüsüne veda", 0.7, 76, 16],
  ["reel", "Süt köpürtme sesi", 0.7, 84, 13, 14],
];

const BASE: Record<PostFormat, number> = { image: 0.012, carousel: 0.018, reel: 0.026, video: 0.32, short: 0.55 };

function posts(platform: InsightPlatform, rows: Row[], followers: number, now: number): InsightPost[] {
  const midnightTr = Math.floor((now + 3 * 3_600_000) / DAY) * DAY - 3 * 3_600_000;
  return rows.map(([format, title, k, daysAgo, hour, dur], i) => {
    const wobble = 1 + (((i * 37) % 11) - 5) / 100;
    const base = Math.round(followers * BASE[format] * k * wobble * (daysAgo < 3 ? 0.4 : 1));
    const views = platform === "youtube" ? base : null;
    const day = (n: number) => new Date(midnightTr + 3 * 3_600_000 - n * DAY).toISOString().slice(0, 10);
    const ad = platform === "instagram" && [2, 3, 5, 6, 9, 13, 17].includes(i)
      ? { active: i === 3, ads: i === 3 ? 2 : 1, spend: 1240 + i * 310, impressions: 48_200 + i * 2900, clicks: Math.round((k >= 1.5 ? 1010 : 560) + i * 40), conversions: 14 + i, from: day(daysAgo - 2), to: day(Math.max(0, daysAgo - 9)), currency: "TRY" }
      : null;
    const likes = views == null ? base : Math.round(views * 0.041);
    return {
      id: `${platform}-${i}`, format, title,
      caption: i % 3 ? `${title}\n\nSiz olsanız nasıl yapardınız? Yorumlara yazın.` : title,
      publishedAt: new Date(midnightTr - daysAgo * DAY + hour * 3_600_000 + ((i * 7) % 6) * 600_000).toISOString(),
      likes, comments: Math.max(1, Math.round(likes * (0.03 + (i % 4) * 0.012))),
      ...(platform === "youtube"
        ? { views, reach: null, follows: null, profileVisits: null, avgWatchSec: null, skipRate: null }
        : {
            views: likes * 31, reach: likes * 22, follows: format === "reel" ? null : Math.round(likes * 0.02), profileVisits: format === "reel" ? null : Math.round(likes * 0.11),
            avgWatchSec: format === "reel" ? (dur ?? 20) * 0.32 : null, skipRate: format === "reel" ? 58 - k * 9 : null,
          }),
      saves: views == null ? Math.round(likes * 0.09) : null, shares: views == null ? Math.round(likes * 0.05) : null,
      totalLikes: ad ? Math.round(likes * 1.8) : likes, totalComments: null, ad,
      durationSec: dur ?? null, thumbUrl: null,
      // Gerçek veride gönderinin kendi bağlantısı gelir.
      url: platform === "youtube" ? "https://www.youtube.com/" : "https://www.instagram.com/",
    };
  });
}

function daily(perDay: number, viewsPerDay: number | null, now: number): DailyPoint[] {
  return Array.from({ length: 180 }, (_, i) => {
    const wave = 1 + 0.35 * Math.sin(i / 4) + 0.25 * Math.sin(i * 1.7) + i / 500;
    const spike = i % 41 === 6 ? 2.2 : 1;
    return {
      date: new Date(now - (179 - i) * DAY).toISOString().slice(0, 10),
      followers: Math.round(perDay * wave * spike),
      views: viewsPerDay == null ? null : Math.round(viewsPerDay * wave * spike),
      reach: viewsPerDay == null ? Math.round(perDay * 41 * wave * spike) : null,
    };
  });
}

const shares = (rows: Array<[string, number]>) => rows.map(([name, value]) => ({ name, value }));

function instagramDetails(followers: number): IgDetails {
  const k = (n: number) => Math.round(followers * n);
  return {
    periods: [1, 0.88, 0.93, 0.81, 0.76, 0.79].map((f) => ({ reach: k(1.7 * f), views: k(5.2 * f), engaged: k(0.16 * f), interactions: k(0.24 * f), linkTaps: k(0.012 * f) })),
    short: Object.fromEntries([[7, 0.29], [14, 0.53]].map(([d, f]) => [d, [1, 0.92].map((g) => ({ reach: k(1.9 * f! * g), views: k(5.2 * f! * g), engaged: k(0.18 * f! * g), interactions: k(0.24 * f! * g), linkTaps: k(0.012 * f! * g) }))])),
    reachBy: shares([["Takip etmeyenler", k(1.12)], ["Takipçiler", k(0.58)]]),
    contentReach: shares([["Reels", k(0.94)], ["Reklam", k(0.61)], ["Kaydırmalı", k(0.37)], ["Gönderi", k(0.29)], ["Hikâye", k(0.18)]]),
    ages: shares([["18-24", 14], ["25-34", 37], ["35-44", 28], ["45-54", 14], ["55-64", 5], ["65+", 2]]),
    genders: shares([["Kadın", 63], ["Erkek", 34], ["Belirtilmemiş", 3]]),
    cities: shares([["İstanbul", 34], ["İzmir", 27], ["Ankara", 15], ["Bursa", 9], ["Antalya", 8], ["Muğla", 7]]),
  };
}

export function sampleBrands(now: number): InsightBrand[] {
  const META = { syncedAt: new Date(now).toISOString(), error: null };
  const ig = (name: string, username: string, bio: string, followers: number, following: number, postCount: number, perDay: number, rows: Row[]): InsightAccount => ({
    id: username, platform: "instagram", name, username, bio, followers, following, postCount, pictureUrl: null, brandImage: null, url: null, ...META, adsConnected: true,
    daily: daily(perDay, null, now), posts: posts("instagram", rows, followers, now), audience: [], traffic: [], grossFollowers: true, instagram: instagramDetails(followers),
  });
  const youtube: InsightAccount = {
    id: "ornek-youtube", platform: "youtube", name: "Örnek Mobilya", username: "ornekmobilya", bio: "Küçük evler, masif ahşap ve atölyeden videolar.",
    followers: 8240, following: null, postCount: 96, pictureUrl: null, brandImage: null, url: null, ...META, adsConnected: false, grossFollowers: false, instagram: null,
    daily: daily(11, 640, now), posts: posts("youtube", MOBILYA_YT, 8240, now),
    audience: [["18-24", 9], ["25-34", 34], ["35-44", 31], ["45-54", 16], ["55-64", 7], ["65+", 3]].map(([name, value]) => ({ name: String(name), value: Number(value) })),
    traffic: [["Shorts akışı", 41], ["YouTube araması", 24], ["Önerilen videolar", 19], ["Kanal sayfası", 9], ["Dış bağlantılar", 7]].map(([name, value]) => ({ name: String(name), value: Number(value) })),
  };
  return [
    { slug: "ornek-mobilya", name: "Örnek Mobilya", accounts: [ig("Örnek Mobilya", "ornekmobilya", "Masif ahşap mobilya, İzmir\nKüçük evlere ölçüye göre üretim", 24_830, 312, 486, 38, MOBILYA_IG), youtube] },
    { slug: "ornek-kahve", name: "Örnek Kahve", accounts: [ig("Örnek Kahve", "ornekkahve", "Kendi kavurduğumuz kahve\nKadıköy ve Moda", 11_460, 540, 321, 17, KAHVE_IG)] },
  ];
}
