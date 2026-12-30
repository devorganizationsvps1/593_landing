"use client";

import { useState } from "react";
import Link from "next/link";
import OutArrow from "./OutArrow";
import { BrowserFrame, PhoneFrame } from "./SiteFrame";
import { builtSites, featuredSites } from "@/data/builtSites";

const total = builtSites.length;

/**
 * Index of names driving one large preview. Below lg there is no hover, so
 * every name carries its own frame instead.
 */
export default function BuiltSitesShowcase({
  className = "",
}: {
  className?: string;
}) {
  const [active, setActive] = useState(0);

  return (
    <section
      id="siteler"
      className={`relative border-t border-white/8 ${className}`}
    >
      <div className="page-x mx-auto max-w-7xl py-20 lg:py-28">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="font-display text-[clamp(2.1rem,5vw,3.8rem)] font-bold leading-[0.95] tracking-[-0.055em]">
              Yaptığımız siteler
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-7 text-white/60">
              Hepsi yayında. Birini seçin, neyi nasıl kurduğumuza bakın.
            </p>
          </div>
          <Link
            href="/siteler"
            className="hidden min-h-11 shrink-0 items-center gap-2 rounded-full border border-white/20 px-6 text-[13px] font-semibold transition duration-300 hover:border-[#e91825] hover:bg-[#e91825] md:inline-flex"
          >
            Tüm siteler ({total})
            <OutArrow className="size-3.5" />
          </Link>
        </div>

        <div className="mt-10 grid gap-10 lg:mt-16 lg:grid-cols-12 lg:items-center lg:gap-12">
          <ul className="grid gap-12 md:grid-cols-2 md:gap-x-6 lg:col-span-5 lg:block lg:border-b lg:border-white/12">
            {featuredSites.map((site, i) => {
              const on = i === active;
              return (
                <li
                  key={site.slug}
                  className={i > 5 ? "hidden lg:block" : ""}
                >
                  <Link
                    href={`/siteler/${site.slug}`}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    className="group block lg:border-t lg:border-white/12 lg:py-3"
                  >
                    <div className="relative mb-5 pr-5 pb-5 lg:hidden">
                      <BrowserFrame
                        site={site}
                        sizes="(max-width: 767px) 94vw, 46vw"
                      />
                      <PhoneFrame
                        site={site}
                        sizes="24vw"
                        className="absolute right-0 bottom-0 w-[21%] !rounded-[0.9rem] !border-[3px]"
                      />
                    </div>
                    <span className="flex items-center justify-between gap-4">
                      <span
                        className={`font-display text-[1.4rem] font-bold leading-[1.1] tracking-[-0.04em] transition duration-300 lg:text-[clamp(1.2rem,1.7vw,1.5rem)] ${
                          on ? "" : "lg:text-white/50"
                        }`}
                      >
                        {site.brand}
                      </span>
                      <OutArrow
                        className={`size-4 shrink-0 transition duration-300 ${
                          on
                            ? "text-white/50 lg:text-[#e91825]"
                            : "text-white/50 lg:opacity-0"
                        }`}
                      />
                    </span>
                    <span
                      className={`mt-1.5 block text-[14px] leading-6 lg:mt-0.5 lg:text-[13px] lg:leading-5 transition duration-300 ${
                        on ? "text-white/65" : "text-white/65 lg:text-white/45"
                      }`}
                    >
                      {site.note}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div aria-hidden className="relative hidden pr-8 pb-12 lg:col-span-7 lg:block">
            <div className="grid">
              {featuredSites.map((site, i) => (
                <div
                  key={site.slug}
                  className={`relative transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [grid-area:1/1] ${
                    i === active
                      ? "translate-y-0 opacity-100"
                      : "translate-y-4 opacity-0"
                  }`}
                >
                  <BrowserFrame site={site} sizes="(max-width: 1279px) 56vw, 720px" />
                  <PhoneFrame
                    site={site}
                    sizes="170px"
                    className="absolute -right-8 -bottom-12 w-[22%]"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <Link
          href="/siteler"
          className="mt-12 flex min-h-[3.25rem] items-center justify-center gap-2 rounded-full border border-white/20 px-6 text-[13px] font-semibold active:border-[#e91825] md:hidden"
        >
          Tüm siteler ({total})
          <OutArrow className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
