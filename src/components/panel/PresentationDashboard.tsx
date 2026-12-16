import type { ReactNode } from "react";
import { ChannelCard } from "@/components/panel/ds";
import {
  CompareBarChart,
  CompareTrendChart,
  StatTile,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { GOOGLE_COLOR, META_COLOR, deltaPct } from "@/components/panel/ds/chart-theme";
import { PeriodSummary } from "@/components/panel/PeriodSummary";
import type { PresentationModel, SeriesPoint } from "@/lib/panel/presentation";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import {
  costPerLead,
  displayCampaignName,
  metaLeads,
} from "@/lib/panel/metrics/lead";
import { rangeEndsToday } from "@/lib/panel/period";

/** Bu dönem / önceki dönem kovalarını aynı sırada eşler. */
export function comparePoints(
  current: SeriesPoint[],
  previous: SeriesPoint[],
  key: keyof Omit<SeriesPoint, "label">,
): ComparePoint[] {
  return current.map((p, i) => ({
    label: p.label,
    current: p[key],
    previous: previous[i] ? previous[i]![key] : null,
  }));
}

export function seriesValues(
  points: SeriesPoint[],
  key: keyof Omit<SeriesPoint, "label">,
): number[] {
  return points.map((p) => p[key]);
}

/**
 * Marka genel bakış — açık tema, dönem özeti, kanal kartları.
 */
export default function PresentationDashboard({
  model,
  budget,
  compare = true,
  periodEndYmd,
}: {
  model: PresentationModel;
  budget?: ReactNode;
  /** false → önceki dönem sparkline / delta gizlenir */
  compare?: boolean;
  /** Yarım gün çizimi için aralık bitişi (YYYY-MM-DD). */
  periodEndYmd?: string;
}) {
  const isLead = model.tenantType !== "ecommerce";
  const cur = model.currency;
  const s = model.series;
  const ps = compare ? model.prevSeries : [];
  const bothUnknown =
    model.google.status === "unknown" && model.meta.status === "unknown";
  const partialToday = periodEndYmd ? rangeEndsToday(periodEndYmd) : false;

  const spendDelta = compare
    ? deltaPct(model.totalSpend, model.prev.spend)
    : null;
  const convDelta =
    compare && model.convComparable
      ? deltaPct(model.totalConv, model.prev.conv)
      : null;
  const metaCpl =
    isLead && model.meta.status !== "unknown"
      ? costPerLead(model.meta.spend, model.meta.conv)
      : null;
  const cpl = isLead
    ? metaCpl
    : model.totalConv > 0
      ? model.totalSpend / model.totalConv
      : null;
  const prevMetaCpl =
    isLead && model.meta.prevConv > 0
      ? costPerLead(model.meta.prevSpend, model.meta.prevConv)
      : null;
  const prevCpl = isLead
    ? prevMetaCpl
    : model.prev.conv > 0
      ? model.prev.spend / model.prev.conv
      : null;
  const cplDelta =
    compare && cpl != null && prevCpl != null ? deltaPct(cpl, prevCpl) : null;
  const ctr = model.totalImpr > 0 ? (model.totalClicks / model.totalImpr) * 100 : 0;

  const resultLabel = isLead ? "Lead" : "Satış";

  const campaignTable = [...model.meta.campaigns, ...model.google.campaigns]
    .filter((c) => {
      if (c.spend <= 0) return false;
      if (c.effectiveStatus) return c.effectiveStatus === "ACTIVE";
      return true;
    })
    .map((c) => {
      const isMetaCamp = model.meta.campaigns.some(
        (m) => (m.campaignId ?? m.campaign) === (c.campaignId ?? c.campaign),
      );
      const leads = isMetaCamp
        ? metaLeads({
            messages: c.messages,
            formLeads: c.formLeads,
            conv: c.conv,
          })
        : c.conv;
      return {
        key: c.campaignId ?? c.campaign,
        name: c.campaign,
        display: displayCampaignName(c.campaign),
        spend: c.spend,
        leads,
        cpl: costPerLead(c.spend, leads),
        channel: isMetaCamp ? "Meta" : "Google",
      };
    })
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 8);

  const channelSpend = [
    {
      key: "meta" as const,
      name: "Meta",
      value: model.meta.status === "unknown" ? 0 : model.meta.spend,
      color: META_COLOR,
    },
    {
      key: "google" as const,
      name: "Google",
      value: model.google.status === "unknown" ? 0 : model.google.spend,
      color: GOOGLE_COLOR,
    },
  ].filter((c) => c.value > 0);
  const channelTotal = channelSpend.reduce((s, c) => s + c.value, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-panel-fg sm:text-3xl">
            {model.brand}
          </h1>
          <p className="mt-1 text-sm text-panel-fg-secondary">
            {model.periodLabel}
          </p>
        </div>
      </div>

      <PeriodSummary
        periodLabel={model.periodLabel}
        currency={cur}
        spend={model.totalSpend}
        spendDelta={spendDelta}
        results={model.totalConv}
        resultsDelta={convDelta}
        resultLabel={resultLabel}
        costPerResult={cpl}
        costDelta={cplDelta}
        leadMode={isLead}
        unknown={bothUnknown}
        detail={
          isLead && model.leadParts
            ? `${formatLead(model.leadParts.metaLead)} Meta + ${formatLead(model.leadParts.googleQualified)} Google nitelikli.`
            : null
        }
        bestCampaign={
          campaignTable[0]
            ? { name: campaignTable[0].display, leads: campaignTable[0].leads }
            : undefined
        }
      />

      {model.healthReasons.length > 0 && model.health !== "ok" ? (
        <ul className="space-y-1 rounded-panel-md border border-panel-warn/30 bg-panel-warn-bg px-4 py-3 text-sm text-panel-fg">
          {model.healthReasons.map((r) => (
            <li key={r}>• {r}</li>
          ))}
        </ul>
      ) : null}

      <div className="grid items-stretch gap-4 lg:grid-cols-5">
        <div className="h-full lg:col-span-3">
          <CompareTrendChart
            title="Toplam harcama trendi"
            data={comparePoints(s, ps, "spend")}
            format="money"
            currency={cur}
            total={bothUnknown ? null : model.totalSpend}
            delta={spendDelta}
            neutral
            lastIsPartial={partialToday}
            variant="light"
          />
        </div>
        <div className="h-full lg:col-span-2">
          <section className="flex h-full min-h-[12rem] flex-col rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
            <h3 className="text-sm font-semibold text-panel-fg">
              Bütçe dağılımı
            </h3>
            {channelSpend.length === 0 ? (
              <p className="mt-6 text-sm text-panel-fg-secondary">
                Bu dönem için harcama yok.
              </p>
            ) : (
              <>
                <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-panel-surface-muted">
                  {channelSpend.map((c) => (
                    <div
                      key={c.key}
                      style={{
                        width: `${channelTotal > 0 ? (c.value / channelTotal) * 100 : 0}%`,
                        minWidth: 4,
                        background: c.color,
                      }}
                    />
                  ))}
                </div>
                <ul className="mt-3 space-y-1.5 text-sm tabular-nums">
                  {channelSpend.map((c) => (
                    <li
                      key={c.key}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="inline-flex items-center gap-2 text-panel-fg-secondary">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ background: c.color }}
                        />
                        {c.name}
                      </span>
                      <span className="font-semibold text-panel-fg">
                        {formatTry(c.value, cur)}
                        <span className="ml-2 font-normal text-panel-fg-secondary">
                          %
                          {channelTotal > 0
                            ? formatNumber((c.value / channelTotal) * 100, 1)
                            : "0"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </div>

      <div className="grid items-stretch gap-4 sm:grid-cols-3">
        <StatTile
          size="lg"
          label="Toplam harcama"
          value={bothUnknown ? null : formatTry(model.totalSpend, cur)}
          delta={spendDelta}
          neutral
        />
        <StatTile
          size="lg"
          label={`Toplam ${resultLabel.toLowerCase()}`}
          value={
            bothUnknown
              ? null
              : isLead
                ? formatLead(model.totalConv)
                : formatNumber(model.totalConv, 0)
          }
          delta={convDelta}
        />
        <StatTile
          size="lg"
          label={isLead ? "Meta lead maliyeti" : "Satış maliyeti"}
          value={bothUnknown ? null : cpl != null ? formatTry(cpl, cur) : "—"}
          delta={cplDelta}
          invert
          hint={
            isLead
              ? "Meta lead’e göre (mesaj + form). Google birim maliyeti ayrı sayılır."
              : undefined
          }
        />
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-panel-md border border-panel-border bg-panel-border sm:grid-cols-3">
        {(
          [
            [
              "Tıklama",
              bothUnknown ? "—" : formatNumber(model.totalClicks),
            ],
            [
              "Gösterim",
              bothUnknown ? "—" : formatNumber(model.totalImpr),
            ],
            isLead || model.totalRevenue == null
              ? ["Tıklama oranı", bothUnknown ? "—" : formatRate(ctr)]
              : ["Toplam gelir", formatTry(model.totalRevenue, cur)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="bg-panel-surface px-4 py-3">
            <dt className="text-xs text-panel-fg-secondary">{k}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-panel-fg">
              {v}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid items-stretch gap-4 lg:grid-cols-5">
        <div className="h-full lg:col-span-3">
          <CompareBarChart
            title={`Günlük ${resultLabel.toLowerCase()}`}
            data={comparePoints(s, ps, "conv")}
            format="count"
            total={
              bothUnknown || (isLead && !model.convComparable)
                ? null
                : model.totalConv
            }
            delta={convDelta}
            lastIsPartial={partialToday}
            variant="light"
            height={240}
          />
          {isLead && model.googlePageVisits > 0 ? (
            <p className="mt-2 text-xs text-panel-fg-secondary">
              Toplam lead sayfa ziyaretini içermez (
              {formatLead(model.googlePageVisits)} ziyaret). Günlük çubuklar
              platform kaydındaki dönüşümdür.
            </p>
          ) : null}
        </div>
        <div className="h-full lg:col-span-2">
          <section className="flex h-full min-h-[12rem] flex-col rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
            <h3 className="text-sm font-semibold text-panel-fg">
              {isLead ? "Dönüşüm türleri" : "Satış kaynağı"}
            </h3>
            {model.conversionMix.length === 0 ? (
              <p className="mt-6 text-sm text-panel-fg-secondary">
                Bu dönem için kırılım yok.
              </p>
            ) : (
              <ul className="mt-4 space-y-2 text-sm">
                {isLead && model.googlePageVisits > 0 ? (
                  <li className="text-xs text-panel-fg-secondary">
                    Sayfa ziyareti ({formatLead(model.googlePageVisits)}) lead
                    değildir.
                  </li>
                ) : null}
                {model.conversionMix.map((m) => (
                  <li
                    key={m.name}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="inline-flex items-center gap-2 text-panel-fg-secondary">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ background: m.fill }}
                      />
                      {m.name}
                    </span>
                    <span className="font-semibold tabular-nums text-panel-fg">
                      {formatLead(m.value)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChannelCard
          channel={model.meta}
          currency={cur}
          href="/meta"
          compare={compare}
        />
        <ChannelCard
          channel={model.google}
          currency={cur}
          href="/google"
          compare={compare}
        />
      </div>

      <div
        className={`grid gap-4 ${budget && campaignTable.length > 0 ? "lg:grid-cols-2" : ""}`}
      >
        {campaignTable.length > 0 ? (
          <section className="rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
            <h3 className="text-sm font-semibold text-panel-fg">
              Kampanyalar
            </h3>
            <p className="mt-1 text-xs text-panel-fg-secondary">
              Harcama, talep ve birim maliyet birlikte
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-panel-border text-xs text-panel-fg-secondary">
                    <th className="py-2 pr-3 font-medium">Kampanya</th>
                    <th className="py-2 pr-3 text-right font-medium">Harcama</th>
                    <th className="py-2 pr-3 text-right font-medium">
                      {isLead ? "Lead" : "Satış"}
                    </th>
                    <th className="py-2 text-right font-medium">Maliyet</th>
                  </tr>
                </thead>
                <tbody>
                  {campaignTable.map((r) => (
                    <tr key={r.key} className="border-t border-panel-border/70">
                      <td className="max-w-[14rem] truncate py-2 pr-3 font-medium text-panel-fg">
                        <span title={r.name}>{r.display || r.name}</span>
                        <span className="ml-1.5 text-xs font-normal text-panel-fg-secondary">
                          {r.channel}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {formatTry(r.spend, cur)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {formatLead(r.leads)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {r.channel === "Google" && isLead
                          ? "—"
                          : r.cpl != null
                            ? formatTry(r.cpl, cur)
                            : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
        {budget}
      </div>
    </div>
  );
}
