/** "45 sn", "3 dk", "3 dk 12 sn" */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m === 0) return `${rest} sn`;
  return rest === 0 ? `${m} dk` : `${m} dk ${rest} sn`;
}

export function formatClock(value: Date | string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
