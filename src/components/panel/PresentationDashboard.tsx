import { Megaphone } from "lucide-react";
import { ChannelCard } from "@/components/panel/ds";
import { GoogleAdsMark, MetaMark } from "@/components/panel/ds/BrandMarks";
import { MetricsCard, Notice, PanelCard, type Metric } from "@/components/panel/brand/BrandUi";
import {
  CompareBarChart,
  CompareTrendChart,
  ShareChart,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { GOOGLE_COLOR, META_COLOR, deltaPct } from "@/components/panel/ds/chart-theme";
import type { PresentationModel, SeriesPoint } from "@/lib/panel/presentation";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import {
  costPerLead,
  displayCampaignName,
  metaLeads,
} from "@/lib/panel/metrics/lead";
import { rangeEndsToday } from "@/lib/panel/period";

/** Dönüşüm türü renkleri: Meta mor tonları, Google turuncu; listede olmayan ad sıradaki rengi alır. */
const MIX_COLOR: Record<string, string> = {
  "Meta mesaj": "#7C3AED",
  "Meta form": "#0891B2",
  "Google dönüşüm": GOOGLE_COLOR,
};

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

/**
 * Marka genel bakış: ana rakamlar → günlük grafikler → dağılım → kanallar → kampanyalar.
 */
export default function PresentationDashboard({
  model,
  compare = true,
  periodEndYmd,
}: {
  model: PresentationModel;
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
  const best = campaignTable[0];
  const main: Metric[] = [
    { label: "Toplam harcama", value: bothUnknown ? null : formatTry(model.totalSpend, cur), delta: spendDelta, neutral: true },
    {
      label: `Toplam ${resultLabel.toLowerCase()}`,
      value: bothUnknown ? null : isLead ? formatLead(model.totalConv) : formatNumber(model.totalConv, 0),
      delta: convDelta,
      hint: model.leadParts
        ? `${formatLead(model.leadParts.metaLead)} Meta, ${formatLead(model.leadParts.googleQualified)} Google`
        : undefined,
    },
    {
      label: isLead ? "Meta lead maliyeti" : "Satış maliyeti",
      value: bothUnknown || cpl == null ? null : formatTry(cpl, cur),
      delta: cplDelta,
      invert: true,
      hint: isLead ? "Mesaj + form. Google maliyeti ayrı sayılır." : undefined,
    },
  ];
  const rest: Metric[] = [
    { label: "Tıklama", value: bothUnknown ? null : formatNumber(model.totalClicks) },
    { label: "Gösterim", value: bothUnknown ? null : formatNumber(model.totalImpr) },
    isLead || model.totalRevenue == null
      ? { label: "Tıklama oranı", value: bothUnknown ? null : formatRate(ctr) }
      : { label: "Toplam gelir", value: formatTry(model.totalRevenue, cur) },
  ];

  return (
    <>
      {bothUnknown ? <Notice>Kanallar henüz bağlanamadı; rakamlar boş bırakıldı.</Notice> : null}
      {model.healthReasons.length > 0 && model.health !== "ok" ? (
        <Notice tone="warn">
          <ul className="space-y-1">
            {model.healthReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <MetricsCard
        main={main}
        rest={rest}
        note={
          !bothUnknown && best && best.leads > 0 ? (
            <>
              En çok {resultLabel.toLowerCase()} getiren kampanya:{" "}
              <strong className="font-semibold text-panel-fg">{best.display}</strong> ({formatLead(best.leads)})
            </>
          ) : undefined
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <CompareTrendChart
          title="Günlük harcama"
          data={comparePoints(s, ps, "spend")}
          format="money"
          currency={cur}
          total={bothUnknown ? null : model.totalSpend}
          delta={spendDelta}
          neutral
          lastIsPartial={partialToday}
          variant="light"
          color="var(--ads-accent)"
        />
        <CompareBarChart
          title={`Günlük ${resultLabel.toLowerCase()}`}
          data={comparePoints(s, ps, "conv")}
          format="count"
          total={bothUnknown || (isLead && !model.convComparable) ? null : model.totalConv}
          delta={convDelta}
          lastIsPartial={partialToday}
          variant="light"
          color="var(--ads-accent)"
          height={230}
        />
      </div>
      {isLead && model.googlePageVisits > 0 ? (
        <p className="text-xs text-panel-fg-secondary">
          Sayfa ziyareti lead sayılmaz ve toplama dahil değildir ({formatLead(model.googlePageVisits)} ziyaret). Günlük
          çubuklar platform kaydındaki dönüşümdür.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <ShareChart title="Bütçe dağılımı" data={channelSpend} format="money" currency={cur} />
        <ShareChart
          title={isLead ? "Dönüşüm türleri" : "Satış kaynağı"}
          data={model.conversionMix.map((m) => ({ name: m.name, value: m.value, color: MIX_COLOR[m.name] }))}
          maxSlices={model.conversionMix.length}
        />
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

      {campaignTable.length > 0 ? (
        <PanelCard title="En çok harcanan kampanyalar" icon={Megaphone} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-zinc-50 text-xs text-zinc-600">
                  <th scope="col" className="py-2.5 pl-5 pr-3 font-medium">Kampanya</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Harcama</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{isLead ? "Lead" : "Satış"}</th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 font-medium">Maliyet</th>
                </tr>
              </thead>
              <tbody>
                {campaignTable.map((r) => (
                  <tr key={r.key} className="border-t border-zinc-100">
                    <td className="py-3.5 pl-5 pr-3">
                      <div className="flex items-center gap-3">
                        <span className="hidden size-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 sm:flex" aria-hidden>
                          {r.channel === "Meta" ? <MetaMark className="size-5" /> : <GoogleAdsMark className="size-5" />}
                        </span>
                        <span className="min-w-0">
                          <span title={r.name} className="block font-bold text-panel-fg [overflow-wrap:anywhere]">
                            {r.display || r.name}
                          </span>
                          <span className="block text-xs text-panel-fg-secondary">{r.channel}</span>
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 font-bold tabular-nums">{formatTry(r.spend, cur)}</td>
                    <td className="px-3 py-3.5 font-bold tabular-nums">{formatLead(r.leads)}</td>
                    <td className="py-3.5 pl-3 pr-5 font-bold tabular-nums">
                      {r.channel === "Google" && isLead ? "—" : r.cpl != null ? formatTry(r.cpl, cur) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelCard>
      ) : null}
    </>
  );
}
