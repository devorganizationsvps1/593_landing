import Link from "next/link";

export default function BrandNotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-panel-lg border border-panel-border bg-panel-surface px-5 py-8 text-center shadow-panel">
      <h1 className="text-lg font-bold text-panel-fg">Marka bulunamadı</h1>
      <p className="mt-1.5 text-sm text-panel-fg-secondary">
        Bu adreste bir marka yok. Adı değişmiş veya kaldırılmış olabilir.
      </p>
      <Link href="/brands" className="mt-5 inline-flex min-h-10 items-center rounded-panel-md bg-panel-accent px-4 text-sm font-semibold text-white">
        Markalara dön
      </Link>
    </div>
  );
}
