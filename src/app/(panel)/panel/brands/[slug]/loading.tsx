const box = "rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel";

/** Marka detayı yüklenirken: başlık, sekmeler, özet kutuları ve grafiğin yeri. */
export default function BrandDetailLoading() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Marka yükleniyor</span>
      <div aria-hidden className="animate-pulse space-y-5 motion-reduce:animate-none">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="size-20 shrink-0 rounded-panel-lg bg-zinc-100 sm:size-28" />
          <div className="flex-1 space-y-2.5 py-1">
            <div className="h-8 w-56 max-w-full rounded-lg bg-zinc-200" />
            <div className="h-4 w-36 rounded bg-zinc-100" />
            <div className="h-4 w-64 max-w-full rounded bg-zinc-100" />
          </div>
        </div>
        <div className={`${box} h-12`} />
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 2xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className={`${box} h-[90px]`} />
          ))}
        </div>
        <div className={`${box} h-80`} />
      </div>
    </div>
  );
}
