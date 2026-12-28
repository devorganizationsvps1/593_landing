import { isStaffRole } from "@/lib/panel/host";

/**
 * Hesap analizleri canlıda yalnız ajans yöneticisine ve aşağıdaki ekip üyelerine açıktır:
 * diğer kullanıcıların ve markaların menüsünde çıkmaz, sayfa ve API kapalıdır.
 */
const live = () => process.env.NODE_ENV === "production";

/** Giriş e-postaları (ad panelden değiştirilebildiği için ada bakılmaz). */
export const INSIGHTS_STAFF_EMAILS: readonly string[] = [
  "sevde@593emarketing.com",
  "alara@593emarketing.com",
  "numan@593emarketing.com",
  "muhammet@593emarketing.com",
  "hakan@593emarketing.com",
];

export type InsightsUser = {
  email?: string | null;
  role?: string | null;
  viewOnly?: boolean | null;
};

export function insightsOpenToStaff(user: InsightsUser | null | undefined): boolean {
  if (!live()) return true;
  if (!user || user.viewOnly || !isStaffRole(user.role)) return false;
  if (user.role === "admin") return true;
  return INSIGHTS_STAFF_EMAILS.includes(user.email?.trim().toLowerCase() ?? "");
}
export const insightsOpenToBrands = (): boolean => !live();
