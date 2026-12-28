import { Filter } from "lucide-react";
import { headers } from "next/headers";
import { MetricsCard, Notice, PageSection, BrandPage, PanelCard } from "@/components/panel/brand/BrandUi";
import MetaCreatives from "@/components/panel/brand/MetaCreatives";
import SectionTabs from "@/components/panel/brand/SectionTabs";
import { TimezoneNotice } from "@/components/panel/TimezoneNotice";
import {
  BarList,
  CompareBarChart,
  CompareTrendChart,
  ShareChart,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { deltaPct } from "@/components/panel/ds/chart-theme";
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
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import { groupActiveCreatives } from "@/lib/panel/meta-creatives";
import { readsAsTraffic, roasWithoutTraffic } from "@/lib/panel/meta-traffic";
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
    if (code === "UNKNOWN") return "Bilinmeyen";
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
  const compareOn = sp.compare !== "0";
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

  const periodCampaigns = [...metaCurrent.campaigns]
    .filter(
      (c) =>
        c.spend > 0 ||
        metaLeads({
          messages: c.messages,
          formLeads: c.formLeads,
          conv: c.conv,
        }) > 0,
    )
    .sort((a, b) => b.spend - a.spend);

  /** Kampanya insight’ta mesaj/form 0 ise set/reklamdan tamamla. */
  const campaignsWithOutcomes = periodCampaigns.map((c) => {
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
    return c;
  });

  const creativeGroups = groupActiveCreatives(
    bundle.metaAds,
    metaCurrent.campaigns.map((c) => ({ ...c, traffic: readsAsTraffic(c, ecommerce) })),
  );
  const salesRoas = ecommerce ? roasWithoutTraffic(metaCurrent.campaigns) : null;

  const totalMetaLeads = metaLeads({
    messages: cur.messages ?? 0,
    formLeads: cur.formLeads ?? 0,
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
  const resultLabel = ecommerce ? "Satış" : "Lead";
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
    compareOn && metaCpl != null && prevMetaCpl != null
      ? deltaPct(metaCpl, prevMetaCpl)
      : null;
  const leadDelta =
    compareOn && (totalMetaLeads > 0 || prevMetaLeads > 0)
      ? deltaPct(totalMetaLeads, prevMetaLeads)
      : null;
  const prevByName = new Map(
    metaPrevious.campaigns.map((c) => [c.campaignId ?? c.campaign, c]),
  );
  const ps = compareOn ? prevSeries : [];
  const dSpend = compareOn ? deltaPct(cur.spend, prev.spend) : null;
  const dConv = compareOn ? deltaPct(cur.conv, prev.conv) : null;

  return (
    <BrandPage theme="meta" label={`${range.label}${lastSyncLabel ? ` · Son güncelleme ${lastSyncLabel}` : ""}`}>

      {unknown ? (
        <Notice>
          <p className="font-medium text-panel-fg">Meta verisi alınamıyor</p>
          <p className="mt-0.5">
            {reasons.length > 0 ? reasons.join(" · ") : "Rakamlar kasıtlı olarak boş bırakıldı."}
          </p>
        </Notice>
      ) : (
        <>
          <TimezoneNotice
            platform="Meta reklam"
            timeZone={bundle.tenant.timezone}
          />

          {reasons.length > 0 && ch.status !== "ok" ? <Notice tone="warn">{reasons.join(" · ")}</Notice> : null}

          <MetricsCard
            main={[
              { label: "Harcama", value: formatTry(cur.spend, currency), delta: dSpend, neutral: true },
              {
                label: resultLabel,
                value: ecommerce ? formatNumber(cur.conv, 0) : formatLead(totalMetaLeads),
                delta: ecommerce ? dConv : leadDelta,
                hint: ecommerce
                  ? undefined
                  : `${formatLead(cur.messages ?? 0)} mesaj, ${formatLead(cur.formLeads ?? 0)} form`,
              },
              ecommerce
                ? {
                    label: "Getiri (ROAS)",
                    value: cur.spend > 0 ? `${formatNumber(d.roas, 2)}x` : null,
                    delta: compareOn && cur.spend > 0 && prev.spend > 0 ? deltaPct(d.roas, dPrev.roas) : null,
                    hint: salesRoas != null ? `Trafik reklamları hariç ${formatNumber(salesRoas, 2)}x` : undefined,
                  }
                : {
                    label: "Lead maliyeti",
                    value: metaCpl != null ? formatTry(metaCpl, currency) : null,
                    delta: cplDelta,
                    invert: true,
                  },
            ]}
            rest={[
              { label: "Gösterim", value: formatNumber(cur.impr) },
              { label: "Erişim", value: cur.reach != null ? formatNumber(cur.reach) : null },
              { label: "Tıklama", value: formatNumber(cur.clicks) },
              { label: "Tıklama oranı", value: formatRate(d.ctr) },
            ]}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <CompareTrendChart
              title="Günlük harcama"
              data={cmp(series, ps, "spend")}
              format="money"
              currency={currency}
              total={cur.spend}
              delta={dSpend}
              neutral
              lastIsPartial={partialToday}
              variant="light"
              color="var(--panel-meta)"
            />
            <CompareBarChart
              title={`Günlük ${resultLabel.toLowerCase()}`}
              data={cmp(series, ps, "conv")}
              format="count"
              total={ecommerce ? cur.conv : totalMetaLeads}
              delta={ecommerce ? dConv : leadDelta}
              lastIsPartial={partialToday}
              variant="light"
              color="var(--panel-meta)"
              height={230}
            />
          </div>

          <SectionTabs
            label="Meta reklamları"
            tabs={[
              {
                id: "campaigns",
                label: "Kampanyalar",
                count: campaignsWithOutcomes.length,
                content: (
                  <MetaCampaignHierarchy
                    campaigns={campaignsWithOutcomes.map((c) => ({
                      ...c,
                      traffic: readsAsTraffic(c, ecommerce),
                      live: underActiveCampaign({ campaignId: c.campaignId, campaignName: c.campaign }),
                      prev: compareOn ? (prevByName.get(c.campaignId ?? c.campaign) ?? null) : null,
                    }))}
                    adsets={adsets}
                    ads={activeAds}
                    currency={currency}
                    ecommerce={ecommerce}
                  />
                ),
              },
              {
                id: "creatives",
                label: "Aktif kreatifler",
                count: creativeGroups.reduce((n, g) => n + g.adCount, 0),
                content: <MetaCreatives groups={creativeGroups} currency={currency} ecommerce={ecommerce} />,
              },
            ]}
          />

          <PageSection title="Harcama nereye gitti?">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <ShareChart
                title="Yerleşim"
                data={breakdownRows(bundle.metaBreakdowns, "placement")}
                total={cur.spend}
                format="money"
                currency={currency}
              />
              <BarList
                title={countryRows.length > 0 ? "Ülke" : "Bölge"}
                data={geoSpendRows}
                format="money"
                currency={currency}
                color="var(--panel-meta)"
              />
              <BarList
                title="Yaş"
                data={sortAgeRows(breakdownRows(bundle.metaBreakdowns, "age"))}
                format="money"
                currency={currency}
                color="var(--panel-meta)"
                keepOrder
                initial={7}
              />
            </div>
          </PageSection>

          {hasFunnel ? (
            <PanelCard title="Satın alma hunisi" icon={Filter}>
              <div className="grid gap-3 sm:grid-cols-4">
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
                    <div key={label} className="rounded-xl bg-[var(--ads-soft)] px-4 py-3">
                      <p className="text-[13px] text-zinc-600">{label}</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-zinc-900">
                        {formatNumber(value)}
                      </p>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, (value / max) * 100)}%`,
                            background: "var(--panel-meta)",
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
            </PanelCard>
          ) : null}
        </>
      )}
    </BrandPage>
  );
}
