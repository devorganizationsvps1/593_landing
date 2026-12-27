"use client";

import type { ReactNode } from "react";
import CardSlider, { type Slide } from "@/components/panel/ds/CardSlider";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { FORMAT_LABEL, comparePost, engagementRate, formatLift, postTraits, weekdayOf, type PatternKind, type Patterns, type ScoredPost } from "@/lib/social-insights/analyze";
import type { InsightAccount } from "@/lib/social-insights/types";
import { AdBadge, Cover, LiftBadge, PostLink, compactTr, dateTr, durationTr, timeTr } from "./parts";

const TRAIT_LABEL: Record<PatternKind, string> = { format: "Tür", weekday: "Gün", slot: "Saat" };

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-zinc-500">{label}</dt>
      <dd className="truncate text-sm font-semibold tabular-nums text-zinc-900">{value}</dd>
    </div>
  );
}

const tone = (r: number) => (r >= 1.2 ? ["bg-emerald-500", "text-emerald-700"] : r >= 0.8 ? ["bg-amber-400", "text-amber-800"] : ["bg-red-500", "text-red-700"]);

/** Çubuğun ortası (çizgi) hesabın normali; iki kat ve üstü tam dolar. */
function RatioBar({ label, ratio }: { label: string; ratio: number | null }) {
  const [bar, text] = ratio == null ? ["", "text-zinc-400"] : tone(ratio);
  return (
    <div className="text-[11px]">
      <div className="flex items-baseline justify-between gap-2">
        <dt className="min-w-0 truncate text-zinc-600">{label}</dt>
        <dd className={`shrink-0 font-semibold tabular-nums ${text}`}>{ratio == null ? "Az örnek" : `${formatLift(ratio)}x`}</dd>
      </div>
      <div className="relative mt-0.5 h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min((ratio ?? 0) * 50, 100)}%` }} />
        <span className="absolute inset-y-0 left-1/2 w-px bg-zinc-500" />
      </div>
    </div>
  );
}

