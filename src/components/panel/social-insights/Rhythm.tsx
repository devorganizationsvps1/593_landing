"use client";

import { Notice } from "@/components/panel/brand/BrandUi";
import { CompareBarChart } from "@/components/panel/ds/viz";
import { formatLift, type ScoredPost } from "@/lib/social-insights/analyze";
import { SLOT_NAMES, postingRhythm, timeMap, type HeatCell } from "@/lib/social-insights/reports";

const dayMonth = (ymd: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(ymd));

/** Haftalık paylaşım sayısı ve sıklığın ilgiyle ilişkisi. */
export function PostingRhythm({ scored, now }: { scored: ScoredPost[]; now: number }) {
  const r = postingRhythm(scored, now);
  if (r.idleDays == null) return null;
  const last = r.idleDays === 0 ? "Bugün" : `${r.idleDays} gün önce`;
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-bold tracking-tight text-panel-fg">Paylaşım düzeni</h3>
      {r.silent ? <Notice tone="warn">{r.idleDays} gündür paylaşım yok.</Notice> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
        <CompareBarChart title="Haftalık paylaşım (son çubuk bu hafta)" data={r.weeks.map((w) => ({ label: dayMonth(w.start), current: w.count, previous: null }))} format="count" variant="light" color="var(--ads-accent)" />
        <dl className="divide-y divide-panel-border rounded-2xl border border-panel-border bg-panel-surface px-5 text-sm shadow-panel">
          <Row label="Haftada ortalama" value={r.perWeek == null ? "—" : `${formatLift(r.perWeek)} paylaşım`} />
          <Row label="Son paylaşım" value={last} />
          {r.busy ? (
            <>
              <Row label={`Haftada ${r.busy.from} ve üstü paylaşımda ilgi`} value={`${formatLift(r.busy.busy)}x`} />
              <Row label="Daha seyrek haftalarda ilgi" value={`${formatLift(r.busy.quiet)}x`} />
            </>
          ) : <div className="py-3 text-xs text-panel-fg-secondary">Sıklığın etkisini kıyaslamak için yeterli örnek yok.</div>}
        </dl>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-panel-fg-secondary">{label}</dt>
      <dd className="shrink-0 font-semibold tabular-nums text-panel-fg">{value}</dd>
    </div>
  );
}

/** Zemin yoğunluğu yalnız normalin üstünde artar; sayı her zaman yazılıdır. */
function cellStyle({ lift }: HeatCell) {
  if (lift == null) return undefined;
  const share = lift < 0.8 ? 0 : lift < 1.2 ? 12 : lift < 1.5 ? 28 : 100;
  return { background: `color-mix(in srgb, var(--ads-accent) ${share}%, white)`, color: share === 100 ? "white" : undefined };
}

export function TimeMap({ scored }: { scored: ScoredPost[] }) {
  const rows = timeMap(scored);
  if (!rows.some((r) => r.cells.some((c) => c.lift != null))) return null;
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-bold tracking-tight text-panel-fg">Hangi gün, hangi saat?</h3>
      <div className="relative overflow-x-auto rounded-2xl border border-panel-border bg-panel-surface p-3 shadow-panel sm:p-5">
        <table className="w-full min-w-[34rem] table-fixed border-separate border-spacing-1 text-center text-sm">
          <caption className="sr-only">Güne ve saate göre, normalin kaç katı ilgi görüldüğü</caption>
          <thead>
            <tr className="text-xs text-panel-fg-secondary">
              <th scope="col" className="w-24 text-left font-medium">Gün</th>
              {SLOT_NAMES.map((s) => <th key={s} scope="col" className="px-1 pb-1 font-medium leading-tight">{s}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.day}>
                <th scope="row" className="text-left text-xs font-medium text-panel-fg">{r.day}</th>
                {r.cells.map((c, i) => (
                  <td key={SLOT_NAMES[i]} style={cellStyle(c)} className={`h-11 rounded-lg ${c.lift == null ? "bg-zinc-50 text-zinc-500" : "border border-panel-border text-panel-fg"}`}>
                    {c.lift != null ? <strong className="block text-sm font-semibold leading-tight tabular-nums">{formatLift(c.lift)}x</strong> : null}
                    {c.count ? <span className="text-[11px] leading-tight">{c.count} içerik</span> : <span className="sr-only">Paylaşım yok</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-panel-fg-secondary">1x hesabın normalidir. Tek içerikli hücrede oran yazılmaz; az içerikli hücreleri kesin sonuç saymayın.</p>
    </section>
  );
}
