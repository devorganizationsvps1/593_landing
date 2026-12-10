import { redirect } from "next/navigation";

/**
 * "Google analiz" ekranı "Google kontrol" ile birleşti. Eski bağlantılar ve yer imleri
 * tüm markalar görünümüne yönlenir; dönem parametreleri korunur.
 */
export default async function GoogleAnalyzeRedirect({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; start?: string; end?: string }>;
}) {
  const params = await searchParams;
  const next = new URLSearchParams({ view: "all" });
  for (const key of ["period", "start", "end"] as const) {
    const value = params[key];
    if (value) next.set(key, value);
  }
  redirect(`/google-kontrol?${next.toString()}`);
}