function PostCard({ post, scored, account, patterns, ratio }: Props & { post: ScoredPost; ratio: string }) {
  const cmp = comparePost(post, scored);
  const yt = account.platform === "youtube";
  // Instagram oranı takipçiye göredir; görüntülenme gelse de temel değişmez.
  const rate = engagementRate(yt ? post : { ...post, views: null }, account.followers);
  const note = (text: ReactNode) => <p className="text-[11px] leading-snug text-zinc-500">{text}</p>;
  const slides: Slide[] = [
    {
      title: "Etkileşim",
      body: (
        <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-zinc-50 px-2.5 py-2">
            {yt && post.views != null ? <Stat label="İzlenme" value={compactTr(post.views)} /> : null}
            <Stat label="Beğeni" value={compactTr(post.likes)} />
            <Stat label="Yorum" value={compactTr(post.comments)} />
            {post.saves != null ? <Stat label="Kaydetme" value={compactTr(post.saves)} /> : null}
            {post.shares != null ? <Stat label="Paylaşım" value={compactTr(post.shares)} /> : null}
            <Stat label="Etkileşim" value={rate == null ? "—" : `%${formatLift(rate)}`} />
            {!yt || post.views == null ? <Stat label="Normale" value={post.lift == null ? "—" : `${formatLift(post.lift)}x`} /> : null}
          </dl>
          {note(cmp ? <>{cmp.peers} {FORMAT_LABEL[post.format]} içinde <strong className="font-semibold text-zinc-800">{cmp.rank}. sırada</strong></> : post.score == null ? "Beğeni sayısı gizli, sıralamaya girmedi" : post.lift == null ? "Yeni paylaşıldı, sıralamaya girmedi" : "Sıralama için yeterli içerik yok")}
        </>
      ),
    },
    ...(post.reach != null ? [{
      title: "Erişim",
      body: (
        <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-zinc-50 px-2.5 py-2">
            <Stat label="Erişilen hesap" value={compactTr(post.reach)} />
            {post.views != null ? <Stat label="Görüntüleme" value={compactTr(post.views)} /> : null}
            {post.follows != null ? <Stat label="Yeni takipçi" value={compactTr(post.follows)} /> : null}
            {post.profileVisits != null ? <Stat label="Profil ziyareti" value={compactTr(post.profileVisits)} /> : null}
            {post.avgWatchSec != null ? <Stat label="Ort. izleme" value={`${formatLift(post.avgWatchSec)} sn`} /> : null}
            {post.skipRate != null ? <Stat label="İlk 3 sn'de geçen" value={`%${formatLift(post.skipRate)}`} /> : null}
          </dl>
          {account.followers ? note(`Erişim, takipçi sayısının ${formatLift(post.reach / account.followers)} katı`) : null}
        </>
      ),
    }] : []),
    ...(post.ad ? [{
      title: "Reklam",
      body: (
        <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-zinc-50 px-2.5 py-2">
            <Stat label="Harcama" value={formatTry(post.ad.spend, post.ad.currency)} />
            <Stat label="Gösterim" value={compactTr(post.ad.impressions)} />
            <Stat label="Tıklama" value={compactTr(post.ad.clicks)} />
            <Stat label="Dönüşüm" value={formatNumber(post.ad.conversions)} />
            {post.totalLikes != null && post.likes != null ? <Stat label="Toplam beğeni" value={compactTr(post.totalLikes)} /> : null}
            {post.totalComments != null ? <Stat label="Toplam yorum" value={compactTr(post.totalComments)} /> : null}
          </dl>
          {note(`${post.ad.ads} reklam${post.ad.from ? ` · ${post.ad.from === post.ad.to ? dateTr(post.ad.from) : `${dateTr(post.ad.from)} – ${dateTr(post.ad.to!)}`}` : " · henüz harcama yok"}`)}
        </>
      ),
    }] : []),
    ...(cmp ? [{
      title: "Normale göre",
      body: (
        <dl className="space-y-2">
          {cmp.views != null ? <RatioBar label={yt ? "İzlenme" : "Görüntüleme"} ratio={cmp.views} /> : null}
          <RatioBar label="Beğeni" ratio={cmp.likes} />
          <RatioBar label="Yorum" ratio={cmp.comments} />
          <div>{note(`Çizgi, bu hesaptaki ${FORMAT_LABEL[post.format]} ortancası`)}</div>
        </dl>
      ),
    }] : []),
    {
      title: "Neden?",
      body: <dl className="space-y-1.5">{postTraits(post, patterns).map((t) => <RatioBar key={t.kind} label={`${TRAIT_LABEL[t.kind]}: ${t.name}`} ratio={t.ratio} />)}</dl>,
    },
    {
      title: "Açıklama",
      body: (
        <>
          <p className="line-clamp-4 whitespace-pre-line text-[11px] leading-snug text-zinc-800">{post.caption.replace(/\n{2,}/g, "\n") || "Açıklama yazılmamış."}</p>
          {note(`${weekdayOf(post.publishedAt)}, ${timeTr(post.publishedAt)} · ${formatNumber(post.caption.length)} karakter`)}
        </>
      ),
    },
  ];
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <PostLink post={post} platform={account.platform} className={`relative block overflow-hidden ${ratio}`}>
        <Cover post={post} className={ratio === "aspect-video" ? "[&>span]:!p-[5cqw] [&>span]:!pt-[11cqw] [&>span]:!text-[max(13px,7cqw)]" : ""} />
        <span className="absolute inset-x-2 top-2 flex flex-wrap gap-1"><LiftBadge post={post} /><AdBadge post={post} /></span>
        <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
          {FORMAT_LABEL[post.format]}{post.durationSec ? ` ${durationTr(post.durationSec)}` : ""}
        </span>
      </PostLink>
      <div className="flex-1 space-y-2.5 p-2.5 sm:p-3">
        <div>
          <h4 className="truncate text-xs font-semibold text-zinc-900" title={post.title}>{post.title}</h4>
          <p className="text-[11px] text-zinc-500">{dateTr(post.publishedAt)}</p>
        </div>
        <CardSlider slides={slides} />
      </div>
    </article>
  );
}

type Props = {
  account: InsightAccount;
  /** Kıyas için hesabın tüm içerikleri. */
  scored: ScoredPost[];
  patterns: Patterns;
};

/** İçerik kartları: kapak platforma götürür, ayrıntılar altındaki bölümlerde. Video panelde oynamaz. */
export default function PostCards({ posts, ...rest }: Props & { posts: ScoredPost[] }) {
  const yt = rest.account.platform === "youtube";
  const groups = yt
    ? [
        { title: "Videolar", items: posts.filter((p) => p.format !== "short"), ratio: "aspect-video", grid: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" },
        { title: "Shorts", items: posts.filter((p) => p.format === "short"), ratio: "aspect-[4/5]", grid: "grid-cols-2 lg:grid-cols-4 xl:grid-cols-5" },
      ].filter((g) => g.items.length)
    : [{ title: "", items: posts, ratio: "aspect-[4/5]", grid: "grid-cols-2 lg:grid-cols-4 xl:grid-cols-5" }];
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.title} className="space-y-3">
          {g.title ? <h3 className="text-lg font-bold text-panel-fg">{g.title}</h3> : null}
          <ul className={`grid gap-2 sm:gap-3 ${g.grid}`}>
            {g.items.map((p) => <li key={p.id} className="min-w-0"><PostCard post={p} ratio={g.ratio} {...rest} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
