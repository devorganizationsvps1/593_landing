import {
  countsAsPanelConversion,
  isGooglePageVisit,
} from "@/lib/panel/classify-conversion";

/**
 * Marka paneli lead tanımları.
 * Meta lead = mesaj + form.
 * Toplam talep = Meta lead + Google nitelikli dönüşüm.
 * Randevu sayfası ziyareti lead değildir.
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

/** Google birincil dönüşüm — sayfa ziyareti ayrılmadan. Meta lead ile aynı tanım değildir. */
export function googleLeads(r: { primaryConversions?: number | null; conv?: number | null }): number {
  return r.primaryConversions ?? r.conv ?? 0;
}

export type GoogleDemandRow = {
  name: string;
  count: number;
  source?: string;
  category?: string | null;
  dupeFlag?: boolean;
};

export type GoogleDemand = {
  qualified: number;
  pageVisits: number;
  /** Aksiyon satırları kullanıldı (kayıtlı kampanya toplamının yerine). */
  split: boolean;
  /** Önceki dönemdeki kayıtlı toplamla aynı küme. */
  comparable: boolean;
};

/**
 * Dönem dönüşüm aksiyonlarından nitelikli / sayfa ziyareti.
 * Aksiyon satırı yoksa kayıtlı kampanya toplamına düşer.
 */
export function resolveGoogleLeadDemand(
  rows: GoogleDemandRow[],
  storedConv: number,
): GoogleDemand {
  const googleRows = rows.filter(
    (r) =>
      (!r.source || r.source === "Google Ads") && !r.dupeFlag && r.count > 0,
  );
  if (googleRows.length === 0) {
    return {
      qualified: storedConv,
      pageVisits: 0,
      split: false,
      comparable: true,
    };
  }
  let qualified = 0;
  let pageVisits = 0;
  for (const r of googleRows) {
    if (isGooglePageVisit(r.name, r.category)) pageVisits += r.count;
    else if (countsAsPanelConversion("lead", r.category, r.name)) {
      qualified += r.count;
    }
  }
  const aligned = pageVisits === 0 && Math.abs(qualified - storedConv) < 0.5;
  return {
    qualified,
    pageVisits,
    split: true,
    comparable: aligned,
  };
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
