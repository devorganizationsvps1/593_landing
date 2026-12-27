"use client";

import { BarList, CompareBarChart } from "@/components/panel/ds/viz";
import { Notice } from "@/components/panel/brand/BrandUi";
import { MIN_GROUP, dailyWindow, formatLift, topFindings, type PatternKind, type Patterns, type ScoredPost } from "@/lib/social-insights/analyze";
import { captionLengths, videoLengths } from "@/lib/social-insights/reports";
import type { InsightAccount } from "@/lib/social-insights/types";
import { PostingRhythm, TimeMap } from "./Rhythm";

const SENTENCE: Record<PatternKind, (n: string) => string> = {
  format: (n) => `${n} daha çok ilgi görüyor`,
  weekday: (n) => `${n} paylaşımları daha iyi`,
  slot: (n) => `${n} saatleri daha iyi`,
};
const TITLE: Record<PatternKind, string> = { format: "İçerik türü", weekday: "Gün", slot: "Saat" };

export default function Analysis({ account, scored, patterns, days, now: today }: { account: InsightAccount; scored: ScoredPost[]; patterns: Patterns; days: number; now: number }) {
  // YouTube açıklaması izleyiciye kapalı durur; uzunluğu ilgiyi anlatmaz.
  const lengths = [
    { title: "Video süresi", rows: videoLengths(scored) },
    { title: "Açıklama uzunluğu", rows: account.platform === "youtube" ? [] : captionLengths(scored) },
  ].filter((l) => l.rows.length > 1);
  const findings = topFindings(patterns).slice(0, 3);
  const at = (key: "followers" | "views", offset = 0) => dailyWindow(account.daily, key, days, offset);
  const yt = account.platform === "youtube";
  const label = (ymd: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(ymd));
  const series = (key: "followers" | "views") => {
    const prev = at(key, 1);
    return at(key).map((d, i) => ({ label: label(d.date), current: d[key] ?? 0, previous: prev[i]?.[key] ?? null }));
  };
  const sum = (key: "followers" | "views") => at(key).reduce((n, d) => n + (d[key] ?? 0), 0);
  const growth = at("followers").some((d) => d.followers != null);
  return (
    <div className="space-y-6">
      {findings.length ? (
        <section className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-panel-fg">Bu hesapta ne tutuyor?</h3>
          <ul className="divide-y divide-panel-border rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
            {findings.map((f) => (
              <li key={f.kind} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4">
                <span className="text-base font-semibold text-panel-fg">{SENTENCE[f.kind](f.name)}</span>
                <span className="text-sm text-panel-fg-secondary">Normalin <strong className="font-bold tabular-nums text-[var(--ads-accent)]">{formatLift(f.ratio)} katı</strong>, {f.count} içerikte</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <Notice>Belirgin bir fark yaratan tür veya zaman henüz yok.</Notice>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.keys(TITLE) as PatternKind[]).filter((k) => patterns[k].length).map((k) => (
          <BarList key={k} title={TITLE[k]} format="multiplier" color="var(--ads-accent)" data={patterns[k].map((r) => ({ name: `${r.name} · ${r.count} içerik`, value: r.ratio }))} />
        ))}
        {lengths.map((l) => (
          <BarList key={l.title} title={l.title} format="multiplier" color="var(--ads-accent)" keepOrder data={l.rows.map((r) => ({ name: `${r.name} · ${r.count} içerik`, value: r.ratio }))} />
        ))}
      </div>
      <p className="text-xs text-panel-fg-secondary">
        1x, hesabın normalidir. Kıyas son 90 güne dayanır ve {MIN_GROUP} içerikten az gruplar gösterilmez. Bu farklar bir ilişkiyi gösterir, tek başına neden sayılmaz.
      </p>
      <TimeMap scored={scored} />
      <PostingRhythm scored={scored} now={today} />
      {growth || at("views").some((d) => d.views != null) ? (
      <div className={`grid gap-4 ${yt ? "lg:grid-cols-2" : ""}`}>
        <CompareBarChart title={yt ? "Günlük yeni abone" : "Günlük yeni takipçi"} data={series("followers")} total={sum("followers")} format="count" variant="light" color="var(--ads-accent)" />
        {yt ? <CompareBarChart title="Günlük görüntüleme" data={series("views")} total={sum("views")} format="count" variant="light" color="var(--ads-accent)" /> : null}
      </div>
      ) : <Notice>{yt ? "Günlük abone ve görüntülenme verisi henüz yok." : "Günlük takipçi artışı ilk iki günün kaydından sonra görünür."}</Notice>}
      {account.audience.length || account.traffic.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          <BarList title="İzleyici yaşı (%)" data={account.audience} keepOrder color="var(--ads-accent)" />
          <BarList title="İzleyici nereden geliyor? (%)" data={account.traffic} color="var(--ads-accent)" />
        </div>
      ) : null}
    </div>
  );
}
