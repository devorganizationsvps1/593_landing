"use client";

import { useMemo, useState } from "react";
import { Eye, Heart, Link2, MessagesSquare, Percent, Radio, TrendingUp, UserPlus, Users } from "lucide-react";
import { MetricsCard, Notice, type Metric } from "@/components/panel/brand/BrandUi";
import SectionTabs, { type SectionTab } from "@/components/panel/brand/SectionTabs";
import { chipClass, toolChip } from "@/components/panel/ds/buttons";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { SocialIcon } from "@/components/panel/ds/social-icons";
import { formatNumber } from "@/lib/panel/format";
import { WINNER_LIFT, findPatterns, formatLift, periodPosts, periodStats, scorePosts } from "@/lib/social-insights/analyze";
import type { IgPeriod, InsightAccount, InsightPlatform } from "@/lib/social-insights/types";
import AdComparison from "./AdComparison";
import Analysis from "./Analysis";
import Monthly from "./Monthly";
import PostCards from "./PostCards";
import Reach from "./Reach";
import RefreshButton from "./RefreshButton";
import { InstagramHeader, YoutubeHeader } from "./ProfileHeader";
import { dateTr, platformStyle, timeTr } from "./parts";

const PERIODS = [30, 90] as const;
const LABEL: Record<InsightPlatform, string> = { instagram: "Instagram", youtube: "YouTube" };

type AdFilter = "all" | "ads" | "candidates";

