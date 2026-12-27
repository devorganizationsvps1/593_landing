"use client";

import { useState } from "react";
import { Download, Eye, Heart, Images, TrendingUp, UserPlus } from "lucide-react";
import { MetricsCard, Notice, type Metric } from "@/components/panel/brand/BrandUi";
import { btnSecondary, chipClass } from "@/components/panel/ds/buttons";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { formatNumber } from "@/lib/panel/format";
import { FORMAT_LABEL, formatLift, type ScoredPost } from "@/lib/social-insights/analyze";
import { monthLabel, monthReport, reportMonths } from "@/lib/social-insights/reports";
import type { InsightAccount, InsightPlatform } from "@/lib/social-insights/types";
import { Cover, PostLink, compactTr, dateTr } from "./parts";

function RankedPosts({ title, posts, platform }: { title: string; posts: ScoredPost[]; platform: InsightPlatform }) {
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-bold tracking-tight text-panel-fg">{title}</h3>
      <ul className="divide-y divide-panel-border rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
        {posts.map((p) => (
          <li key={p.id} className="flex items-center gap-4 p-4">
            <PostLink post={p} platform={platform} className={`block w-16 shrink-0 overflow-hidden rounded-lg ${p.format === "video" ? "aspect-video" : "aspect-[4/5]"}`}><Cover post={p} /></PostLink>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold leading-snug text-panel-fg">{p.title}</p>
              <p className="mt-0.5 text-xs text-panel-fg-secondary">{FORMAT_LABEL[p.format]} · {dateTr(p.publishedAt)}</p>
              <p className="text-xs text-panel-fg-secondary">{p.views != null ? `${compactTr(p.views)} izlenme · ` : ""}{compactTr(p.likes)} beğeni · {compactTr(p.comments)} yorum</p>
            </div>
            <p className="shrink-0 text-right text-xs text-panel-fg-secondary">Normalin<strong className="block text-base font-bold tabular-nums text-panel-fg">{formatLift(p.lift!)} katı</strong></p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Seçilen ayın özeti; `reportUrl` verilirse PDF indirilebilir (örnek hesapta yok). */
export default function Monthly({ account, scored, now, reportUrl }: { account: InsightAccount; scored: ScoredPost[]; now: number; reportUrl?: string }) {
  const months = reportMonths(scored, now);
  const [month, setMonth] = useState(months[0]!);
  const r = monthReport(account, scored, month, now);
  const yt = account.platform === "youtube";
  const { current: c, previous: p } = r;
  const int = (v: number | null) => (v == null ? null : formatNumber(Math.round(v)));
  const delta = (cur: number | null, prev: number | null | undefined) => (cur == null || prev == null || prev <= 0 ? null : deltaPct(cur, prev));
  const metrics: Metric[] = [
    { icon: <UserPlus className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: yt ? "Kazanılan abone" : "Kazanılan takipçi", value: int(c.followerGain), delta: c.gainComplete && p?.gainComplete ? delta(c.followerGain, p.followerGain) : null, hint: c.followerGain != null && !c.gainComplete ? "Günlük kayıt eksik" : undefined },
    { icon: <Images className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: "Paylaşım", value: int(c.posts), delta: delta(c.posts, p?.posts), neutral: true },
    ...(c.views != null ? [{ icon: <Eye className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: "Görüntüleme", value: int(c.views), delta: delta(c.views, p?.views) }] : []),
    { icon: <Heart className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: yt ? "Video başına görüntüleme" : "Gönderi başına etkileşim", value: int(c.medianScore), delta: delta(c.medianScore, p?.medianScore) },
    { icon: <TrendingUp className="size-5 text-[var(--ads-accent)]" aria-hidden />, label: "Tutan içerik", value: `${c.winners} / ${c.posts}` },
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Ay">
          {months.map((m) => <button key={m} type="button" aria-pressed={m === month} onClick={() => setMonth(m)} className={chipClass(m === month)}>{monthLabel(m)}</button>)}
        </div>
        {reportUrl ? <a href={`${reportUrl}&month=${month}`} className={btnSecondary}><Download className="size-4" aria-hidden /> PDF indir</a> : null}
      </div>
      <MetricsCard main={metrics} />
      <p className="text-xs text-panel-fg-secondary">
        {!p ? "Önceki ayın gönderileri eksik olduğu için kıyas gösterilmiyor." : r.partial ? "Ay sürüyor; değişim, önceki ayın aynı günlerine göredir." : "Değişim, önceki aya göredir."}
      </p>
      {r.best.length ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <RankedPosts title="En iyi gönderiler" posts={r.best} platform={account.platform} />
          {r.worst.length ? <RankedPosts title="En az ilgi görenler" posts={r.worst} platform={account.platform} /> : null}
        </div>
      ) : <Notice>Bu ayda sıralanacak gönderi henüz yok.</Notice>}
    </div>
  );
}
