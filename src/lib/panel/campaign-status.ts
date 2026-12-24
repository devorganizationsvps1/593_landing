/** Reklam platformundaki kampanya durumu → panel durumu (saf; veritabanı yok). */

export type AdProvider = "meta" | "google";

/**
 * active: platformda açık. pending: incelemede / başlangıcı gelmemiş.
 * issue: açık ama platform sorun bildiriyor. unknown: durum okunamadı; aktif sayılmaz.
 */
export type CampaignState = "active" | "pending" | "issue" | "stopped" | "unknown";

export const CAMPAIGN_STATE_LABEL: Record<CampaignState, string> = {
  active: "Aktif",
  pending: "Beklemede",
  issue: "Sorunlu",
  stopped: "Durduruldu",
  unknown: "Bilinmiyor",
};

/** Durum bilgisi bundan eskiyse güncel sayılmaz (günlük senkron en az bir kez atlanmış). */
export const STATUS_STALE_HOURS = 48;

export function isFresh(at: Date | string | null | undefined, now: Date): boolean {
  if (!at) return false;
  return now.getTime() - new Date(at).getTime() <= STATUS_STALE_HOURS * 3_600_000;
}

const META: Record<string, CampaignState> = {
  ACTIVE: "active",
  WITH_ISSUES: "issue",
  IN_PROCESS: "pending",
  PENDING_REVIEW: "pending",
  PREAPPROVED: "pending",
  PENDING_BILLING_INFO: "issue",
  DISAPPROVED: "issue",
  PAUSED: "stopped",
  CAMPAIGN_PAUSED: "stopped",
  ARCHIVED: "stopped",
  DELETED: "stopped",
};

export function metaCampaignState(c: { effectiveStatus: string; status: string }): CampaignState {
  return META[(c.effectiveStatus || c.status).toUpperCase()] ?? "unknown";
}

/** `status` kullanıcının ayarı, `primary_status` Google'ın fiili durumu. */
export function googleCampaignState(c: { status?: string | null; primaryStatus?: string | null }): CampaignState {
  if (c.status === "PAUSED" || c.status === "REMOVED") return "stopped";
  if (c.status !== "ENABLED") return "unknown";
  switch (c.primaryStatus) {
    case "ENDED":
    case "PAUSED":
    case "REMOVED":
      return "stopped";
    case "PENDING":
      return "pending";
    case "NOT_ELIGIBLE":
    case "MISCONFIGURED":
      return "issue";
    default:
      return "active";
  }
}

/** Eski kayıttaki "açık" bilgisi doğrulanamaz; durdurulmuş kayıt olduğu gibi kalır. */
export function withFreshness(state: CampaignState, fresh: boolean): CampaignState {
  return fresh || state === "stopped" ? state : "unknown";
}

export type GoogleCampaignStatus = {
  id: string;
  name: string;
  status: string;
  primaryStatus: string | null;
};

/** AccountHealth.raw.campaigns; alan yoksa null (durum hiç okunmamış). */
export function readGoogleCampaigns(raw: unknown): GoogleCampaignStatus[] | null {
  const list = (raw as { campaigns?: unknown } | null)?.campaigns;
  if (!Array.isArray(list)) return null;
  return list.flatMap((c) => {
    const row = c as Partial<GoogleCampaignStatus> | null;
    return row?.id
      ? [
          {
            id: String(row.id),
            name: String(row.name ?? row.id),
            status: String(row.status ?? ""),
            primaryStatus: row.primaryStatus ? String(row.primaryStatus) : null,
          },
        ]
      : [];
  });
}

export type PlatformCampaign = {
  provider: AdProvider;
  id: string;
  name: string;
  state: CampaignState;
  /** Dün veya bugün gösterim aldı mı (hesabın saat diliminde); veri güncel değilse null. */
  delivering: boolean | null;
};

export type ProviderCampaigns = {
  list: PlatformCampaign[];
  /** Kullanılan hesaplardan durumu okunabilenler / okunamayanlar. */
  known: AdProvider[];
  unknown: AdProvider[];
};

export type CampaignCount = {
  active: number;
  /** Aktif olup gösterim alanlar. */
  delivering: number;
  known: AdProvider[];
  unknown: AdProvider[];
};

export function countCampaigns(c: ProviderCampaigns): CampaignCount {
  const active = c.list.filter((x) => x.state === "active");
  return {
    active: active.length,
    delivering: active.filter((x) => x.delivering).length,
    known: c.known,
    unknown: c.unknown,
  };
}

const NAME = { meta: "Meta", google: "Google" } as const;

/** Kart / başlık metni: "3", "3+" (bir kanalın durumu okunamadı) veya "Veri yok". */
export function campaignCountText(c: CampaignCount): { value: string; title: string } {
  if (c.known.length === 0) {
    return {
      value: "Veri yok",
      title: c.unknown.length
        ? "Reklam platformundan kampanya durumu okunamadı"
        : "Bağlı reklam hesabı yok",
    };
  }
  const missing = c.unknown.map((p) => NAME[p]).join(" ve ");
  return {
    value: c.unknown.length ? `${c.active}+` : String(c.active),
    title: [
      `Platformda aktif ${c.active} reklam kampanyası, ${c.delivering} tanesi dün veya bugün gösterim aldı`,
      missing ? `${missing} kampanya durumu okunamadı, sayıya dahil değil` : null,
    ]
      .filter(Boolean)
      .join(". "),
  };
}
