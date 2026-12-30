import Link from "next/link";
import CursorDot from "./CursorDot";
import SiteHeader from "./SiteHeader";
import SiteFooter from "./SiteFooter";
import MobileActionDock from "./MobileActionDock";
import OutArrow from "./OutArrow";
import { BrowserFrame, PhoneFrame } from "./SiteFrame";
import { builtSites, type BuiltSite } from "@/data/builtSites";

export default function SiteDetailPage({ site }: { site: BuiltSite }) {
  const at = builtSites.findIndex((item) => item.slug === site.slug);
  const next = builtSites[(at + 1) % builtSites.length];

  return (
    <main className="min-h-screen bg-[#141111] text-[#f4f1ea]">
      <CursorDot />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(233,24,37,0.14),transparent_45%)]"
      />
      <SiteHeader />

      <section className="page-x relative mx-auto max-w-7xl pt-6 sm:pt-12 lg:pt-16">
        <Link
          href="/siteler"
          className="inline-flex min-h-11 items-center gap-2 text-[14px] text-white/60 transition hover:text-[#f4f1ea]"
        >
          <span aria-hidden>←</span> Tüm siteler
        </Link>

        <h1 className="mt-4 max-w-5xl font-display text-[clamp(2.2rem,6.4vw,5rem)] font-bold leading-[0.95] tracking-[-0.055em]">
          {site.brand}
        </h1>

        <div className="mt-7 grid gap-8 lg:mt-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <p className="max-w-2xl text-[17px] leading-8 text-white/75 sm:text-[19px]">
              {site.lead}
            </p>
            <a
              href={site.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex min-h-[3.25rem] items-center gap-2.5 rounded-full bg-[#f4f1ea] px-7 text-[14px] font-semibold text-[#141111] transition duration-300 hover:bg-[#e91825] hover:text-white"
            >
              Siteyi ziyaret et
              <OutArrow className="size-3.5" />
            </a>
          </div>
          <dl className="grid content-start gap-5 text-[15px] leading-7 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1 lg:border-l lg:border-white/12 lg:pl-10">
            <div>
              <dt className="text-white/50">Alan</dt>
              <dd>{site.category}</dd>
            </div>
            <div>
              <dt className="text-white/50">Yaptıklarımız</dt>
              <dd>{site.scope.join(", ")}</dd>
            </div>
          </dl>
        </div>

        <div className="relative mt-12 pr-5 pb-8 sm:pr-10 sm:pb-14 lg:mt-16">
          <BrowserFrame site={site} eager sizes="(max-width: 1279px) 94vw, 1180px" />
          <PhoneFrame
            site={site}
            sizes="(max-width: 767px) 24vw, 220px"
            className="absolute right-0 bottom-0 w-[23%] max-md:!rounded-[0.95rem] max-md:!border-[3px] md:w-[18%]"
          />
        </div>
      </section>

      <section className="page-x relative mx-auto grid max-w-7xl gap-8 py-20 lg:grid-cols-12 lg:gap-12 lg:py-28">
        <h2 className="font-display text-[clamp(1.8rem,3.6vw,2.8rem)] font-bold leading-[1] tracking-[-0.05em] lg:col-span-4">
          Neyi nasıl kurduk
        </h2>
        <ul className="border-t border-white/12 lg:col-span-8">
          {site.highlights.map((item) => (
            <li
              key={item.title}
              className="grid gap-2 border-b border-white/12 py-7 sm:grid-cols-2 sm:gap-8"
            >
              <h3 className="font-display text-[1.2rem] font-bold leading-snug tracking-[-0.03em]">
                {item.title}
              </h3>
              <p className="text-[15px] leading-7 text-white/65">{item.desc}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="page-x relative mx-auto max-w-7xl pb-20 lg:pb-28">
        <h2 className="sr-only">İç sayfalar</h2>
        <ul className="grid gap-8 md:grid-cols-2">
          {site.gallery.map((caption, i) => (
            <li key={caption}>
              <BrowserFrame
                site={site}
                shot={i === 0 ? 2 : 3}
                alt={`${site.brand}: ${caption}`}
                sizes="(max-width: 767px) 94vw, 600px"
              />
              <p className="mt-3 text-[14px] text-white/60">{caption}</p>
            </li>
          ))}
        </ul>
      </section>

      <Link
        href={`/siteler/${next.slug}`}
        className="group relative block border-t border-white/12"
      >
        <span className="page-x mx-auto flex max-w-7xl items-center justify-between gap-8 py-12 lg:py-16">
          <span>
            <span className="block text-[14px] text-white/60">Sıradaki site</span>
            <span className="mt-2 block font-display text-[clamp(1.7rem,4.4vw,3.4rem)] font-bold leading-[1] tracking-[-0.05em] transition duration-300 group-hover:text-[#e91825]">
              {next.brand}
            </span>
          </span>
          <OutArrow className="size-6 shrink-0 text-white/50 transition duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-[#e91825] sm:size-8" />
        </span>
      </Link>

      <SiteFooter />
      <MobileActionDock />
    </main>
  );
}
