import Link from "next/link";
import CursorDot from "./CursorDot";
import SiteHeader from "./SiteHeader";
import SiteFooter from "./SiteFooter";
import MobileActionDock from "./MobileActionDock";
import OutArrow from "./OutArrow";
import { BrowserFrame, PhoneFrame } from "./SiteFrame";
import { builtSites } from "@/data/builtSites";

export default function SitesPage() {
  return (
    <main className="min-h-screen bg-[#141111] text-[#f4f1ea]">
      <CursorDot />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(233,24,37,0.12),transparent_42%)]"
      />
      <SiteHeader />

      <section className="page-x relative mx-auto max-w-7xl pt-10 pb-12 sm:pt-20 lg:pt-24 lg:pb-16">
        <h1 className="max-w-3xl font-display text-[clamp(2.4rem,7vw,5rem)] font-bold leading-[0.92] tracking-[-0.06em]">
          Yaptığımız siteler
        </h1>
        <p className="mt-5 max-w-xl text-[15px] leading-7 text-white/60 sm:text-base">
          Mağazadan kliniğe, kafeden imalatçıya. Hepsi yayında; her
          birinin sayfasında neyi nasıl kurduğumuzu anlattık.
        </p>
      </section>

      <section className="page-x relative mx-auto max-w-7xl pb-20 lg:pb-28">
        <ul className="grid gap-x-8 gap-y-14 md:grid-cols-2 lg:gap-x-12 lg:gap-y-20">
          {builtSites.map((site, i) => (
            <li
              key={site.slug}
              /* Odd count: the first one opens the page at full width. */
              className={i === 0 ? "md:col-span-2" : ""}
            >
              <Link href={`/siteler/${site.slug}`} className="group block">
                <div className="relative pr-5 pb-6 sm:pr-7 sm:pb-8">
                  <BrowserFrame
                    site={site}
                    eager={i === 0}
                    sizes={
                      i === 0
                        ? "(max-width: 1279px) 94vw, 1200px"
                        : "(max-width: 767px) 94vw, (max-width: 1279px) 46vw, 580px"
                    }
                    className="transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:border-white/30"
                  />
                  <PhoneFrame
                    site={site}
                    sizes={i === 0 ? "(max-width: 767px) 22vw, 210px" : "(max-width: 767px) 22vw, 130px"}
                    className={`absolute right-0 bottom-0 transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-2 ${
                      i === 0
                        ? "w-[21%] max-md:!rounded-[0.9rem] max-md:!border-[3px] md:w-[17%]"
                        : "w-[21%] !rounded-[0.9rem] !border-[3px]"
                    }`}
                  />
                </div>
                <div className="mt-4 flex items-start justify-between gap-6">
                  <div>
                    <h2 className="font-display text-[clamp(1.4rem,2.4vw,1.9rem)] font-bold leading-[1.1] tracking-[-0.04em]">
                      {site.brand}
                    </h2>
                    <p className="mt-1.5 text-[14px] leading-6 text-white/60 sm:text-[15px]">
                      {site.note}
                    </p>
                  </div>
                  <OutArrow className="mt-2 size-4 shrink-0 text-white/50 transition duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#e91825]" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <SiteFooter />
      <MobileActionDock />
    </main>
  );
}
