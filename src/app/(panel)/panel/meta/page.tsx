import { headers } from "next/headers";
import { Suspense } from "react";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import { PeriodSummary } from "@/components/panel/PeriodSummary";
import { CampaignReportTable } from "@/components/panel/CampaignReportTable";
import { TimezoneNotice } from "@/components/panel/TimezoneNotice";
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
import { rangeEndsToday, resolvePanelDateRange } from "@/lib/panel/period";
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
import { costPerLead, metaLeads } from "@/lib/panel/metrics/lead";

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
      whatsapp: "WhatsApp",
    };
    return map[key.toLowerCase()] || key;
  }
  if (kind === "age") {
    if (/^unknown$/i.test(key)) return "Bilinmiyor";
    return key;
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

const AGE_ORDER = [
  "18-24",
  "25-34",
  "35-44",
  "45-54",
  "55-64",
  "65+",
  "Bilinmiyor",
];

function sortAgeRows(
  rows: Array<{ name: string; value: number }>,
): Array<{ name: string; value: number }> {
  return [...rows].sort((a, b) => {
    const ia = AGE_ORDER.indexOf(a.name);
    const ib = AGE_ORDER.indexOf(b.name);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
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

  const messageLeads = campaignsWithOutcomes.reduce(
    (s, c) => s + (c.messages ?? 0),
    0,
  );
  const formLeadsTotal = campaignsWithOutcomes.reduce(
    (s, c) => s + (c.formLeads ?? 0),
    0,
  );
  const totalMetaLeads = metaLeads({
    messages: messageLeads || (cur.messages ?? 0),
    formLeads: formLeadsTotal || (cur.formLeads ?? 0),
    conv: cur.conv,
  });
  const metaCpl = costPerLead(cur.spend, totalMetaLeads);
  const prevMetaLeads = metaLeads({
    messages: prev.messages ?? 0,
    formLeads: prev.formLeads ?? 0,
    conv: prev.conv,
  });
  const prevMetaCpl = costPerLead(prev.spend, prevMetaLeads);

  const funnel = bundle.metaFunnel;
  const hasFunnel =
    ecommerce &&
    (funnel.viewContent > 0 || funnel.addToCart > 0 || funnel.checkout > 0 || funnel.purchase > 0);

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
  const partialToday = rangeEndsToday(range.endDate);
  const lastSyncLabel = bundle.lastCheckAt
    ? new Intl.DateTimeFormat("tr-TR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Europe/Istanbul",
      }).format(new Date(bundle.lastCheckAt))
    : null;

  const cplDelta =
    metaCpl != null && prevMetaCpl != null
      ? deltaPct(metaCpl, prevMetaCpl)
      : null;
  const leadDelta =
    totalMetaLeads > 0 || prevMetaLeads > 0
      ? deltaPct(totalMetaLeads, prevMetaLeads)
      : null;
  const prevByName = new Map(
    metaPrevious.campaigns.map((c) => [c.campaignId ?? c.campaign, c]),
  );
  const ps = compareOn ? prevSeries : [];
  const dSpend = compareOn ? deltaPct(cur.spend, prev.spend) : null;
  const dConv = compareOn ? deltaPct(cur.conv, prev.conv) : null;
  const dClicks = compareOn ? deltaPct(cur.clicks, prev.clicks) : null;
  const dImpr = compareOn ? deltaPct(cur.impr, prev.impr) : null;
  const dCtr = compareOn ? deltaPct(d.ctr, dPrev.ctr) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-panel-fg">
            Meta reklamları
          </h1>
          <p className="mt-1 text-sm text-panel-fg-secondary">
            {range.label}
            {lastSyncLabel ? ` · Son güncelleme ${lastSyncLabel}` : ""}
          </p>
        </div>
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
            results={ecommerce ? cur.conv : totalMetaLeads}
            resultsDelta={ecommerce ? dConv : leadDelta}
            resultLabel={resultLabel}
            costPerResult={ecommerce ? (cur.conv > 0 ? d.cpa : null) : metaCpl}
            costDelta={ecommerce ? (cur.conv > 0 && prev.conv > 0 ? deltaPct(d.cpa, dPrev.cpa) : null) : cplDelta}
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
                neutral
                lastIsPartial={partialToday}
                variant="light"
              />
            </div>
            <div className="lg:col-span-2">
              <DonutChart
                title="Yerleşime göre harcama"
                data={breakdownRows(bundle.metaBreakdowns, "placement")}
                centerLabel="Harcama"
                centerTotal={cur.spend}
                format="money"
                currency={currency}
                variant="light"
              />
            </div>
          </div>

          <div className="grid items-stretch gap-4 sm:grid-cols-3">
            <StatTile
              size="lg"
              label="Harcama"
              value={formatTry(cur.spend, currency)}
              delta={dSpend}
              neutral
            />
            <StatTile
              size="lg"
              label={resultLabel}
              value={
                ecommerce
                  ? formatNumber(cur.conv, 0)
                  : formatLead(totalMetaLeads)
              }
              delta={ecommerce ? dConv : leadDelta}
              hint={
                !ecommerce && (messageLeads > 0 || formLeadsTotal > 0)
                  ? `${formatLead(messageLeads || (cur.messages ?? 0))} mesaj · ${formatLead(formLeadsTotal || (cur.formLeads ?? 0))} form`
                  : undefined
              }
            />
            {ecommerce ? (
              <StatTile
                size="lg"
                label="Getiri (ROAS)"
                value={cur.spend > 0 ? `${formatNumber(d.roas, 2)}x` : "—"}
                delta={
                  compareOn && cur.spend > 0 && prev.spend > 0
                    ? deltaPct(d.roas, dPrev.roas)
                    : null
                }
              />
            ) : (
              <StatTile
                size="lg"
                label={costLabel}
                value={metaCpl != null ? formatTry(metaCpl, currency) : "—"}
                delta={cplDelta}
                invert
              />
            )}
          </div>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-panel-md border border-panel-border bg-panel-border sm:grid-cols-4">
            {(
              [
                ["Gösterim", formatNumber(cur.impr)],
                [
                  "Erişim",
                  cur.reach != null ? formatNumber(cur.reach) : "—",
                ],
                ["Tıklama", formatNumber(cur.clicks)],
                ["Tıklama oranı", `%${formatNumber(d.ctr, 2)}`],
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
                data={cmp(series, ps, "conv")}
                format="count"
                total={ecommerce ? cur.conv : totalMetaLeads}
                delta={ecommerce ? dConv : leadDelta}
                lastIsPartial={partialToday}
                variant="light"
                color="var(--panel-meta)"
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
              data={sortAgeRows(breakdownRows(bundle.metaBreakdowns, "age"))}
              format="money"
              currency={currency}
              variant="light"
              color="var(--panel-meta)"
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
                color="var(--panel-meta)"
                layout="horizontal"
                max={null}
              />
            ) : null}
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
              const msg = s.messages ?? 0;
              const leads = metaLeads({
                messages: msg,
                formLeads: form,
                conv: s.conv,
              });
              const cpl = costPerLead(s.spend, leads);
              return {
                key: s.adsetId,
                cells: ecommerce
                  ? [
                      s.adsetName,
                      s.campaignName,
                      formatTry(s.spend, currency),
                      formatNumber(s.clicks),
                      formatNumber(s.conv, 0),
                    ]
                  : [
                      s.adsetName,
                      s.campaignName,
                      formatTry(s.spend, currency),
                      formatLead(msg),
                      formatLead(form),
                      cpl != null ? formatTry(cpl, currency) : "—",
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
