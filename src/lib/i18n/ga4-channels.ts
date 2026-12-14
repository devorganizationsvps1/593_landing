/** GA4 varsayılan kanal grubu → Türkçe etiket. */
export const channelTR: Record<string, string> = {
  "Organic Search": "Organik arama",
  "Paid Search": "Ücretli arama",
  "Paid Other": "Diğer ücretli",
  Direct: "Doğrudan",
  "Paid Social": "Ücretli sosyal",
  "Organic Social": "Organik sosyal",
  Referral: "Yönlendirme",
  Unassigned: "Belirsiz",
  "AI Assistant": "Yapay zekâ asistanı",
  Email: "E-posta",
  Affiliates: "Ortaklık",
  "Cross-network": "Çapraz ağ",
  "Display": "Görüntülü",
  "Video": "Video",
};

export function ga4ChannelLabel(raw: string): string {
  return channelTR[raw] ?? raw;
}

export function ga4LandingLabel(raw: string): string {
  if (!raw || raw === "(not set)" || raw === "(not provided)") return "Belirsiz";
  return raw;
}
