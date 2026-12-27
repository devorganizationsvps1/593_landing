import Link from "next/link";
import { toolChip } from "@/components/panel/ds/buttons";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { SocialIcon } from "@/components/panel/ds/social-icons";
import { periodPosts, periodStats, scorePosts } from "@/lib/social-insights/analyze";
import { idleDays, postingRhythm } from "@/lib/social-insights/reports";
import type { InsightBrand } from "@/lib/social-insights/types";
import AccountList from "./AccountList";
import { Cover, LiftBadge, PostLink, platformStyle } from "./parts";

const DAYS = 30;

/** Ajans girişi: en çok tutanlar ve hesap listesi (son 30 gün). */
export default function InsightsHome({ brands, unconnected, now }: { brands: InsightBrand[]; unconnected: Array<{ slug: string; name: string }>; now: number }) {
  const rows = brands.flatMap((b) => b.accounts.map((a) => {
    const scored = scorePosts(a.platform, a.posts, now);
    const best = periodPosts(scored, DAYS, now).filter((p) => p.winner).sort((x, y) => y.lift! - x.lift!)[0];
    return { b, a, scored, best, cur: periodStats(a, scored, DAYS, now), prev: periodStats(a, scored, DAYS, now, 1), href: `/hesap-analizleri/${b.slug}?platform=${a.platform}` };
  }));
  const delta = (cur: number | null, prev: number | null) => (cur != null && prev != null && prev > 0 ? deltaPct(cur, prev) : null);
  const top = rows.filter((r) => r.best).sort((x, y) => y.best!.lift! - x.best!.lift!).slice(0, 6);
  return (
    <div className="space-y-8">
      <div className="hidden lg:block">
        <h2 className="text-[28px] font-bold leading-tight tracking-tight text-panel-fg">Hesap analizleri</h2>
        <p className="text-sm text-panel-fg-secondary">Tüm markaların Instagram ve YouTube hesapları, son {DAYS} gün</p>
      </div>
      {top.length ? (
        <section className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-panel-fg">Her hesabın en çok tutanı</h3>
          <ul className="flex snap-x gap-4 overflow-x-auto pb-2">
            {top.map(({ b, a, best, href }) => (
              <li key={href} className="w-40 shrink-0 snap-start sm:w-48" style={platformStyle(a.platform)}>
                <PostLink post={best!} platform={a.platform} className="relative block aspect-[4/5] overflow-hidden rounded-xl"><Cover post={best!} /><span className="absolute left-2 top-2"><LiftBadge post={best!} /></span></PostLink>
                <Link href={href} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-panel-fg hover:underline"><SocialIcon platform={a.platform} brand className="size-4" />{b.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="space-y-3">
        <h3 className="text-lg font-bold tracking-tight text-panel-fg">Hesaplar</h3>
        <AccountList
          rows={rows.map(({ b, a, scored, cur, prev, href }) => ({
            href, brand: b.name, platform: a.platform, name: a.name, username: a.username, pictureUrl: a.pictureUrl, brandImage: a.brandImage, followers: a.followers,
            gain: cur.followerGain, gainDelta: cur.followerGain != null && prev.followerGain != null && cur.dailyComplete && prev.dailyComplete ? deltaPct(cur.followerGain, prev.followerGain) : null, median: cur.medianScore, medianDelta: delta(cur.medianScore, prev.medianScore), idleDays: idleDays(a.posts, now), silent: postingRhythm(scored, now).silent,
            growth: cur.followerGain != null && a.followers != null && a.followers > cur.followerGain ? (cur.followerGain / (a.followers - cur.followerGain)) * 100 : null, winners: cur.winners, posts: cur.posts,
            problem: a.syncedAt == null ? (a.error ? "Veri alınamadı" : "Henüz okunmadı") : now - Date.parse(a.syncedAt) > 2 * 86_400_000 ? "Veri güncel değil" : null,
          }))}
        />
        <p className="text-xs text-panel-fg-secondary">“Video başına” ortanca görüntülemedir; “gönderi başına” ortanca beğeni ve yorum toplamıdır. Oklar önceki 30 güne göre değişimdir.</p>
      </section>
      {unconnected.length ? (
        <section className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-panel-fg">Hesabı bağlı olmayan markalar</h3>
          <ul className="flex flex-wrap gap-2">
            {unconnected.map((b) => <li key={b.slug}><Link href={`/brands/${b.slug}`} className={toolChip()}>{b.name}</Link></li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
