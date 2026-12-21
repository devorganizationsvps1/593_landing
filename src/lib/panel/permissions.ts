/**
 * Rol bazlı yetkilendirme — tek kaynak.
 * Yeni bir yetki kontrolü eklerken rol karşılaştırması yazmak yerine
 * `can(role, "…")` kullanın; API'lerde `requirePermissionApi`.
 */

export type PanelRole = "admin" | "team" | "client";

export type Permission =
  /** Ajans portalına (admin.*) giriş, marka listesi, durum panosu. */
  | "staff.access"
  /** Marka ayarları, kapak, senkron, bütçe düzenleme. */
  | "brands.edit"
  /** Marka adı, panel adresi (slug) ve türü değiştirme. */
  | "brands.editIdentity"
  /** Yeni marka ekleme (müşteri hesabı da oluşturur). */
  | "brands.create"
  /** Markayı kalıcı silme. */
  | "brands.delete"
  /** Durum panosunda kart silme. */
  | "board.deleteCards"
  /** Staff + müşteri hesabı oluşturma / şifre güncelleme / silme. */
  | "users.manage"
  /** Ekiplere üye ekleme / çıkarma. */
  | "teams.manageMembers"
  /** Staff + müşteri şifrelerini görme. */
  | "users.viewPasswords"
  /** Marka detayında müşteri panel şifresini görme / kopyalama. */
  | "brands.viewPanelPassword"
  /** Toplantı oluşturma / düzenleme, not ve aksiyon yazma. */
  | "meetings.manage"
  /** Toplantı silme. */
  | "meetings.delete"
  /** Öneri kutusuna gelenleri görme / yönetme (göndermek herkese açık). */
  | "suggestions.view"
  /** Yedek alma, indirme, geri yükleme ve silme. */
  | "backups.manage"
  /** WhatsApp anahtarı, şablon durumu, gönderim kaydı ve elle bildirim. */
  | "notifications.manage"
  /** Meta/Google reklam analiz ekranı ve Claude çalıştırma. */
  | "ads.analyze"
  /** Meta değişiklik paketi taslağı oluşturma / düzenleme. */
  | "ads.publish.edit"
  /** Meta paketini Onayla ve Uygula. */
  | "ads.publish.approve"
  /** Kreatif sürüm onayı. */
  | "ads.creative.approve"
  /** Sunucu yönetimi: VPS/proje izleme, Docker temizliği. */
  | "servers.manage"
  /** Shift sayfasında ofis günlerini değiştirme (görmek tüm ekibe açık). */
  | "shifts.edit"
  /** Yoklama raporu ve katılımcı seçimi. */
  | "attendance.manage";

const ROLE_PERMISSIONS: Record<PanelRole, readonly Permission[]> = {
  admin: [
    "staff.access",
    "brands.edit",
    "brands.editIdentity",
    "brands.create",
    "brands.delete",
    "board.deleteCards",
    "users.manage",
    "teams.manageMembers",
    "users.viewPasswords",
    "brands.viewPanelPassword",
    "meetings.manage",
    "meetings.delete",
    "suggestions.view",
    "backups.manage",
    "notifications.manage",
    "ads.analyze",
    "ads.publish.edit",
    "ads.publish.approve",
    "ads.creative.approve",
    "servers.manage",
    "shifts.edit",
    "attendance.manage",
  ],
  team: [
    "staff.access",
    "brands.edit",
    "brands.viewPanelPassword",
    "board.deleteCards",
    "meetings.manage",
    "ads.analyze",
    "ads.publish.edit",
    "ads.creative.approve",
  ],
  client: [],
};

export const ROLE_LABELS: Record<PanelRole, string> = {
  admin: "Admin",
  team: "Ekip üyesi",
  client: "Müşteri",
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  "staff.access": "Ajans portalı & durum panosu",
  "brands.edit": "Marka ayarları, senkron, bütçe",
  "brands.editIdentity": "Marka adı, panel adresi ve türü",
  "brands.create": "Marka ekleme",
  "brands.delete": "Marka silme",
  "board.deleteCards": "Durum panosunda kart silme",
  "users.manage": "Kullanıcı ekleme / silme, şifre sıfırlama",
  "teams.manageMembers": "Ekip üyeliklerini düzenleme",
  "users.viewPasswords": "Staff ve müşteri şifrelerini görme",
  "brands.viewPanelPassword": "Marka panel şifresini görme / kopyalama",
  "meetings.manage": "Toplantı oluşturma, not ve aksiyon yazma",
  "meetings.delete": "Toplantı silme",
  "suggestions.view": "Öneri kutusuna gelenleri görme",
  "backups.manage": "Yedek alma ve geri yükleme",
  "notifications.manage": "Bildirim yönetimi (WhatsApp, şablonlar, kayıtlar)",
  "ads.analyze": "Meta reklam analizi (Claude)",
  "ads.publish.edit": "Meta yayın paketi düzenleme",
  "ads.publish.approve": "Meta paketini onayla ve uygula",
  "ads.creative.approve": "Kreatif sürüm onayı",
  "servers.manage": "Sunucu yönetimi (izleme, Docker temizliği)",
  "shifts.edit": "Shift (ofis günleri) düzenleme",
  "attendance.manage": "Yoklama raporu ve katılımcı seçimi",
};

export function isPanelRole(role: unknown): role is PanelRole {
  return role === "admin" || role === "team" || role === "client";
}

export function can(
  role: string | null | undefined,
  permission: Permission,
): boolean {
  if (!isPanelRole(role)) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsFor(role: string | null | undefined): Permission[] {
  return isPanelRole(role) ? [...ROLE_PERMISSIONS[role]] : [];
}

/** UI matrisi için: [yetki, admin, team] satırları. */
export function permissionMatrix(): Array<{
  permission: Permission;
  label: string;
  roles: Record<"admin" | "team", boolean>;
}> {
  return (Object.keys(PERMISSION_LABELS) as Permission[]).map((p) => ({
    permission: p,
    label: PERMISSION_LABELS[p],
    roles: { admin: can("admin", p), team: can("team", p) },
  }));
}
