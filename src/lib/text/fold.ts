/** Türkçe duyarsız arama için metni sadeleştirir (İ/ı, ş, ğ… → düz harf). */
export function foldText(value: string): string {
  return value
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i");
}