function AccountView({ account, now, refreshSlug, reportUrl, staff }: { account: InsightAccount; now: number; refreshSlug?: string; reportUrl?: string; staff: boolean }) {
  const [adFilter, setAdFilter] = useState<AdFilter>("all");
  const [days, setDays] = useState<number>(90);
  const yt = account.platform === "youtube";
  const scored = useMemo(() => scorePosts(account.platform, account.posts, now), [account, now]);
  const patterns = useMemo(() => findPatterns(scored), [scored]);
  // Az paylaşan hesapta son 90 günün öncesine uzanan gönderiler de gösterilir.
  const posts = days === 90 ? scored : periodPosts(scored, days, now);
  const older = posts.length - periodPosts(posts, days, now).length;
  const winners = posts.filter((p) => p.winner).sort((a, b) => b.lift! - a.lift!);
  const cur = periodStats(account, scored, days, now, 0, posts);
  // İçerik geçmişi 90 gün; önceki dönem ancak 30 günlük seçimde tam.
  const prev = days === 30 ? periodStats(account, scored, days, now, 1) : null;
  const prevDaily = periodStats(account, scored, days, now, 1);
  const gainDelta = cur.dailyComplete && prevDaily.dailyComplete ? deltaPct(cur.followerGain!, prevDaily.followerGain!) : null;
  // "Reklama alınmadı" listesi yalnız ajansta.
  const adFilters: Array<[AdFilter, string, typeof posts]> = [
    ["all", "Tümü", posts],
    ["ads", "Reklama alınanlar", posts.filter((p) => p.ad)],
    ...(staff ? [["candidates", "Tuttu, reklama alınmadı", winners.filter((p) => !p.ad)] as [AdFilter, string, typeof posts]] : []),
  ];
  const listed = adFilters.find(([key]) => key === adFilter)?.[2] ?? posts;
  const cards = { account, scored, patterns };
  const int = (v: number | null) => (v == null ? null : formatNumber(Math.round(v)));
  const main: Metric[] = [
    { icon: <UserPlus className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: yt ? "Kazanılan abone" : "Kazanılan takipçi", value: int(cur.followerGain), delta: gainDelta, hint: cur.followerGain != null && !cur.dailyComplete ? "Günlük kayıt yeni başladı" : cur.followerGain != null && account.grossFollowers ? "Ayrılanlar düşülmez" : undefined },
    ...(cur.views != null ? [{ icon: <Eye className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: "Görüntüleme", value: int(cur.views), delta: prevDaily.dailyComplete ? deltaPct(cur.views, prevDaily.views ?? 0) : null }] : []),
    { icon: yt ? <Eye className="size-5 text-[var(--ads-accent)]" aria-hidden /> : <Heart className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: yt ? "Video başına görüntüleme" : "Gönderi başına etkileşim", value: int(cur.medianScore), delta: prev?.medianScore && cur.medianScore != null ? deltaPct(cur.medianScore, prev.medianScore) : null, hint: yt ? "Ortanca" : "Beğeni + yorum, ortanca" },
    ...(yt ? [] : [{ icon: <Percent className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: "Etkileşim oranı", value: cur.engagementRate == null ? null : `%${formatLift(cur.engagementRate)}`, hint: "Takipçiye oranla" }]),
    { icon: <TrendingUp className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: "Tutan içerik", value: `${cur.winners} / ${cur.posts}`, hint: `Normalin en az ${formatLift(WINNER_LIFT)} katı` },
  ];
  // Erişim ve etkileşen hesap tekil kişidir; 30 günlük pencereler toplanamadığından 90 günde gösterilmez.
  const windows = account.instagram?.periods ?? [];
  const n = days / 30;
  const igSum = (key: keyof IgPeriod, offset: number) => {
    const v = windows.slice(offset, offset + n).map((w) => w[key]);
    return v.length === n && v.every((x) => x != null) ? v.reduce<number>((a, x) => a + x!, 0) : null;
  };
  const igMetric = (Icon: typeof Eye, label: string, key: keyof IgPeriod): Metric[] => {
    const value = igSum(key, 0);
    const before = igSum(key, n);
    return value == null ? [] : [{ icon: <Icon className="size-5 text-[var(--ads-accent)]" aria-hidden />, label, value: int(value), delta: before ? deltaPct(value, before) : null }];
  };
  const rest: Metric[] = [
    ...(days === 30 ? igMetric(Radio, "Erişilen hesap", "reach") : []),
    ...igMetric(Eye, "Görüntüleme", "views"),
    ...(days === 30 ? igMetric(Users, "Etkileşen hesap", "engaged") : []),
    ...igMetric(MessagesSquare, "Toplam etkileşim", "interactions"),
    ...igMetric(Link2, "Profil bağlantısı tıklaması", "linkTaps"),
  ];
  const empty = (text: string) => <p className="py-10 text-center text-sm text-panel-fg-secondary">{text}</p>;
  const tabs: SectionTab[] = [
    { id: "all", label: yt ? "Videolar" : "Gönderiler", count: posts.length, content: posts.length ? (
      <div className="space-y-4">
        {account.adsConnected ? (
          <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Reklam filtresi">
            {adFilters.map(([key, label, list]) => (
              <button key={key} type="button" aria-pressed={adFilter === key} onClick={() => setAdFilter(key)} className={toolChip(adFilter === key)}>
                {label} <span className="tabular-nums opacity-70">{list.length}</span>
              </button>
            ))}
          </div>
        ) : null}
        {older > 0 && adFilter === "all" ? <p className="text-xs text-panel-fg-secondary">Son 90 günde az paylaşım olduğu için {older} eski gönderi de dahil edildi.</p> : null}
        {listed.length ? <PostCards posts={listed} {...cards} /> : empty(adFilter === "ads" ? "Bu dönemde reklama alınan gönderi yok." : "Tutan her gönderi reklama alınmış.")}
      </div>
    ) : empty(account.syncedAt ? "Bu dönemde paylaşım yok." : "Hesap bağlı, veriler ilk güncellemede gelecek (her gün 09.00 ve 18.00).") },
    { id: "top", label: "Tutanlar", count: winners.length, content: winners.length ? <PostCards posts={winners} {...cards} /> : empty("Bu dönemde öne çıkan içerik yok.") },
    { id: "analysis", label: "Analiz", content: <Analysis account={account} scored={scored} patterns={patterns} days={days} now={now} /> },
    ...(account.instagram ? [{ id: "reach", label: "Erişim ve kitle", content: <Reach account={account} days={days} /> }] : []),
    ...(account.adsConnected ? [{ id: "ads", label: "Reklam", content: <AdComparison scored={scored} platform={account.platform} /> }] : []),
    { id: "month", label: "Aylık özet", content: <Monthly account={account} scored={scored} now={now} reportUrl={reportUrl && `${reportUrl}platform=${account.platform}`} /> },
  ];
  return (
    <div className="space-y-6" style={platformStyle(account.platform)}>
      {yt ? <YoutubeHeader a={account} /> : <InstagramHeader a={account} />}
      {staff && account.error ? <Notice>{account.syncedAt ? "Son güncellemede sorun oldu" : "Veri alınamadı"}: {account.error}</Notice> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="group" aria-label="Dönem">
          {PERIODS.map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={chipClass(days === d)}>Son {d} gün</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-panel-fg-secondary">
          {account.syncedAt ? <span>Son güncelleme: {dateTr(account.syncedAt)} {timeTr(account.syncedAt)}</span> : null}
          {refreshSlug ? <RefreshButton url={`/api/panel/social-insights/refresh?brand=${encodeURIComponent(refreshSlug)}`} label="Şimdi güncelle" busyLabel="Güncelleniyor" /> : null}
        </div>
      </div>
      <MetricsCard main={main} rest={rest} />
      <SectionTabs label={`${LABEL[account.platform]} bölümleri`} tabs={tabs} />
    </div>
  );
}

/** Bir markanın hesapları. `staff` ajans: hata metni ve "Tuttu, reklama alınmadı" listesi de görünür. */
export default function AccountInsights({ accounts, now, initial, refreshSlug, reportUrl, staff = false }: {
  accounts: InsightAccount[];
  now: number;
  initial?: string;
  /** Verilirse "Şimdi güncelle" çıkar (ajans). */
  refreshSlug?: string;
  /** Aylık PDF adresi, sorgu parametresi eklenebilir biçimde; örnek hesapta verilmez. */
  reportUrl?: string;
  staff?: boolean;
}) {
  const [platform, setPlatform] = useState<InsightPlatform | undefined>((accounts.find((a) => a.platform === initial) ?? accounts[0])?.platform);
  const account = accounts.find((a) => a.platform === platform);
  if (!account) return <p className="py-10 text-center text-sm text-panel-fg-secondary">Bu markaya bağlı Instagram veya YouTube hesabı yok.</p>;
  return (
    <div className="space-y-6">
      {accounts.length > 1 ? (
        <div className="flex gap-2" role="group" aria-label="Platform">
          {accounts.map((a) => (
            <button key={a.platform} type="button" aria-pressed={a.platform === platform} onClick={() => setPlatform(a.platform)} className={chipClass(a.platform === platform)}>
              <SocialIcon platform={a.platform} className="size-4" /> {LABEL[a.platform]}
            </button>
          ))}
        </div>
      ) : null}
      <AccountView key={account.platform} account={account} now={now} refreshSlug={refreshSlug} reportUrl={reportUrl} staff={staff} />
    </div>
  );
}
