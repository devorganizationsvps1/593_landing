/**
 * Hesap analizleri gerçek hesaplarla karşılaştırılana kadar canlıda yalnız ajans yöneticisine
 * açıktır: diğer rollerin ve markaların menüsünde çıkmaz, sayfa ve API kapalıdır.
 */
const live = () => process.env.NODE_ENV === "production";

export const insightsOpenToStaff = (role: string | null | undefined): boolean => !live() || role === "admin";
export const insightsOpenToBrands = (): boolean => !live();
