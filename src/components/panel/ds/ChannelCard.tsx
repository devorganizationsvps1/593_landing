import Link from "next/link";
import type { ChannelView } from "@/lib/panel/presentation";
import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";
import { GoogleAdsMark, MetaMark } from "./BrandMarks";
import { EmptyState } from "./EmptyState";
import { MetricCell } from "./MetricCell";

/**
 * Meta / Google provider kartı — simetrik metrik seti (lead veya ecom).
 */
export function ChannelCard({
  channel,
  currency,
  href,
}: {
  channel: ChannelView;
  currency: string;
  href?: string;
}) {
  const unknown = channel.status === "unknown";
  const isMeta = channel.id === "meta";
  const accent = isMeta ? "var(--panel-meta)" : "var(--panel-google)";
  const leadMode = !channel.showRevenue;
  const googleLeadMode = !isMeta && leadMode;

  return (
    <section
      className="rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel"
      style={{ borderTopWidth: 3, borderTopColor: accent }}
    >
      <header className="flex flex-wrap items-start gap-3 border-b border-panel-border px-5 py-4 sm:px-6">
        <div className="mr-auto flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-panel-md bg-panel-surface-muted">
            {isMeta ? (
              <MetaMark className="size-5" />
            ) : (
              <GoogleAdsMark className="size-5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium" style={{ color: accent }}>
              {channel.label}
            </p>
            <h3 className="mt-0.5 text-base font-semibold tracking-tight text-panel-fg">
              {channel.sectionTitle}
            </h3>
          </div>
        </div>
      </header>

      <div className="px-5 py-5 sm:px-6">
        {channel.reasons.length > 0 ? (
          <ul className="mb-4 space-y-1 rounded-panel-md bg-panel-surface-muted px-3 py-2 text-xs leading-5 text-panel-fg-secondary">
            {channel.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}

        {unknown ? (
          <EmptyState
            variant="empty"
            title="Veri hazırlanıyor"
            description="Bağlantı tamamlanınca bu kanalın rakamları burada görünecek."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <MetricCell
              kind="money"
              label="Harcama"
              metricKey="spend"
              value={formatTry(channel.spend, currency)}
              delta={channel.spendDelta}
              goodDirection="neutral"
            />
            <MetricCell
              kind="count"
              label={googleLeadMode ? "Dönüşüm" : leadMode ? "Lead" : "Dönüşüm"}
              metricKey="conversions"
              value={
                leadMode
                  ? formatLead(channel.conv)
                  : formatNumber(channel.conv, 0)
              }
              delta={channel.convDelta}
              goodDirection="up"
              hint={
                googleLeadMode
                  ? "Randevu sayfası ziyaretleri ve arama dahil."
                  : undefined
              }
            />
            {googleLeadMode ? (
              <div className="rounded-panel-md border border-panel-border/80 bg-panel-surface px-3.5 py-3 shadow-panel">
                <p className="text-xs font-medium text-panel-fg-secondary">
                  Birim maliyet
                </p>
                <p className="mt-1.5 text-sm leading-5 text-panel-fg-secondary">
                  Google dönüşümleri Meta lead&apos;leriyle aynı şekilde
                  sayılmıyor.
                </p>
              </div>
            ) : (
              <MetricCell
                kind="money"
                label={channel.costPerResultLabel}
                metricKey={
                  channel.costPerResultLabel.includes("Lead") ? "cpl" : "cpa"
                }
                value={
                  channel.costPerResult != null
                    ? formatTry(channel.costPerResult, currency)
                    : null
                }
                goodDirection="down"
              />
            )}
            <MetricCell
              kind="count"
              label="Tıklama"
              metricKey="clicks"
              value={formatNumber(channel.clicks)}
              goodDirection="up"
            />
            <MetricCell
              kind="count"
              label="Gösterim"
              metricKey="impressions"
              value={formatNumber(channel.impr)}
              goodDirection="neutral"
            />
            <MetricCell
              kind="rate"
              label="Tıklama oranı"
              metricKey="ctr"
              value={`${formatNumber(channel.ctr, 2)}%`}
              goodDirection="up"
            />
            {channel.showRevenue && channel.convValue != null ? (
              <MetricCell
                kind="money"
                label="Gelir"
                metricKey="revenue"
                value={formatTry(channel.convValue, currency)}
                goodDirection="up"
              />
            ) : null}
            {channel.showRoas && channel.roas != null ? (
              <MetricCell
                kind="multiplier"
                label="Getiri"
                metricKey="roas"
                value={`${formatNumber(channel.roas, 2)}x`}
                goodDirection="up"
              />
            ) : null}
          </div>
        )}

        {href && href !== "#" ? (
          <div className="mt-5 flex justify-end">
            <Link
              href={href}
              className="text-xs font-medium text-panel-fg-secondary transition hover:text-panel-fg"
            >
              {channel.short} detay →
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
