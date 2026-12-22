import Link from "next/link";
import type { ChannelView } from "@/lib/panel/presentation";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import { GoogleAdsMark, MetaMark } from "./BrandMarks";
import { DeltaBadge } from "./KPICard";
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
      label: googleLeadMode ? "Nitelikli dönüşüm" : leadMode ? "Lead" : "Dönüşüm",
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
    <section className="flex flex-col rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
      <header className="flex items-center gap-2.5">
        {isMeta ? <MetaMark className="size-5" /> : <GoogleAdsMark className="size-5" />}
        <h3 className="mr-auto text-sm font-semibold text-panel-fg">{channel.label}</h3>
        {href && href !== "#" ? (
          <Link href={href} className="text-xs font-semibold text-panel-fg-secondary hover:text-panel-fg hover:underline">
            Ayrıntılar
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
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            {rows.map((m, i) => (
              <div key={m.label}>
                <dt className="flex items-center gap-1 text-xs text-panel-fg-secondary">
                  {m.label}
                  <MetricHelpTooltip metricKey={m.metricKey} label={m.label} />
                </dt>
                <dd
                  className={`mt-0.5 flex flex-wrap items-center gap-2 font-semibold tabular-nums text-panel-fg ${i < 3 ? "text-xl tracking-tight" : "text-base"}`}
                >
                  {m.value}
                  {compare && m.delta != null && Number.isFinite(m.delta) ? (
                    <DeltaBadge value={m.delta} neutral={m.neutral} />
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          {googleLeadMode ? (
            <p className="mt-4 text-xs text-panel-fg-secondary">
              {channel.costPerResult == null ? "Bu dönemde nitelikli dönüşüm yok. " : ""}
              Nitelikli dönüşüm: telefon, form ve arama. Sayfa ziyareti hariç.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
