/** Kampanyalar sayfasının kuralları — veritabanı içermez, istemcide de kullanılır. */

export const PANEL_CAMPAIGN_STATUSES = ["active", "off", "draft", "past"] as const;
export type PanelCampaignStatus = (typeof PANEL_CAMPAIGN_STATUSES)[number];

export const PANEL_CAMPAIGN_TYPES = ["percent", "fixed_price", "gift", "other"] as const;
export type PanelCampaignType = (typeof PANEL_CAMPAIGN_TYPES)[number];

/** Ekranda görünen durum. "planned" kaydedilmez; tarihlerden hesaplanır. */
export const CAMPAIGN_STAGES = ["active", "planned", "draft", "off", "past"] as const;
export type CampaignStage = (typeof CAMPAIGN_STAGES)[number];

export const STAGE_LABEL: Record<CampaignStage, string> = {
  active: "Aktif",
  planned: "Planlanan",
  draft: "Taslak",
  off: "Pasif",
  past: "Arşiv",
};

export const TYPE_LABEL: Record<PanelCampaignType, string> = {
  percent: "Yüzdelik İndirim",
  fixed_price: "Sabit Fiyat",
  gift: "Hediye",
  other: "Diğer",
};

/** "Yakında bitecek" sınırı (gün). */
export const ENDING_SOON_DAYS = 3;

type Dates = { startsOn: string | null; endsOn: string | null };
type Staged = Dates & { status: PanelCampaignStatus };

export function isPanelCampaignStatus(value: unknown): value is PanelCampaignStatus {
  return (PANEL_CAMPAIGN_STATUSES as readonly unknown[]).includes(value);
}

export function isPanelCampaignType(value: unknown): value is PanelCampaignType {
  return (PANEL_CAMPAIGN_TYPES as readonly unknown[]).includes(value);
}

/** Gerçek bir takvim günü mü? (2026-02-30 geçmez.) */
export function isYmd(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Aktif kayıt: süresi dolduysa arşivde, başlamadıysa planlananda görünür. */
export function campaignStage(c: Staged, today: string): CampaignStage {
  if (c.status !== "active") return c.status;
  if (c.endsOn && c.endsOn < today) return "past";
  if (c.startsOn && c.startsOn > today) return "planned";
  return "active";
}

/** Bitişe kalan gün; yalnız yayındaki ve yakında bitecek kampanyada dolu. */
export function endingInDays(c: Staged, today: string): number | null {
  if (!c.endsOn || campaignStage(c, today) !== "active") return null;
  const left = daysBetween(today, c.endsOn);
  return left <= ENDING_SOON_DAYS ? left : null;
}

/** Son 7 günde (bugün dahil) başlamış ve yayında olan kampanya. */
export function startedThisWeek(c: Staged, today: string): boolean {
  return (
    campaignStage(c, today) === "active" && c.startsOn != null && c.startsOn > addDays(today, -7)
  );
}

/** Hedef durum tarihlerle çelişiyorsa nedenini döner; sorun yoksa null. */
export function stageChangeIssue(c: Dates, target: CampaignStage, today: string): string | null {
  if (target !== "active" && target !== "planned") return null;
  if (c.endsOn && c.endsOn < today) {
    return "Bitiş tarihi geçmiş. Yeniden yayına almak için tarihleri güncelleyin.";
  }
  const future = c.startsOn != null && c.startsOn > today;
  if (target === "active" && future) {
    return "Başlangıç tarihi ileride. Şimdi yayına almak için başlangıç tarihini güncelleyin.";
  }
  if (target === "planned" && !future) {
    return "Planlanan kampanyanın başlangıç tarihi ileride olmalı. Tarihi güncelleyin.";
  }
  return null;
}

/** Ekrandaki durumun kayıt karşılığı. */
export function statusForStage(stage: CampaignStage): PanelCampaignStatus {
  return stage === "planned" ? "active" : stage;
}

/** Seçilen aralıkla kesişiyor mu? Tarihi hiç girilmemiş kampanya eşleşmez. */
export function overlapsRange(c: Dates, from: string, to: string): boolean {
  if (!c.startsOn && !c.endsOn) return false;
  return (!to || !c.startsOn || c.startsOn <= to) && (!from || !c.endsOn || c.endsOn >= from);
}

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function formatDay(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

export function formatRange({ startsOn, endsOn }: Dates): string | null {
  if (startsOn && endsOn) return `${formatDay(startsOn)} – ${formatDay(endsOn)}`;
  if (startsOn) return `${formatDay(startsOn)} – süresiz`;
  if (endsOn) return `${formatDay(endsOn)} tarihine kadar`;
  return null;
}

export { foldText } from "@/lib/text/fold";

export type CampaignFields = {
  headline?: string;
  detail?: string;
  status?: PanelCampaignStatus;
  type?: PanelCampaignType | null;
  startsOn?: string | null;
  endsOn?: string | null;
  assigneeId?: string | null;
};

const LINE_MAX = 80;

/**
 * İstek gövdesini doğrular; yalnız gönderilen alanlar döner. `current`
 * düzenlemede kayıtlı tarihlerdir (tek tarih değişince sıra kontrolü için).
 */
export function parseCampaignFields(
  body: Record<string, unknown>,
  current: Dates = { startsOn: null, endsOn: null },
): { fields: CampaignFields; error?: undefined } | { fields?: undefined; error: string } {
  const fields: CampaignFields = {};
  const line = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, LINE_MAX) : "");

  if (body.headline !== undefined) {
    fields.headline = line(body.headline);
    if (!fields.headline) return { error: "Kampanya metni gerekli" };
  }
  if (body.detail !== undefined) fields.detail = line(body.detail);
  if (body.status !== undefined) {
    if (!isPanelCampaignStatus(body.status)) return { error: "Durum geçersiz" };
    fields.status = body.status;
  }
  if (body.type !== undefined) {
    const type = body.type || null;
    if (type !== null && !isPanelCampaignType(type)) return { error: "Kampanya türü geçersiz" };
    fields.type = type;
  }
  for (const key of ["startsOn", "endsOn"] as const) {
    if (body[key] === undefined) continue;
    const value = body[key] || null;
    if (value !== null && !isYmd(value)) return { error: "Tarih geçersiz" };
    fields[key] = value;
  }
  const start = fields.startsOn !== undefined ? fields.startsOn : current.startsOn;
  const end = fields.endsOn !== undefined ? fields.endsOn : current.endsOn;
  if (start && end && end < start) return { error: "Bitiş tarihi başlangıçtan önce olamaz" };
  if (body.assigneeId !== undefined) {
    if (body.assigneeId !== null && typeof body.assigneeId !== "string") {
      return { error: "Sorumlu geçersiz" };
    }
    fields.assigneeId = body.assigneeId?.trim() || null;
  }
  return { fields };
}
