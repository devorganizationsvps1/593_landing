/**
 * Türkiye takvimi için özel günler: resmî tatiller, dini günler ve
 * içerik planlamasında sık kullanılan özel günler. Anahtar: YYYY-MM-DD.
 *
 * Dini tarihler Intl'in "islamic-umalqura" takviminden hesaplanır; Diyanet'in
 * yayımladığı takvimden sapan yıllar `OVERRIDES` ile düzeltilir.
 */

export type SpecialDayKind =
  /** Resmî tatil (tam gün). */
  | "holiday"
  /** Resmî tatil, yarım gün (arife, 28 Ekim). */
  | "half"
  /** Kandil ve diğer dini günler (tatil değil). */
  | "religious"
  /** Pazarlama / anma günleri. */
  | "observance";

export type SpecialDay = { name: string; kind: SpecialDayKind };

const KIND_ORDER: Record<SpecialDayKind, number> = { holiday: 0, half: 1, religious: 2, observance: 3 };

/** Sabit tarihli günler: [ay, gün, ad, tür]. */
const FIXED: Array<[number, number, string, SpecialDayKind]> = [
  [1, 1, "Yılbaşı", "holiday"],
  [2, 14, "Sevgililer Günü", "observance"],
  [3, 8, "Dünya Kadınlar Günü", "observance"],
  [3, 12, "İstiklal Marşı'nın Kabulü", "observance"],
  [3, 14, "Tıp Bayramı", "observance"],
  [3, 18, "Çanakkale Zaferi", "observance"],
  [3, 21, "Nevruz", "observance"],
  [4, 7, "Dünya Sağlık Günü", "observance"],
  [4, 23, "Ulusal Egemenlik ve Çocuk Bayramı", "holiday"],
  [5, 1, "Emek ve Dayanışma Günü", "holiday"],
  [5, 19, "Atatürk'ü Anma, Gençlik ve Spor Bayramı", "holiday"],
  [6, 5, "Dünya Çevre Günü", "observance"],
  [7, 15, "Demokrasi ve Millî Birlik Günü", "holiday"],
  [8, 30, "Zafer Bayramı", "holiday"],
  [10, 28, "Cumhuriyet Bayramı Arifesi", "half"],
  [10, 29, "Cumhuriyet Bayramı", "holiday"],
  [11, 10, "Atatürk'ü Anma Günü", "observance"],
  [11, 24, "Öğretmenler Günü", "observance"],
  [12, 3, "Dünya Engelliler Günü", "observance"],
  [12, 31, "Yılbaşı Gecesi", "observance"],
];

/**
 * Diyanet takviminin umalqura hesabından ayrıldığı günler: hesaplanan ad →
 * doğru tarih (yıl başına). Yalnızca doğrulanmış sapmalar eklenir.
 */
const OVERRIDES: Record<number, Record<string, string>> = {
  2026: { "Ramazan Başlangıcı": "2026-02-19", "Kadir Gecesi": "2026-03-16" },
};

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

/** Ayın n. haftanın günü (dow: 0 Pazar). */
function nthWeekday(y: number, m: number, dow: number, n: number): string {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return ymd(y, m, 1 + ((dow - first + 7) % 7) + (n - 1) * 7);
}

let hijriFmt: Intl.DateTimeFormat | null | undefined;
function hijriParts(t: number): { m: number; d: number } | null {
  if (hijriFmt === undefined) {
    try {
      hijriFmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
        day: "numeric",
        month: "numeric",
        timeZone: "UTC",
      });
    } catch {
      hijriFmt = null;
    }
  }
  if (!hijriFmt) return null;
  let m = 0;
  let d = 0;
  for (const p of hijriFmt.formatToParts(new Date(t))) {
    if (p.type === "month") m = Number(p.value);
    else if (p.type === "day") d = Number(p.value);
  }
  return m && d ? { m, d } : null;
}

/** Bir miladi yıl içindeki dini günler (ad → YYYY-MM-DD listesi). */
function religiousDays(year: number): Array<[string, string, SpecialDayKind]> {
  const out: Array<[string, string, SpecialDayKind]> = [];
  // Kandiller önceki akşama düştüğünden yıl sınırını birkaç gün taşırıp sonra süzeriz.
  const start = Date.UTC(year, 0, 1) - 3 * 86_400_000;
  const end = Date.UTC(year + 1, 0, 1) + 12 * 86_400_000;
  let regaipDone = false;
  for (let t = start; t < end; t += 86_400_000) {
    const h = hijriParts(t);
    if (!h) return out;
    const key = new Date(t).toISOString().slice(0, 10);
    const dow = new Date(t).getUTCDay();
    const eve = addDays(key, -1);
    if (h.m === 1 && h.d === 1) out.push([key, "Hicri Yılbaşı", "religious"]);
    if (h.m === 1 && h.d === 10) out.push([key, "Aşure Günü", "religious"]);
    if (h.m === 3 && h.d === 12) out.push([eve, "Mevlid Kandili", "religious"]);
    if (h.m === 7 && h.d === 1) {
      out.push([key, "Üç Ayların Başlangıcı", "religious"]);
      regaipDone = false;
    }
    // Regaip: Recep'in ilk cumasından önceki gece (perşembe).
    if (h.m === 7 && h.d <= 7 && dow === 5 && !regaipDone) {
      out.push([eve, "Regaip Kandili", "religious"]);
      regaipDone = true;
    }
    if (h.m === 7 && h.d === 27) out.push([eve, "Miraç Kandili", "religious"]);
    if (h.m === 8 && h.d === 15) out.push([eve, "Berat Kandili", "religious"]);
    if (h.m === 9 && h.d === 1) out.push([key, "Ramazan Başlangıcı", "religious"]);
    if (h.m === 9 && h.d === 27) out.push([eve, "Kadir Gecesi", "religious"]);
    if (h.m === 10 && h.d === 1) {
      out.push([eve, "Ramazan Bayramı Arifesi", "half"]);
      for (let i = 0; i < 3; i++) out.push([addDays(key, i), `Ramazan Bayramı ${i + 1}. Gün`, "holiday"]);
    }
    if (h.m === 12 && h.d === 10) {
      out.push([eve, "Kurban Bayramı Arifesi", "half"]);
      for (let i = 0; i < 4; i++) out.push([addDays(key, i), `Kurban Bayramı ${i + 1}. Gün`, "holiday"]);
    }
  }
  const fix = OVERRIDES[year] ?? {};
  return out
    .map(([k, name, kind]): [string, string, SpecialDayKind] => [fix[name] ?? k, name, kind])
    .filter(([k]) => k.startsWith(`${year}-`));
}

