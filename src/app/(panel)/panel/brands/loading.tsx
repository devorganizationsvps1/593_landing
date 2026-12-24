import { BRAND_GRID } from "@/components/panel/brands/brand-parts";

const box = "rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel";

/** Markalar listesi yüklenirken: özet kutuları ve kart ızgarasının yeri. */
export default function BrandsLoading() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Markalar yükleniyor</span>
      <div aria-hidden className="animate-pulse space-y-5 motion-reduce:animate-none">
        <div className="space-y-2">
          <div className="h-9 w-44 rounded-lg bg-zinc-200" />
          <div className="h-4 w-72 max-w-full rounded bg-zinc-100" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className={`${box} h-[90px]`} />
          ))}
        </div>
        <div className={BRAND_GRID}>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className={`${box} flex h-[174px] gap-3.5 p-3.5`}>
              <div className="size-[84px] shrink-0 rounded-panel-md bg-zinc-100" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4 w-3/4 rounded bg-zinc-200" />
                <div className="h-3 w-1/2 rounded bg-zinc-100" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
