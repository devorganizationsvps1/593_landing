"use client";

import { Notice } from "@/components/panel/brand/BrandUi";
import { BarList, CompareBarChart } from "@/components/panel/ds/viz";
import { dailyWindow } from "@/lib/social-insights/analyze";
import type { InsightAccount } from "@/lib/social-insights/types";

const label = (ymd: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(ymd));

/** Instagram erişimi nereden geliyor, takipçiler kim. */
export default function Reach({ account, days }: { account: InsightAccount; days: number }) {
  const d = account.instagram!;
  const now = dailyWindow(account.daily, "reach", days);
  const prev = dailyWindow(account.daily, "reach", days, 1);
  const reached = d.reachBy.reduce((n, x) => n + x.value, 0);
  const others = d.reachBy.find((x) => x.name === "Takip etmeyenler")?.value;
  const people = d.ages.length || d.genders.length || d.cities.length;
  const bars = "var(--ads-accent)";
  return (
    <div className="space-y-6">
      {reached && others != null ? (
        <p className="text-lg font-bold tracking-tight text-panel-fg">
          Son 30 günde erişilen hesapların <span className="tabular-nums text-[var(--ads-accent)]">%{Math.round((others / reached) * 100)}</span> kadarı takipçi değil
        </p>
      ) : null}
      {now.some((x) => x.reach != null) ? (
        <div className="grid">
          <CompareBarChart title="Günlük erişim" format="count" variant="light" color={bars} data={now.map((x, i) => ({ label: label(x.date), current: x.reach ?? 0, previous: prev[i]?.reach ?? null }))} />
        </div>
      ) : null}
      {d.reachBy.length || d.contentReach.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {d.reachBy.length ? <BarList title="Kime ulaştı? (kişi, son 30 gün)" data={d.reachBy} color={bars} /> : null}
          {d.contentReach.length ? <BarList title="Neyle ulaştı? (kişi, son 30 gün)" data={d.contentReach} color={bars} /> : null}
        </div>
      ) : null}
      <p className="text-xs text-panel-fg-secondary">Aynı kişi farklı günlerde ve farklı içeriklerde yeniden sayılır; bu yüzden günler ve satırlar toplanmaz. Instagram verileri iki güne kadar gecikebilir.</p>
      <h3 className="text-lg font-bold tracking-tight text-panel-fg">Takipçiler kim?</h3>
      {people ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {d.ages.length ? <BarList title="Yaş (%)" data={d.ages} keepOrder initial={8} color={bars} /> : null}
          {d.genders.length ? <BarList title="Cinsiyet (%)" data={d.genders} color={bars} /> : null}
          {d.cities.length ? <BarList title="Şehir (%, ilk 45 şehir içinde)" data={d.cities} initial={8} color={bars} /> : null}
        </div>
      ) : <Notice>Kitle bilgisi henüz yok. Instagram bunu 100 takipçinin altındaki hesaplarda vermez.</Notice>}
    </div>
  );
}