const cache = new Map<number, Map<string, SpecialDay[]>>();

function yearMap(year: number): Map<string, SpecialDay[]> {
  const hit = cache.get(year);
  if (hit) return hit;
  const map = new Map<string, SpecialDay[]>();
  const add = (key: string, name: string, kind: SpecialDayKind) => {
    const list = map.get(key);
    if (list) list.push({ name, kind });
    else map.set(key, [{ name, kind }]);
  };
  for (const [m, d, name, kind] of FIXED) add(ymd(year, m, d), name, kind);
  add(nthWeekday(year, 5, 0, 2), "Anneler Günü", "observance");
  add(nthWeekday(year, 6, 0, 3), "Babalar Günü", "observance");
  // Kasım'ın 4. perşembesinden sonraki cuma.
  add(addDays(nthWeekday(year, 11, 4, 4), 1), "Black Friday", "observance");
  for (const [key, name, kind] of religiousDays(year)) add(key, name, kind);
  for (const list of map.values()) list.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  cache.set(year, map);
  return map;
}

/** YYYY-MM-DD gününün özel günleri (önce resmî tatiller). */
export function specialDaysOn(key: string): SpecialDay[] {
  const year = Number(key.slice(0, 4));
  if (!Number.isFinite(year)) return [];
  return yearMap(year).get(key) ?? [];
}

/** Günün resmî tatil olup olmadığı (yarım gün dahil değil). */
export function isPublicHoliday(key: string): boolean {
  return specialDaysOn(key).some((s) => s.kind === "holiday");
}

/** Hücre / ipucu metni: "Ad · Ad". */
export function specialDaysLabel(key: string): string {
  return specialDaysOn(key)
    .map((s) => (s.kind === "half" ? `${s.name} (yarım gün)` : s.name))
    .join(" · ");
}

/** Türe göre metin rengi (Tailwind). */
export const SPECIAL_DAY_TEXT: Record<SpecialDayKind, string> = {
  holiday: "text-[#e91825]",
  half: "text-orange-600",
  religious: "text-emerald-700",
  observance: "text-sky-700",
};

/** Türe göre nokta rengi (Tailwind). */
export const SPECIAL_DAY_DOT: Record<SpecialDayKind, string> = {
  holiday: "bg-[#e91825]",
  half: "bg-orange-500",
  religious: "bg-emerald-600",
  observance: "bg-sky-500",
};

/** Üç Aylar dönemi: başlangıçtan Ramazan Bayramı'na kadar sırayla aranan günler. */
const THREE_MONTHS_STEPS = [
  "Üç Ayların Başlangıcı",
  "Regaip Kandili",
  "Miraç Kandili",
  "Berat Kandili",
  "Ramazan Başlangıcı",
  "Kadir Gecesi",
  "Ramazan Bayramı 1. Gün",
] as const;

/**
 * `todayKey` Üç Ayların başlangıcına `before` gün kala ile `after` gün sonrası
 * arasındaysa dönemin önemli günlerini döner (yıl sınırını aşabilir); değilse null.
 */
export function threeMonthsNear(
  todayKey: string,
  before = 5,
  after = 3,
): Array<{ name: string; date: string }> | null {
  let start: string | null = null;
  for (let i = -after; i <= before && !start; i++) {
    const key = addDays(todayKey, i);
    if (specialDaysOn(key).some((s) => s.name === THREE_MONTHS_STEPS[0])) start = key;
  }
  if (!start) return null;
  const out: Array<{ name: string; date: string }> = [];
  let step = 0;
  for (let i = 0; i < 110 && step < THREE_MONTHS_STEPS.length; i++) {
    const key = addDays(start, i);
    const names = specialDaysOn(key).map((s) => s.name);
    // Aynı güne düşen birden çok adım (ör. başlangıç + Regaip) birlikte alınır.
    while (step < THREE_MONTHS_STEPS.length && names.includes(THREE_MONTHS_STEPS[step]!)) {
      out.push({ name: THREE_MONTHS_STEPS[step]!, date: key });
      step++;
    }
  }
  return out;
}
