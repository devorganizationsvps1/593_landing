import { headers } from "next/headers";
import { Suspense } from "react";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { PeriodSummary } from "@/components/panel/PeriodSummary";
import { CampaignReportTable } from "@/components/panel/CampaignReportTable";
import { TimezoneNotice } from "@/components/panel/TimezoneNotice";
import { StatusBadge } from "@/components/panel/StatusBadge";
import {
  CompareBarChart,
  CompareTrendChart,
  DonutChart,
  LabeledBarChart,
  StatTile,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { META_COLOR, deltaPct } from "@/components/panel/ds/chart-theme";
import { loadBrandBudgetPlan } from "@/lib/panel/brand-budget";
import { requireBundle } from "@/lib/panel/data";
import { withMetaPeriodReach } from "@/lib/panel/meta-reach";
import { resolvePanelDateRange } from "@/lib/panel/period";
import {
  bucketSeries,
  buildPresentation,
  type SeriesPoint,
} from "@/lib/panel/presentation";
import { loadTenantStatus } from "@/lib/panel/tenant-status";
import {
  derivedMetrics,
  type MockMetaAdPerformance,
  type MockMetaAdsetPerformance,
  type MockMetaBreakdownRow,
} from "@/lib/panel/mock-data";
import { MetaCampaignHierarchy } from "@/components/panel/MetaCampaignHierarchy";
import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";

const COUNTRY_TR: Record<string, string> = {
  TR: "Türkiye",
  DE: "Almanya",
  GB: "Birleşik Krallık",
  UK: "Birleşik Krallık",
  US: "ABD",
  FR: "Fransa",
  NL: "Hollanda",
  BE: "Belçika",
  AT: "Avusturya",
  CH: "İsviçre",
  SE: "İsveç",
  NO: "Norveç",
  DK: "Danimarka",
  IT: "İtalya",
  ES: "İspanya",
  PT: "Portekiz",
  PL: "Polonya",
  CZ: "Çekya",
  SK: "Slovakya",
  HU: "Macaristan",
  SI: "Slovenya",
  HR: "Hırvatistan",
  RS: "Sırbistan",
  ME: "Karadağ",
  MD: "Moldova",
  CA: "Kanada",
  AU: "Avustralya",
  NZ: "Yeni Zelanda",
  AZ: "Azerbaycan",
  IQ: "Irak",
  SA: "Suudi Arabistan",
  AE: "BAE",
  QA: "Katar",
  KW: "Kuveyt",
  BH: "Bahreyn",
  OM: "Umman",
  EG: "Mısır",
  MA: "Fas",
  LY: "Libya",
  TN: "Tunus",
  RU: "Rusya",
  UA: "Ukrayna",
  BY: "Belarus",
  BG: "Bulgaristan",
  RO: "Romanya",
  GR: "Yunanistan",
  AL: "Arnavutluk",
  XK: "Kosova",
  MK: "Kuzey Makedonya",
  BA: "Bosna Hersek",
  GE: "Gürcistan",
  AM: "Ermenistan",
  KZ: "Kazakistan",
  UZ: "Özbekistan",
  unknown: "Bilinmeyen",
};

function breakdownKeyTr(
  kind: MockMetaBreakdownRow["breakdown"],
  key: string,
): string {
  if (kind === "placement") {
    const map: Record<string, string> = {
      facebook: "Facebook",
      instagram: "Instagram",
      audience_network: "Audience Network",
      messenger: "Messenger",
      threads: "Threads",
    };
    return map[key] || key;
  }
  if (kind === "device") {
    const map: Record<string, string> = {
      mobile_app: "Mobil uygulama",
      mobile_web: "Mobil web",
      desktop: "Masaüstü",
      unknown: "Bilinmeyen",
    };
    return map[key] || key;
  }
  if (kind === "country") {
    const code = key.trim().toUpperCase();
    return COUNTRY_TR[code] || key;
  }
  return key;
}

function rollupAdsetsFromAds(
  ads: MockMetaAdPerformance[],
): MockMetaAdsetPerformance[] {
  const map = new Map<string, MockMetaAdsetPerformance>();
  for (const ad of ads) {
    const adsetName = ad.adsetName || "(reklam grubu yok)";
    const key = ad.adsetId || `${ad.campaignName}||${adsetName}`;
    const prev = map.get(key) || {
      adsetId: key,
      adsetName,
      campaignId: ad.campaignId,
      campaignName: ad.campaignName || "—",
      spend: 0,
      impr: 0,
      clicks: 0,
      reach: 0,
      conv: 0,
      convValue: 0,
      formLeads: 0,
      messages: 0,
    };
    prev.spend += ad.spend;
    prev.impr += ad.impr;
    prev.clicks += ad.clicks;
    prev.reach += ad.reach;
    prev.conv += ad.conv;
    prev.convValue += ad.convValue;
    prev.formLeads = (prev.formLeads ?? 0) + (ad.formLeads ?? 0);
    const adMessages =
      (ad.messages ?? 0) > 0
        ? (ad.messages ?? 0)
        : (ad.formLeads ?? 0) > 0
          ? 0
          : ad.conv;
    prev.messages = (prev.messages ?? 0) + adMessages;
    if (ad.campaignId) prev.campaignId = ad.campaignId;
    map.set(key, prev);
  }
  return [...map.values()].sort((a, b) => b.spend - a.spend);
}

function cmp(
  cur: SeriesPoint[],
  prev: SeriesPoint[],
  key: keyof Omit<SeriesPoint, "label">,
): ComparePoint[] {
  return cur.map((p, i) => ({
    label: p.label,
    current: p[key],
    previous: prev[i] ? prev[i]![key] : null,
  }));
}

function breakdownRows(
  rows: MockMetaBreakdownRow[],
  kind: MockMetaBreakdownRow["breakdown"],
): Array<{ name: string; value: number }> {
  return rows
    .filter((r) => r.breakdown === kind)
    .map((r) => ({ name: breakdownKeyTr(kind, r.key), value: Math.round(r.spend) }));
}

export default async function MetaPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    start?: string;
    end?: string;
    compare?: string;
  }>;
}) {
  const h = await headers();
  const slug = h.get("x-tenant-slug")!;
  const sp = await searchParams;
  const compareOn = sp.compare === "1";
  const range = await resolvePanelDateRange(sp);
  const [bundle, budgetPlan] = await Promise.all([
    withMetaPeriodReach(
      await requireBundle(slug, { from: range.startDate, to: range.endDate }),
      { from: range.startDate, to: range.endDate },
    ),
    loadBrandBudgetPlan(slug, { from: range.startDate, to: range.endDate }),
  ]);
  const status = await loadTenantStatus(bundle, budgetPlan);
  const model = buildPresentation(bundle, range.label, status);
  const ch = model.meta;
  const ecommerce = model.tenantType === "ecommerce";
  const { metaCurrent, metaPrevious } = bundle;
  const cur = metaCurrent.account;
  const prev = metaPrevious.account;
  const currency = model.currency;
  // Sync hatası olsa bile DB’de dönem metrikleri varsa ekranı aç.
  const hasMetaData =
    metaCurrent.campaigns.length > 0 ||
    cur.spend > 0 ||
    cur.impr > 0 ||
    cur.clicks > 0 ||
    (bundle.metaDaily?.some((d) => d.spend > 0 || (d.impr ?? 0) > 0) ??
      false) ||
    (bundle.metaAds?.some((a) => a.spend > 0 || a.impr > 0) ?? false);
  const unknown = ch.status === "unknown" && !hasMetaData;
  const d = derivedMetrics(cur);
  const dPrev = derivedMetrics(prev);

  const series = bucketSeries(bundle.metaDaily, range.startDate, range.endDate);
  const prevSeries = bucketSeries(
    bundle.prevDaily?.meta ?? [],
    metaPrevious.from,
    metaPrevious.to,
  );

  /** Kampanya ACTIVE değilse set/reklam da gizlenir; set PAUSED kalabilir. */
  const statusKnown = metaCurrent.campaigns.some((c) => !!c.effectiveStatus);
  const isLiveCampaign = (c: {
    campaign?: string;
    campaignId?: string;
    effectiveStatus?: string;
    spend: number;
  }) => {
    if (c.spend <= 0) return false;
    if (c.effectiveStatus) return c.effectiveStatus === "ACTIVE";
    if (statusKnown) {
      // Snapshot’ta yok → ACTIVE reklamı varsa canlı say.
      return bundle.metaAds.some(
        (a) =>
          a.effectiveStatus === "ACTIVE" &&
          ((c.campaignId && a.campaignId === c.campaignId) ||
            (!!c.campaign && a.campaignName === c.campaign)),
      );
    }
    // Hiç durum yoksa eski davranış: harcaması olanlar.
    return true;
  };
  const campaigns = metaCurrent.campaigns
    .filter(isLiveCampaign)
    .sort((a, b) => b.spend - a.spend);
  const activeCampaignIds = new Set(
    campaigns.map((c) => c.campaignId).filter(Boolean) as string[],
  );
  const activeCampaignNames = new Set(campaigns.map((c) => c.campaign));
  const underActiveCampaign = (row: {
    campaignId?: string;
    campaignName?: string;
  }) => {
    if (row.campaignId && activeCampaignIds.has(row.campaignId)) return true;
    if (row.campaignName && activeCampaignNames.has(row.campaignName))
      return true;
    return false;
  };

  const activeAds = bundle.metaAds
    .filter(
      (a) => a.effectiveStatus === "ACTIVE" && underActiveCampaign(a),
    )
    .sort((a, b) => b.spend - a.spend);
  const adsetsAll =
    bundle.metaAdsets.length > 0
      ? bundle.metaAdsets
      : rollupAdsetsFromAds(bundle.metaAds);
  const adsets = adsetsAll
    .filter((row) => row.spend > 0 && underActiveCampaign(row))
    .sort((a, b) => b.spend - a.spend);

  /** Kampanya insight’ta mesaj/form 0 ise set/reklamdan tamamla. */
  const campaignsWithOutcomes = campaigns.map((c) => {
    const form = c.formLeads ?? 0;
    const messages = c.messages ?? 0;
    if (form > 0 || messages > 0) return c;
    const childAdsets = adsets.filter(
      (s) =>
        (c.campaignId && s.campaignId === c.campaignId) ||
        s.campaignName === c.campaign,
    );
    const fromSets = childAdsets.reduce(
      (acc, s) => ({
        form: acc.form + (s.formLeads ?? 0),
        messages: acc.messages + (s.messages ?? 0),
      }),
      { form: 0, messages: 0 },
    );
    if (fromSets.form > 0 || fromSets.messages > 0) {
      return {
        ...c,
        formLeads: fromSets.form,
        messages: fromSets.messages,
      };
    }
    const childAds = activeAds.filter(
      (a) =>
        (c.campaignId && a.campaignId === c.campaignId) ||
        a.campaignName === c.campaign,
    );
    const fromAds = childAds.reduce(
      (acc, a) => ({
        form: acc.form + (a.formLeads ?? 0),
        messages: acc.messages + (a.messages ?? 0),
      }),
      { form: 0, messages: 0 },
    );
    if (fromAds.form > 0 || fromAds.messages > 0) {
      return {
        ...c,
        formLeads: fromAds.form,
        messages: fromAds.messages,
      };
    }
    if (c.conv > 0) {
      return { ...c, messages: c.conv, formLeads: form };
    }
    return c;
  });

  const formLeads = bundle.conversions
    .filter((c) => c.kind === "form" && c.source.toLowerCase().includes("meta"))
    .reduce((s, c) => s + c.count, 0);
  const waLeads = bundle.conversions
    .filter((c) => c.kind === "whatsapp" && c.source.toLowerCase().includes("meta"))
    .reduce((s, c) => s + c.count, 0);

  const funnel = bundle.metaFunnel;
  const hasFunnel =
    ecommerce &&
    (funnel.viewContent > 0 || funnel.addToCart > 0 || funnel.checkout > 0 || funnel.purchase > 0);

  const campaignSpendTotal = campaigns.reduce((s, c) => s + c.spend, 0);
  const adsetSpendTotal = adsets.reduce((s, a) => s + a.spend, 0);
  const adSpendTotal = activeAds.reduce((s, a) => s + a.spend, 0);

  const countryRows = breakdownRows(bundle.metaBreakdowns, "country");
  const regionRows = breakdownRows(bundle.metaBreakdowns, "region");
  const geoSpendRows = (countryRows.length > 0 ? countryRows : regionRows).slice(
    0,
    12,
  );
  const geoSpendTitle =
    countryRows.length > 0 ? "Ülkeye göre harcama" : "Bölgeye göre harcama";

  const resultLabel = ecommerce ? "Satış" : "Lead";
  const costLabel = ecommerce ? "Satış maliyeti" : "Lead maliyeti";
  const reasons = ch.reasons;

  const cplDelta =
    cur.conv > 0 && prev.conv > 0 ? deltaPct(d.cpa, dPrev.cpa) : null;
  const prevByName = new Map(
    metaPrevious.campaigns.map((c) => [c.campaignId ?? c.campaign, c]),
  );
  const ps = compareOn ? prevSeries : [];
  const dSpend = compareOn ? deltaPct(cur.spend, prev.spend) : null;
  const dConv = compareOn ? deltaPct(cur.conv, prev.conv) : null;
  const dClicks = compareOn ? deltaPct(cur.clicks, prev.clicks) : null;
  const dImpr = compareOn ? deltaPct(cur.impr, prev.impr) : null;
  const dCtr = compareOn ? deltaPct(d.ctr, dPrev.ctr) : null;
  const dCpl = compareOn ? cplDelta : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: META_COLOR }}
          >
            Meta · Facebook & Instagram · {model.typeLabel}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">
            {ch.sectionTitle}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">{range.label}</p>
        </div>
        <StatusBadge status={ch.status} reasons={reasons} />
      </div>

      <Suspense fallback={null}>
        <PeriodFilterBar label={range.label} />
      </Suspense>

      {unknown ? (
        <aside className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
          <p className="font-medium text-zinc-800">
            Meta verisi alınamıyor · {range.label}
          </p>
          <p className="mt-0.5 text-zinc-500">
            {reasons.length > 0
              ? reasons.join(" · ")
              : "Rakamlar kasıtlı olarak boş bırakıldı."}
          </p>
        </aside>
      ) : (
        <>
          <PeriodSummary
            periodLabel={range.label}
            currency={currency}
            spend={cur.spend}
            spendDelta={dSpend}
            results={cur.conv}
            resultsDelta={dConv}
            resultLabel={resultLabel}
            costPerResult={cur.conv > 0 ? d.cpa : null}
            costDelta={dCpl}
            leadMode={!ecommerce}
          />

          <TimezoneNotice
            platform="Meta reklam"
            timeZone={bundle.tenant.timezone}
          />

          {reasons.length > 0 && ch.status !== "ok" ? (
            <p className="rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
              {reasons.join(" · ")}
            </p>
          ) : null}
        </>
      )}

      {!unknown ? (
        <>
          <div className="grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <CompareTrendChart
                title="Harcama trendi"
                data={cmp(series, ps, "spend")}
                format="money"
                currency={currency}
                total={cur.spend}
                delta={dSpend}
                invert
                variant="light"
              />
            </div>
            <div className="lg:col-span-2">
              <DonutChart
                title="Yerleşime göre harcama"
                data={breakdownRows(bundle.metaBreakdowns, "placement")}
                centerLabel="Harcama"
                format="money"
                currency={currency}
                variant="light"
              />
            </div>
          </div>

          <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatTile
              label="Harcama"
              value={formatTry(cur.spend, currency)}
              delta={dSpend}
              invert
              values={series.map((p) => p.spend)}
              prevValues={compareOn ? ps.map((p) => p.spend) : undefined}
              tipFormat="money"
              color="#1c2057"
            />
            <StatTile
              label={resultLabel}
              value={
                ecommerce ? formatNumber(cur.conv, 0) : formatLead(cur.conv)
              }
              delta={dConv}
              values={series.map((p) => p.conv)}
              prevValues={compareOn ? ps.map((p) => p.conv) : undefined}
              color="#1c2057"
            />
            {ecommerce ? (
              <StatTile
                label="Getiri (ROAS)"
                value={cur.spend > 0 ? `${formatNumber(d.roas, 2)}x` : "—"}
                delta={
                  compareOn && cur.spend > 0 && prev.spend > 0
                    ? deltaPct(d.roas, dPrev.roas)
                    : null
                }
                values={series.map((p) =>
                  p.spend > 0 ? p.convValue / p.spend : 0,
                )}
                prevValues={
                  compareOn
                    ? ps.map((p) => (p.spend > 0 ? p.convValue / p.spend : 0))
                    : undefined
                }
                tipFormat="multiplier"
                color="#1c2057"
              />
            ) : (
              <StatTile
                label={costLabel}
                value={cur.conv > 0 ? formatTry(d.cpa, currency) : "—"}
                delta={dCpl}
                invert
                values={series.map((p) => (p.conv > 0 ? p.spend / p.conv : 0))}
                prevValues={
                  compareOn
                    ? ps.map((p) => (p.conv > 0 ? p.spend / p.conv : 0))
                    : undefined
                }
                tipFormat="money"
                color="#1c2057"
              />
            )}
            <StatTile
              label="Tıklama"
              value={formatNumber(cur.clicks)}
              delta={dClicks}
              values={series.map((p) => p.clicks)}
              prevValues={compareOn ? ps.map((p) => p.clicks) : undefined}
              color="#1c2057"
            />
            <StatTile
              label="Gösterim"
              value={formatNumber(cur.impr)}
              delta={dImpr}
              values={series.map((p) => p.impr)}
              prevValues={compareOn ? ps.map((p) => p.impr) : undefined}
              color="#1c2057"
            />
            <StatTile
              label="Tıklama oranı"
              value={`${formatNumber(d.ctr, 2)}%`}
              delta={dCtr}
              values={series.map((p) =>
                p.impr > 0 ? (p.clicks / p.impr) * 100 : 0,
              )}
              prevValues={
                compareOn
                  ? ps.map((p) =>
                      p.impr > 0 ? (p.clicks / p.impr) * 100 : 0,
                    )
                  : undefined
              }
              tipFormat="rate"
              color="#1c2057"
            />
            {!ecommerce ? (
              <>
                <StatTile label="Form lead" value={formatLead(formLeads)} />
                <StatTile label="Mesaj" value={formatLead(waLeads)} />
                <StatTile
                  label="Erişim"
                  value={cur.reach != null ? formatNumber(cur.reach) : "—"}
                  delta={
                    compareOn && cur.reach != null && prev.reach != null
                      ? deltaPct(cur.reach, prev.reach)
                      : null
                  }
                  values={series.map((p) => p.reach)}
                  prevValues={compareOn ? ps.map((p) => p.reach) : undefined}
                  color="#1c2057"
                />
              </>
            ) : (
              <StatTile
                label={costLabel}
                value={cur.conv > 0 ? formatTry(d.cpa, currency) : "—"}
                delta={dCpl}
                invert
                values={series.map((p) => (p.conv > 0 ? p.spend / p.conv : 0))}
                prevValues={
                  compareOn
                    ? ps.map((p) => (p.conv > 0 ? p.spend / p.conv : 0))
                    : undefined
                }
                tipFormat="money"
                color="#1c2057"
              />
            )}
          </div>

          <div className="grid items-stretch gap-4 lg:grid-cols-5">
            <div className="h-full lg:col-span-3">
              <CompareBarChart
                title={`Günlük ${resultLabel.toLowerCase()}`}
                data={cmp(series, ps, "conv")}
                format="count"
                total={cur.conv}
                delta={dConv}
                variant="light"
                color="#1c2057"
                height={240}
              />
            </div>
            <div className="h-full lg:col-span-2">
              {geoSpendRows.length > 0 ? (
                <LabeledBarChart
                  title={geoSpendTitle}
                  data={geoSpendRows}
                  format="money"
                  currency={currency}
                  variant="light"
                  color="#1c2057"
                  layout="horizontal"
                  max={10}
                  height={240}
                />
              ) : (
                <div className="flex h-full min-h-[20rem] flex-col justify-center rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-6">
                  <p className="text-sm font-semibold text-zinc-800">
                    {geoSpendTitle}
                  </p>
                  <p className="mt-2 text-sm text-zinc-500">
                    Ülke verisi henüz yok. Bir sonraki Meta senkronundan sonra
                    dolacaktır.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="grid items-stretch gap-4 lg:grid-cols-2">
            <LabeledBarChart
              title="Yaş gruplarına göre harcama"
              data={breakdownRows(bundle.metaBreakdowns, "age").sort((a, b) =>
                a.name.localeCompare(b.name),
              )}
              format="money"
              currency={currency}
              variant="light"
              color="#1c2057"
              max={null}
            />
            {campaigns.length > 0 ? (
              <LabeledBarChart
                title="Kampanyalara göre harcama"
                data={campaigns.map((c) => ({
                  name: c.campaign,
                  value: Math.round(c.spend),
                }))}
                format="money"
                currency={currency}
                variant="light"
                color="#1c2057"
                layout="horizontal"
                max={null}
              />
            ) : null}
          </div>

          {/* Seviye toplamları */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-zinc-800">
              Seviye toplamları
            </h3>
            <p className="mt-1 text-[11px] text-zinc-500">
              Dönem içi kampanya / set / reklam harcama özeti
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-zinc-50 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                  Kampanyalar
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-900">
                  {formatTry(campaignSpendTotal, currency)}
                </p>
                <p className="mt-0.5 text-sm text-zinc-500">
                  {campaigns.length} kampanya
                </p>
              </div>
              <div className="rounded-lg bg-zinc-50 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                  Reklam setleri
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-900">
                  {formatTry(adsetSpendTotal, currency)}
                </p>
                <p className="mt-0.5 text-sm text-zinc-500">
                  {adsets.length} set
                </p>
              </div>
              <div className="rounded-lg bg-zinc-50 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                  Aktif reklamlar
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-900">
                  {formatTry(adSpendTotal, currency)}
                </p>
                <p className="mt-0.5 text-sm text-zinc-500">
                  {activeAds.length} reklam
                </p>
              </div>
            </div>
          </div>

          {hasFunnel ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-zinc-800">
                Satın alma hunisi
              </h3>
              <p className="mt-1 text-[11px] text-zinc-500">
                Görüntüleme → sepet → ödeme → satış
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                {(
                  [
                    ["Ürün görüntüleme", funnel.viewContent],
                    ["Sepete ekleme", funnel.addToCart],
                    ["Ödeme başlatma", funnel.checkout],
                    ["Satış", funnel.purchase],
                  ] as const
                ).map(([label, value]) => {
                  const max = Math.max(
                    funnel.viewContent,
                    funnel.addToCart,
                    funnel.checkout,
                    funnel.purchase,
                    1,
                  );
                  return (
                    <div key={label}>
                      <p className="text-[11px] text-zinc-500">{label}</p>
                      <p className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900">
                        {formatNumber(value)}
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded bg-zinc-100">
                        <div
                          className="h-full rounded"
                          style={{
                            width: `${Math.max(4, (value / max) * 100)}%`,
                            background: META_COLOR,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {funnel.purchaseValue > 0 ? (
                <p className="mt-3 text-[12px] text-zinc-600">
                  Satış cirosu:{" "}
                  <span className="font-medium tabular-nums text-zinc-900">
                    {formatTry(funnel.purchaseValue, currency)}
                  </span>
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-800">
                Aktif kampanyalar
              </h3>
              <p className="mt-1 text-[11px] text-zinc-500">
                {campaignsWithOutcomes.length} kampanya · mesaj ve form lead
                ayrı · sıralanabilir
              </p>
            </div>
            <CampaignReportTable
              rows={campaignsWithOutcomes.map((c) => ({
                ...c,
                prev: prevByName.get(c.campaignId ?? c.campaign) ?? null,
              }))}
              currency={currency}
              ecommerce={ecommerce}
              compare={compareOn}
              resultLabel={resultLabel}
              costLabel={costLabel}
              empty="Bu dönemde kampanya yok."
            />
          </div>

          {/* Aktif reklam setleri */}
          <LevelTable
            title="Aktif reklam setleri"
            note={`${adsets.length} set`}
            empty="Bu dönemde reklam seti yok."
            headers={
              ecommerce
                ? ["Set", "Kampanya", "Harcama", "Tıklama", "Satış"]
                : ["Set", "Kampanya", "Harcama", "Mesaj", "Form lead", "Maliyet"]
            }
            rows={adsets.map((s) => {
              const form = s.formLeads ?? 0;
              const msg =
                (s.messages ?? 0) > 0
                  ? (s.messages ?? 0)
                  : form > 0
                    ? 0
                    : s.conv;
              const primary = msg > 0 ? msg : form;
              return {
                key: s.adsetId,
                cells: ecommerce
                  ? [
                      s.adsetName,
                      s.campaignName,
                      formatTry(s.spend, currency),
                      formatNumber(s.clicks),
                      formatNumber(s.conv, 1),
                    ]
                  : [
                      s.adsetName,
                      s.campaignName,
                      formatTry(s.spend, currency),
                      formatLead(msg),
                      formatLead(form),
                      primary > 0 ? formatTry(s.spend / primary, currency) : "—",
                    ],
              };
            })}
          />

          {/* Aktif reklamlar + hiyerarşi kreatif */}
          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-800">
                Aktif reklamlar
              </h3>
              <p className="mt-1 text-[11px] text-zinc-500">
                {activeAds.length} aktif reklam · aynı kampanyanın setleri ve
                aynı setin reklamları yan yana
                {!ecommerce
                  ? " · mesaj / form lead set toplamıyla"
                  : ""}
              </p>
            </div>
            {activeAds.length === 0 ? (
              <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
                Şu an yayında reklam yok.
              </p>
            ) : (
              <MetaCampaignHierarchy
                campaigns={campaigns}
                adsets={adsets}
                ads={activeAds}
                currency={currency}
                ecommerce={ecommerce}
              />
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

function LevelTable({
  title,
  note,
  empty,
  headers,
  rows,
}: {
  title: string;
  note: string;
  empty: string;
  headers: string[];
  rows: Array<{ key: string; cells: string[] }>;
}) {
  return (
    <div className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold text-zinc-800">{title}</h3>
        <p className="mt-1 text-[11px] text-zinc-500">{note}</p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
          {empty}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-100 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                {headers.map((h, i) => (
                  <th
                    key={h}
                    className={`px-3 py-2.5 ${i === 0 ? "" : "text-right"}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-zinc-100">
                  {r.cells.map((cell, i) => (
                    <td
                      key={`${r.key}-${i}`}
                      className={`px-3 py-2.5 ${
                        i === 0
                          ? "max-w-[18rem] font-medium text-zinc-900"
                          : "text-right tabular-nums text-zinc-800"
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
