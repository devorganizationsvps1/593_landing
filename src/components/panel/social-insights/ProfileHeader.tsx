import { ExternalLink } from "lucide-react";
import { btnSecondary } from "@/components/panel/ds/buttons";
import { formatNumber } from "@/lib/panel/format";
import type { InsightAccount } from "@/lib/social-insights/types";
import { Avatar, Count, compactTr } from "./parts";

const count = (v: number | null) => (v == null ? "—" : formatNumber(v));

function OpenLink({ url, children }: { url: string | null; children: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={btnSecondary}>
      {children} <ExternalLink className="size-4" aria-hidden />
    </a>
  );
}

export function InstagramHeader({ a }: { a: InsightAccount }) {
  const counts = (
    <>
      <Count value={count(a.postCount)} label="gönderi" />
      <Count value={count(a.followers)} label="takipçi" />
      {a.following != null ? <Count value={count(a.following)} label="takip" /> : null}
    </>
  );
  return (
    <header className="space-y-4">
      <div className="flex items-center gap-5 sm:gap-12 sm:px-6">
        <Avatar name={a.name} src={a.pictureUrl} platform="instagram" className="size-20 sm:size-36" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 className="min-w-0 truncate text-xl text-panel-fg">{a.username}</h2>
            <OpenLink url={a.url}>{"Instagram'da aç"}</OpenLink>
          </div>
          <div className="hidden gap-8 sm:flex">{counts}</div>
          <div className="text-sm leading-snug text-panel-fg">
            <p className="font-semibold">{a.name}</p>
            <p className="whitespace-pre-line">{a.bio}</p>
          </div>
        </div>
      </div>
      <div className="flex justify-around border-y border-panel-border py-3 sm:hidden">{counts}</div>
    </header>
  );
}

export function YoutubeHeader({ a }: { a: InsightAccount }) {
  return (
    <header className="space-y-5">
      <div className="flex h-20 items-center overflow-hidden rounded-2xl bg-[#2B3A35] px-6 sm:h-36 sm:px-10" aria-hidden>
        <span className="truncate py-1 text-2xl font-semibold leading-normal tracking-tight text-[#F2EBDD]/90 sm:text-5xl sm:leading-normal">{a.name}</span>
      </div>
      <div className="flex items-center gap-4 sm:gap-6">
        <Avatar name={a.name} src={a.pictureUrl} platform="youtube" className="size-18 sm:size-32" />
        <div className="min-w-0 space-y-1.5">
          <h2 className="text-2xl font-bold tracking-tight text-panel-fg sm:text-4xl">{a.name}</h2>
          <p className="text-sm text-panel-fg-secondary">
            <span className="font-medium text-panel-fg">@{a.username}</span> · {a.followers == null ? "abone sayısı gizli" : `${compactTr(a.followers)} abone`}{a.postCount == null ? "" : ` · ${formatNumber(a.postCount)} video`}
          </p>
          <p className="line-clamp-3 whitespace-pre-line text-sm text-panel-fg-secondary">{a.bio}</p>
          <OpenLink url={a.url}>{"YouTube'da aç"}</OpenLink>
        </div>
      </div>
    </header>
  );
}
