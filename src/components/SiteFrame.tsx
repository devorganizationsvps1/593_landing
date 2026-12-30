import Image from "next/image";
import type { BuiltSite } from "@/data/builtSites";

/** Browser window around a 1440x900 capture. `shot` 1 is the home page. */
export function BrowserFrame({
  site,
  shot = 1,
  alt,
  sizes,
  eager = false,
  className = "",
}: {
  site: BuiltSite;
  shot?: 1 | 2 | 3;
  alt?: string;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-[1rem] border border-white/12 bg-[#1c1818] sm:rounded-[1.25rem] ${className}`}
    >
      <div
        aria-hidden
        className="flex h-8 items-center gap-3 border-b border-white/8 px-3.5 sm:h-10 sm:px-4"
      >
        <span className="flex gap-1.5">
          <i className="size-2 rounded-full bg-[#e91825]" />
          <i className="size-2 rounded-full bg-white/20" />
          <i className="size-2 rounded-full bg-white/20" />
        </span>
        <span className="flex-1 truncate text-center text-[11px] text-white/55 sm:text-[12px]">
          {site.domain}
        </span>
        <span className="w-9" />
      </div>
      <Image
        src={`/works/${site.slug}-${shot}.jpg`}
        alt={alt ?? `${site.brand} web sitesi`}
        width={1440}
        height={900}
        sizes={sizes}
        loading={eager ? "eager" : undefined}
        fetchPriority={eager ? "high" : undefined}
        className="block h-auto w-full"
      />
    </div>
  );
}

/** Phone body around the 390x844 capture. */
export function PhoneFrame({
  site,
  sizes,
  className = "",
}: {
  site: BuiltSite;
  sizes: string;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-[1.4rem] border-[5px] border-[#0b0909] bg-[#0b0909] shadow-[0_24px_50px_-18px_rgba(0,0,0,0.95)] ring-1 ring-white/15 ${className}`}
    >
      <Image
        src={`/works/${site.slug}-mobil.jpg`}
        alt={`${site.brand} sitesinin telefondaki görünümü`}
        width={780}
        height={1688}
        sizes={sizes}
        className="block h-auto w-full rounded-[1.05rem]"
      />
    </div>
  );
}
