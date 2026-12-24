import Link from "next/link";
import type { ChannelView } from "@/lib/panel/presentation";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import { GoogleAdsMark, MetaMark } from "./BrandMarks";
import { ChevronRight } from "lucide-react";
import { DeltaPill } from "@/components/panel/brand/parts";
import { MetricHelpTooltip } from "./MetricHelpTooltip";

/**
 * Meta / Google provider kartı — simetrik metrik seti (lead veya ecom).
 */
export function ChannelCard({
  channel,
  currency,
  href,
  compare = true,
}: {
  channel: ChannelView;
  currency: string;
  href?: string;
  /** false → değişim yüzdesi gizlenir */
  compare?: boolean;
}) {
  const unknown = channel.status === "unknown";
  const isMeta = channel.id === "meta";
  const leadMode = !channel.showRevenue;
  const googleLeadMode = !isMeta && leadMode;

  const rows: Array<{ label: string; value: string; metricKey: string; delta?: number | null; neutral?: boolean }> = [
    { label: "Harcama", metricKey: "spend", value: formatTry(channel.spend, currency), delta: channel.spendDelta, neutral: true },
    {
      label: leadMode && !googleLeadMode ? "Lead" : "Dönüşüm",
      metricKey: "conversions",
      value: leadMode ? formatLead(channel.conv) : formatNumber(channel.conv, 0),
      delta: channel.convDelta,
    },
    {
      label: channel.costPerResultLabel,
      metricKey: channel.costPerResultLabel.includes("Lead") ? "cpl" : "cpa",
      value: channel.costPerResult != null ? formatTry(channel.costPerResult, currency) : "—",
    },
    { label: "Tıklama", metricKey: "clicks", value: formatNumber(channel.clicks) },
    { label: "Gösterim", metricKey: "impressions", value: formatNumber(channel.impr) },
    { label: "Tıklama oranı", metricKey: "ctr", value: formatRate(channel.ctr) },
  ];
  if (channel.showRevenue && channel.convValue != null) {
    rows.push({ label: "Gelir", metricKey: "revenue", value: formatTry(channel.convValue, currency) });
  }
  if (channel.showRoas && channel.roas != null) {
    rows.push({ label: "Getiri", metricKey: "roas", value: `${formatNumber(channel.roas, 2)}x` });
  }

  return (
    <section className="flex flex-col rounded-2xl border border-panel-border bg-panel-surface p-5 shadow-panel">
      <header className="flex items-center gap-3">
        {isMeta ? (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]" aria-hidden>
            <MetaMark className="size-7 [&>path]:fill-white" />
          </span>
        ) : (
          <GoogleAdsMark className="size-10 shrink-0" />
        )}
        <h3 className="mr-auto text-base font-bold tracking-tight text-panel-fg">{channel.label}</h3>
        {href && href !== "#" ? (
          <Link href={href} className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-zinc-100 px-3 text-[13px] font-semibold text-panel-fg transition hover:bg-zinc-200/70">
            Ayrıntılar
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </header>

      {channel.reasons.length > 0 ? (
        <ul className="mt-3 space-y-1 rounded-panel-md bg-panel-surface-muted px-3 py-2 text-xs leading-5 text-panel-fg-secondary">
          {channel.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}

      {unknown ? (
        <p className="py-6 text-sm text-panel-fg-secondary">
          Veri hazırlanıyor. Bağlantı tamamlanınca bu kanalın rakamları burada görünecek.
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {rows.map((m, i) => (
              <div
                key={m.label}
                className={`rounded-xl px-4 py-3 ${i === 0 ? (isMeta ? "bg-[#F4EFFE]" : "bg-[#EDF4FF]") : "bg-zinc-50"}`}
              >
                <dt className="flex items-center gap-1 text-[13px] text-zinc-600">
                  {m.label}
                  <MetricHelpTooltip metricKey={m.metricKey} label={m.label} />
                </dt>
                <dd
                  className={`mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-bold tabular-nums text-panel-fg ${i < 3 ? "text-xl tracking-tight" : "text-base"}`}
                >
                  {m.value}
                  {compare ? <DeltaPill value={m.delta} neutral={m.neutral} /> : null}
                </dd>
              </div>
            ))}
          </dl>
          {googleLeadMode ? (
            <p className="mt-4 text-xs text-panel-fg-secondary">
              {channel.costPerResult == null ? "Bu dönemde dönüşüm yok. " : ""}
              Dönüşüm: telefon, form ve arama. Sayfa ziyareti hariç.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
