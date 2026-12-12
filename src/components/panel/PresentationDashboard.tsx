import type { ReactNode } from "react";
import { ChannelCard, StatusBadge } from "@/components/panel/ds";
import {
  CompareBarChart,
  CompareTrendChart,
  DonutChart,
  LabeledBarChart,
  StatTile,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { GOOGLE_COLOR, META_COLOR, deltaPct } from "@/components/panel/ds/chart-theme";
import { PeriodSummary } from "@/components/panel/PeriodSummary";
import type { PresentationModel, SeriesPoint } from "@/lib/panel/presentation";
import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";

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
 * Marka sunumu — açık tema, KPI sparkline + önceki dönem, dönem özeti.
 */
export default function PresentationDashboard({
  model,
  budget,
  compare = true,
}: {
  model: PresentationModel;
  budget?: ReactNode;
  /** false → önceki dönem sparkline / delta gizlenir */
  compare?: boolean;
}) {
  const isLead = model.tenantType !== "ecommerce";
  const cur = model.currency;
  const s = model.series;
  const ps = compare ? model.prevSeries : [];
  const bothUnknown =
    model.google.status === "unknown" && model.meta.status === "unknown";

  const spendDelta = compare
    ? deltaPct(model.totalSpend, model.prev.spend)
    : null;
  const convDelta = compare ? deltaPct(model.totalConv, model.prev.conv) : null;
  const cpl = model.totalConv > 0 ? model.totalSpend / model.totalConv : null;
  const prevCpl = model.prev.conv > 0 ? model.prev.spend / model.prev.conv : null;
  const cplDelta =
    compare && cpl != null && prevCpl != null ? deltaPct(cpl, prevCpl) : null;
  const ctr = model.totalImpr > 0 ? (model.totalClicks / model.totalImpr) * 100 : 0;
  const prevCtr = model.prev.impr > 0 ? (model.prev.clicks / model.prev.impr) * 100 : 0;
  const revenueDelta =
    compare && model.totalRevenue != null && model.prev.revenue != null
      ? deltaPct(model.totalRevenue, model.prev.revenue)
      : null;

  const resultLabel = isLead ? "Lead" : "Satış";
  const campaignRows = [...model.google.campaigns, ...model.meta.campaigns]
    .filter((c) => {
      if (c.spend <= 0) return false;
      // effectiveStatus varsa yalnızca ACTIVE; yoksa harcaması olan kalır (Google).
      if (c.effectiveStatus) return c.effectiveStatus === "ACTIVE";
      return true;
    })
    .map((c) => ({ name: c.campaign, value: Math.round(c.spend) }));

  const cplSeries = s.map((p) => (p.conv > 0 ? p.spend / p.conv : 0));
  const prevCplSeries = ps.map((p) => (p.conv > 0 ? p.spend / p.conv : 0));
  const ctrSeries = s.map((p) => (p.impr > 0 ? (p.clicks / p.impr) * 100 : 0));
  const prevCtrSeries = ps.map((p) =>
    p.impr > 0 ? (p.clicks / p.impr) * 100 : 0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-panel-accent">
            Marka sunumu · {model.typeLabel}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-panel-fg sm:text-2xl">
            {model.brand}
          </h2>
          <p className="mt-1 text-sm text-panel-fg-secondary">
            Meta + Google Ads · {model.periodLabel}
          </p>
        </div>
        <StatusBadge status={model.health} reasons={model.healthReasons} />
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
            invert
            variant="light"
          />
        </div>
        <div className="h-full lg:col-span-2">
          <DonutChart
            title="Bütçe dağılımı"
            data={[
              {
                name: "Meta",
                value: model.meta.status === "unknown" ? 0 : model.meta.spend,
                color: META_COLOR,
              },
              {
                name: "Google Ads",
                value:
                  model.google.status === "unknown" ? 0 : model.google.spend,
                color: GOOGLE_COLOR,
              },
            ]}
            centerLabel="Harcama"
            format="money"
            currency={cur}
            variant="light"
          />
        </div>
      </div>

      <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatTile
          label="Toplam harcama"
          value={bothUnknown ? null : formatTry(model.totalSpend, cur)}
          delta={spendDelta}
          invert
          values={seriesValues(s, "spend")}
          prevValues={compare ? seriesValues(ps, "spend") : undefined}
          tipFormat="money"
        />
        <StatTile
          label={`Toplam ${resultLabel.toLowerCase()}`}
          value={
            bothUnknown
              ? null
              : isLead
                ? formatLead(model.totalConv)
                : formatNumber(model.totalConv, 0)
          }
          delta={convDelta}
          values={seriesValues(s, "conv")}
          prevValues={compare ? seriesValues(ps, "conv") : undefined}
          tipFormat="count"
        />
        <StatTile
          label={isLead ? "Lead maliyeti" : "Satış maliyeti"}
          value={bothUnknown ? null : cpl != null ? formatTry(cpl, cur) : "—"}
          delta={cplDelta}
          invert
          values={cplSeries}
          prevValues={compare ? prevCplSeries : undefined}
          tipFormat="money"
        />
        <StatTile
          label="Tıklama"
          value={bothUnknown ? null : formatNumber(model.totalClicks)}
          delta={
            compare ? deltaPct(model.totalClicks, model.prev.clicks) : null
          }
          values={seriesValues(s, "clicks")}
          prevValues={compare ? seriesValues(ps, "clicks") : undefined}
        />
        <StatTile
          label="Gösterim"
          value={bothUnknown ? null : formatNumber(model.totalImpr)}
          delta={compare ? deltaPct(model.totalImpr, model.prev.impr) : null}
          values={seriesValues(s, "impr")}
          prevValues={compare ? seriesValues(ps, "impr") : undefined}
        />
        {isLead || model.totalRevenue == null ? (
          <StatTile
            label="Tıklama oranı"
            value={bothUnknown ? null : `${formatNumber(ctr, 2)}%`}
            delta={compare ? deltaPct(ctr, prevCtr) : null}
            values={ctrSeries}
            prevValues={compare ? prevCtrSeries : undefined}
            tipFormat="rate"
          />
        ) : (
          <StatTile
            label="Toplam gelir"
            value={formatTry(model.totalRevenue, cur)}
            delta={revenueDelta}
            values={seriesValues(s, "convValue")}
            prevValues={
              compare ? seriesValues(ps, "convValue") : undefined
            }
            tipFormat="money"
          />
        )}
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-5">
        <div className="h-full lg:col-span-3">
          <CompareBarChart
            title={`Günlük ${resultLabel.toLowerCase()}`}
            data={comparePoints(s, ps, "conv")}
            format="count"
            total={bothUnknown ? null : model.totalConv}
            delta={convDelta}
            variant="light"
            height={240}
          />
        </div>
        <div className="h-full lg:col-span-2">
          <DonutChart
            title={isLead ? "Dönüşüm türleri" : "Satış kaynağı"}
            data={
              isLead
                ? model.conversionMix.map((m) => ({
                    name: m.name,
                    value: m.value,
                  }))
                : [
                    { name: "Meta", value: model.meta.conv, color: META_COLOR },
                    {
                      name: "Google Ads",
                      value: model.google.conv,
                      color: GOOGLE_COLOR,
                    },
                  ]
            }
            centerLabel={resultLabel}
            format="count"
            variant="light"
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChannelCard channel={model.meta} currency={cur} href="/meta" />
        <ChannelCard channel={model.google} currency={cur} href="/google" />
      </div>

      <div
        className={`grid gap-4 ${budget && campaignRows.length > 1 ? "lg:grid-cols-2" : ""}`}
      >
        {campaignRows.length > 1 ? (
          <LabeledBarChart
            title="Kampanyalara göre harcama"
            data={campaignRows}
            format="money"
            currency={cur}
            layout="horizontal"
            variant="light"
            color="#1c2057"
            max={8}
          />
        ) : null}
        {budget}
      </div>
    </div>
  );
}
