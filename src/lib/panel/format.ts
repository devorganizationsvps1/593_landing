export function formatTry(value: number, currency = "TRY", digits = 0): string {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat("tr-TR", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

/**
 * Dönüşüm adedi: veri temelli atıf kesirli dağıtır — 0,04 gibi değerler
 * "0,0" görünmesin. 0 < x < 1 → 2 ondalık, diğerleri 1 ondalık (tam sayıysa 0).
 */
export function formatConv(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  if (Math.abs(value) < 1) return formatNumber(value, 2);
  if (Number.isInteger(value)) return formatNumber(value, 0);
  return formatNumber(value, 1);
}

/** Lead / mesaj raporları: tam sayı (binlik ayraçlı). */
export function formatLead(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  return formatNumber(Math.round(value), 0);
}

export function formatPct(value: number, digits = 1): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${formatNumber(value, digits)}%`;
}

/** Oran: işaret önde, işaretsiz. CTR %1,90. */
export function formatRate(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return `%${formatNumber(value, digits)}`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Istanbul",
  }).format(new Date(iso));
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeZone: "Europe/Istanbul",
  }).format(new Date(`${iso}T12:00:00+03:00`));
}
