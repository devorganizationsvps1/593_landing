/**
 * Marka paneli lead tanımları — Meta mesaj + form toplamı.
 * (SPEC revize P1: Lead kartı yalnız mesajı göstermesin.)
 */

export type MetaLeadRow = {
  messages?: number | null;
  formLeads?: number | null;
  /** Eski satırlar: ayrıştırılmamış dönüşüm (genelde mesaj). */
  conv?: number | null;
};

/** Meta talep = başlayan mesajlaşma + form lead. */
export function metaLeads(r: MetaLeadRow): number {
  const messages = r.messages ?? 0;
  const form = r.formLeads ?? 0;
  if (messages > 0 || form > 0) return messages + form;
  return r.conv ?? 0;
}

export function costPerLead(spend: number, leads: number): number | null {
  return leads > 0 ? spend / leads : null;
}

/** Google birincil dönüşüm — Meta lead ile aynı tanıma dayanmaz. */
export function googleLeads(r: { primaryConversions?: number | null; conv?: number | null }): number {
  return r.primaryConversions ?? r.conv ?? 0;
}

export function totalLeads(
  meta: { messages?: number | null; formLeads?: number | null; conv?: number | null },
  google: { primaryConversions?: number | null; conv?: number | null },
): number {
  return metaLeads(meta) + googleLeads(google);
}

/** Kampanya adı görüntü sadeleştirme (P2). */
export function displayCampaignName(name: string): string {
  return name
    .replace(/^593\s*\/\s*/i, "")
    .replace(/\s*\/?\s*LEAD\s*\/?\s*/gi, " ")
    .replace(/\s*\/?\s*\d{6,8}\s*$/g, "")
    .replace(/\s*\/?\s*\d{2}\.\d{2}\.\d{2,4}\s*$/g, "")
    .replace(/\s*\/\s*/g, " · ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
