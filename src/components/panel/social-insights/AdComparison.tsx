"use client";

import { Notice } from "@/components/panel/brand/BrandUi";
import { formatNumber, formatTry } from "@/lib/panel/format";
import { formatLift, type ScoredPost } from "@/lib/social-insights/analyze";
import { compareAds, type AdGroup } from "@/lib/social-insights/reports";
import type { InsightPlatform } from "@/lib/social-insights/types";
import { AdBadge, Cover, PostLink } from "./parts";

const pct = (v: number | null) => (v == null ? "—" : `%${formatNumber(v, 2)}`);

/** Organikte tutan gönderiler reklamda da daha iyi mi? */
export default function AdComparison({ scored, platform }: { scored: ScoredPost[]; platform: InsightPlatform }) {
  const r = compareAds(scored);
  if (!r.posts.length) return <p className="py-10 text-center text-sm text-panel-fg-secondary">Reklamda harcaması olan gönderi yok.</p>;
  const currency = r.posts[0]!.ad!.currency;
  const cost = (v: number | null) => (v == null ? "—" : new Intl.NumberFormat("tr-TR", { style: "currency", currency, maximumFractionDigits: 2 }).format(v));
  const rows: Array<[string, (g: AdGroup) => string]> = [
    ["Harcama", (g) => formatTry(g.spend, currency)],
    ["Tıklama oranı", (g) => pct(g.ctr)],
    ["Tıklama maliyeti", (g) => cost(g.cpc)],
    ["Dönüşüm", (g) => formatNumber(g.conversions)],
    ["Dönüşüm maliyeti", (g) => cost(g.cpa)],
  ];
  const ratio = r.comparable && r.winners.ctr && r.others.ctr ? r.winners.ctr / r.others.ctr : null;
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-lg font-bold tracking-tight text-panel-fg">Organikte tutanlar reklamda da iyi mi?</h3>
        {ratio == null ? (
          <Notice>Kıyas için iki grupta da en az 3 gönderi gerekiyor. Şu an {r.winners.posts} tutan, {r.others.posts} diğer gönderi reklama çıkmış.</Notice>
        ) : (
          <p className="text-base text-panel-fg">
            {ratio >= 1.1 ? "Evet: tutan gönderilerin tıklama oranı diğerlerinin " : ratio <= 0.9 ? "Hayır: tutan gönderilerin tıklama oranı diğerlerinin " : "Belirgin fark yok: tutan gönderilerin tıklama oranı diğerlerinin "}
            <strong className="font-bold tabular-nums text-[var(--ads-accent)]">{formatLift(ratio)} katı</strong>.
          </p>
        )}
        <div className="overflow-x-auto rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-panel-border text-right text-xs text-panel-fg-secondary">
                <th scope="col" className="px-4 py-3 text-left font-medium sm:px-5">Reklam sonucu</th>
                <th scope="col" className="px-4 py-3 font-medium sm:px-5">Tutanlar ({r.winners.posts})</th>
                <th scope="col" className="px-4 py-3 font-medium sm:px-5">Diğerleri ({r.others.posts})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-panel-border">
              {rows.map(([label, value]) => (
                <tr key={label} className="text-right tabular-nums">
                  <th scope="row" className="px-4 py-3 text-left font-normal text-panel-fg-secondary sm:px-5">{label}</th>
                  <td className="px-4 py-3 font-semibold text-panel-fg sm:px-5">{value(r.winners)}</td>
                  <td className="px-4 py-3 text-panel-fg sm:px-5">{value(r.others)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-panel-fg-secondary">Hedefleme, bütçe ve reklam amacı da sonucu etkiler; fark tek başına içerikten kaynaklanmayabilir. Henüz değerlendirilmeyen yeni gönderiler kıyasa girmez.</p>
      </section>
      <section className="space-y-3">
        <h3 className="text-lg font-bold tracking-tight text-panel-fg">Reklama çıkan gönderiler</h3>
        <ul className="divide-y divide-panel-border rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
          {r.posts.map((p) => (
            <li key={p.id} className="flex items-center gap-4 p-4">
              <PostLink post={p} platform={platform} className="block aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg"><Cover post={p} /></PostLink>
              <div className="grid min-w-0 flex-1 gap-x-6 gap-y-2 md:grid-cols-[1.6fr_2fr] md:items-center">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-panel-fg">{p.title}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-panel-fg-secondary"><span className="rounded-full border border-panel-border"><AdBadge post={p} /></span>{p.lift == null ? "Organik: yeni" : `Organik: ${formatLift(p.lift)}x`}</p>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  {([["Harcama", formatTry(p.ad!.spend, currency)], ["Tıklama oranı", pct(p.ad!.impressions ? (p.ad!.clicks / p.ad!.impressions) * 100 : null)], ["Tıklama maliyeti", cost(p.ad!.clicks ? p.ad!.spend / p.ad!.clicks : null)], ["Dönüşüm", formatNumber(p.ad!.conversions)]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-panel-fg-secondary">{k}</dt><dd className="font-semibold tabular-nums text-panel-fg">{v}</dd></div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
