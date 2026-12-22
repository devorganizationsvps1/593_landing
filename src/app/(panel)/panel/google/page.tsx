import { headers } from "next/headers";
import { MetricsCard, Notice, PageSection, PageToolbar } from "@/components/panel/brand/BrandUi";
import { CampaignReportTable } from "@/components/panel/CampaignReportTable";
import { TimezoneNotice } from "@/components/panel/TimezoneNotice";
import { DataTable } from "@/components/panel/ds";
import {
  BarList,
  CompareBarChart,
  CompareTrendChart,
  ShareChart,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { GOOGLE_COLOR, deltaPct } from "@/components/panel/ds/chart-theme";
import { loadBrandBudgetPlan } from "@/lib/panel/brand-budget";
import {
  fetchAdsAdGroups,
  fetchAdsCampaignLostShare,
  fetchAdsKeywords,
  fetchAdsSearchTerms,
  type AdsAdGroupRow,
  type AdsCampaignShareRow,
  type AdsKeywordRow,
  type AdsSearchTermRow,
  type AdsTenantType,
} from "@/lib/integrations/google/ads";
import { useMockPanelData } from "@/lib/integrations/tokens";
import { requireBundle } from "@/lib/panel/data";
import { resolveAdsCustomerId } from "@/lib/panel/google-ads-customer-map";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import { rangeEndsToday, resolvePanelDateRange } from "@/lib/panel/period";
import {
  bucketSeries,
  buildPresentation,
  type SeriesPoint,
} from "@/lib/panel/presentation";
import { loadTenantStatus } from "@/lib/panel/tenant-status";
import { derivedMetrics } from "@/lib/panel/mock-data";
import { googleConversionLabel } from "@/lib/panel/classify-conversion";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import { costPerLead, resolveGoogleLeadDemand } from "@/lib/panel/metrics/lead";

function formatAdsCustomerId(id: string): string {
  const digits = id.replace(/\D/g, "");
  if (digits.length !== 10) return id;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function formatSharePct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("tr-TR", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(v);
}

type LiveSlice<T> = {
  rows: T[];
  error: string | null;
};

function settledSlice<T>(r: PromiseSettledResult<T[]>): LiveSlice<T> {
  if (r.status === "fulfilled") return { rows: r.value, error: null };
  return {
    rows: [],
    error: r.reason instanceof Error ? r.reason.message : String(r.reason),
  };
}

async function loadLiveAdsDetail(
  customerId: string | null,
  from: string,
  to: string,
  tenantType: AdsTenantType,
): Promise<{
  campaignShares: LiveSlice<AdsCampaignShareRow>;
  adGroups: LiveSlice<AdsAdGroupRow>;
  keywords: LiveSlice<AdsKeywordRow>;
  searchTerms: LiveSlice<AdsSearchTermRow>;
  skippedReason: string | null;
}> {
  const empty = {
    campaignShares: { rows: [] as AdsCampaignShareRow[], error: null },
    adGroups: { rows: [] as AdsAdGroupRow[], error: null },
    keywords: { rows: [] as AdsKeywordRow[], error: null },
    searchTerms: { rows: [] as AdsSearchTermRow[], error: null },
  };

  if (useMockPanelData()) {
    return { ...empty, skippedReason: "Mock mod — canlı Ads detayı yok" };
  }
  if (!customerId) {
    return { ...empty, skippedReason: "Google Ads hesabı bağlı değil" };
  }

  const [shares, ag, kw, st] = await Promise.allSettled([
    fetchAdsCampaignLostShare({ customerId, from, to }),
    fetchAdsAdGroups({ customerId, from, to, tenantType }),
    fetchAdsKeywords({ customerId, from, to, tenantType }),
    fetchAdsSearchTerms({ customerId, from, to, tenantType }),
  ]);

  return {
    skippedReason: null,
    campaignShares: settledSlice(shares),
    adGroups: settledSlice(ag),
    keywords: settledSlice(kw),
    searchTerms: settledSlice(st),
  };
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

export default async function GooglePage({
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
    requireBundle(slug, { from: range.startDate, to: range.endDate }),
    loadBrandBudgetPlan(slug, { from: range.startDate, to: range.endDate }),
  ]);
  const status = await loadTenantStatus(bundle, budgetPlan);
  const model = buildPresentation(bundle, range.label, status);
  const ch = model.google;
  const ecommerce = model.tenantType === "ecommerce";
  const { current, previous } = bundle;
  const cur = current.account;
  const prev = previous.account;
  const currency = model.currency;
  const hasGoogleData =
    current.campaigns.length > 0 ||
    cur.spend > 0 ||
    cur.impr > 0 ||
    cur.clicks > 0 ||
    (bundle.googleDaily?.length ?? 0) > 0;
  const unknown = ch.status === "unknown" && !hasGoogleData;
  const d = derivedMetrics(cur);
  const dPrev = derivedMetrics(prev);

  const adsCustomerId = resolveAdsCustomerId({
    slug: bundle.tenant.slug,
    name: bundle.tenant.name,
    mapping: bundle.tenant.mapping,
  });
  const adsDisabled = isIntegrationDisabled(bundle.tenant, "google_ads");
  const live = await loadLiveAdsDetail(
    adsDisabled ? null : adsCustomerId,
    range.startDate,
    range.endDate,
    bundle.tenant.type,
  );
  if (adsDisabled) live.skippedReason = "Google Ads bu markada kapalı";

  const series = bucketSeries(bundle.googleDaily ?? [], range.startDate, range.endDate);
  const prevSeries = bucketSeries(
    bundle.prevDaily?.google ?? [],
    previous.from,
    previous.to,
  );

  // Yalnızca yayındaki (ENABLED) kampanyalar — canlı liste varsa ona göre.
  const enabledIds = new Set(
    live.campaignShares.error ? [] : live.campaignShares.rows.map((r) => r.campaignId),
  );
  const campaigns = current.campaigns.filter((c) =>
    enabledIds.size > 0 ? enabledIds.has(c.campaignId ?? "") : c.spend > 0,
  );
  const prevByName = new Map(
    previous.campaigns.map((c) => [c.campaignId ?? c.campaign, c] as const),
  );

  const demand = ecommerce
    ? null
    : resolveGoogleLeadDemand(
        bundle.conversions.filter((c) => c.source === "Google Ads"),
        cur.conv,
      );
  const shownConv = demand ? demand.qualified : cur.conv;
  const shownCpl = costPerLead(cur.spend, shownConv);
  const convComparable = demand ? demand.comparable : true;
  const pageVisits = demand?.pageVisits ?? 0;
  const convByLabel = new Map<string, number>();
  for (const c of bundle.conversions) {
    if (c.source !== "Google Ads" || c.dupeFlag || c.count <= 0) continue;
    if (ecommerce && !c.primary) continue;
    if (!ecommerce && googleConversionLabel(c.name) === "Randevu sayfası ziyareti") {
      continue;
    }
    const label = ecommerce ? c.name : googleConversionLabel(c.name);
    convByLabel.set(label, (convByLabel.get(label) ?? 0) + c.count);
  }
  const convActions = [...convByLabel.entries()].map(([name, value]) => ({
    name,
    value,
  }));
  const allConv = cur.allConv ?? null;

  const resultLabel = ecommerce ? "Satış" : "Nitelikli dönüşüm";
  const costLabel = ecommerce ? "Satış maliyeti" : "Nitelikli dönüşüm maliyeti";
  const reasons = ch.reasons;
  const prevCpl = convComparable ? costPerLead(prev.spend, prev.conv) : null;
  const cplDelta =
    shownCpl != null && prevCpl != null ? deltaPct(shownCpl, prevCpl) : null;
  const ps = compareOn ? prevSeries : [];
  const dSpend = compareOn ? deltaPct(cur.spend, prev.spend) : null;
  const dConv =
    compareOn && convComparable ? deltaPct(shownConv, prev.conv) : null;
  const dCpl = compareOn ? cplDelta : null;
  const partialToday = rangeEndsToday(range.endDate);
  const lastSyncLabel = bundle.lastCheckAt
    ? new Intl.DateTimeFormat("tr-TR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Europe/Istanbul",
      }).format(new Date(bundle.lastCheckAt))
    : null;

  const accountNote = adsCustomerId
    ? `Bağlı hesap: ${formatAdsCustomerId(adsCustomerId)}`
    : "Google Ads hesabı eşleşmemiş. Ajans panelinden müşteri numarası bağlanmalı.";

  return (
    <div className="space-y-5">
      <PageToolbar label={`${range.label}${lastSyncLabel ? ` · Son güncelleme ${lastSyncLabel}` : ""}`} />

      {unknown ? (
        <Notice>
          <p className="font-medium text-panel-fg">Google Ads verisi alınamıyor</p>
          <p className="mt-0.5">{reasons.length > 0 ? reasons.join(" · ") : "Metrikler 0 olarak yazılmadı."}</p>
          {!adsCustomerId ? <p className="mt-0.5">{accountNote}</p> : null}
        </Notice>
      ) : (
        <>
          <TimezoneNotice
            platform="Google Ads"
            timeZone={bundle.tenant.mapping.adsTimezone}
          />

          {reasons.length > 0 && ch.status !== "ok" ? <Notice tone="warn">{reasons.join(" · ")}</Notice> : null}

          <MetricsCard
            main={[
              { label: "Harcama", value: formatTry(cur.spend, currency), delta: dSpend, neutral: true },
              {
                label: resultLabel,
                value: ecommerce ? formatNumber(shownConv, 0) : formatLead(shownConv),
                delta: dConv,
              },
              ecommerce
                ? {
                    label: "Getiri (ROAS)",
                    value: cur.spend > 0 ? `${formatNumber(d.roas, 2)}x` : null,
                    delta: compareOn && cur.spend > 0 && prev.spend > 0 ? deltaPct(d.roas, dPrev.roas) : null,
                  }
                : {
                    label: costLabel,
                    value: shownCpl != null ? formatTry(shownCpl, currency) : null,
                    delta: dCpl,
                    invert: true,
                  },
            ]}
            rest={[
              { label: "Gösterim", value: formatNumber(cur.impr) },
              { label: "Tıklama", value: formatNumber(cur.clicks) },
              { label: "Tıklama oranı", value: formatRate(d.ctr) },
              { label: "Tüm dönüşümler", value: allConv != null ? formatLead(allConv) : null },
            ]}
            note={
              <p className="text-xs">
                {ecommerce
                  ? null
                  : `Nitelikli dönüşüm: telefon, form ve arama. Sayfa ziyareti lead sayılmaz${
                      pageVisits > 0 ? ` (${formatLead(pageVisits)} ziyaret)` : ""
                    }. `}
                {accountNote}
              </p>
            }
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
            />
            <CompareBarChart
              title={`Günlük ${resultLabel.toLowerCase()}`}
              data={cmp(series, ps, "conv")}
              format="count"
              total={convComparable ? shownConv : null}
              delta={dConv}
              lastIsPartial={partialToday}
              variant="light"
              color="var(--panel-google)"
              height={230}
            />
          </div>

          <PageSection title="Yayındaki kampanyalar" note="Sıralamak için sütun başlığına tıklayın.">
            <CampaignReportTable
              rows={campaigns.map((c) => ({
                ...c,
                prev: prevByName.get(c.campaignId ?? c.campaign) ?? null,
              }))}
              currency={currency}
              ecommerce={ecommerce}
              compare={compareOn}
              resultLabel={resultLabel}
              costLabel={costLabel}
            />
          </PageSection>

          {!live.skippedReason &&
          !live.campaignShares.error &&
          live.campaignShares.rows.some(
            (r) =>
              (r.rankLostIs ?? 0) > 0 ||
              (r.budgetLostIs ?? 0) > 0 ||
              (r.rankLostTopIs ?? 0) > 0 ||
              (r.budgetLostTopIs ?? 0) > 0,
          ) ? (
            <PageSection
              title="Kaçan gösterim payı"
              note="Yayındaki arama kampanyalarında reklamın gösterilemediği aramaların oranı."
            >
              <DataTable
                headers={[
                  "Kampanya",
                  "Sıralama nedeniyle kaçan",
                  "Sıralama · üst",
                  "Sıralama · mutlak üst",
                  "Bütçe nedeniyle kaçan",
                  "Bütçe · üst",
                  "Bütçe · mutlak üst",
                ]}
                numericCols={[1, 2, 3, 4, 5, 6]}
              >
                {live.campaignShares.rows
                  .filter(
                    (r) =>
                      (r.rankLostIs ?? 0) > 0 ||
                      (r.budgetLostIs ?? 0) > 0 ||
                      (r.rankLostTopIs ?? 0) > 0 ||
                      (r.budgetLostTopIs ?? 0) > 0,
                  )
                  .map((r) => (
                    <tr key={r.campaignId}>
                      <td className="font-medium text-panel-fg">{r.campaign}</td>
                      <td className="num">{formatSharePct(r.rankLostIs)}</td>
                      <td className="num">{formatSharePct(r.rankLostTopIs)}</td>
                      <td className="num">{formatSharePct(r.rankLostAbsTopIs)}</td>
                      <td className="num">{formatSharePct(r.budgetLostIs)}</td>
                      <td className="num">{formatSharePct(r.budgetLostTopIs)}</td>
                      <td className="num">{formatSharePct(r.budgetLostAbsTopIs)}</td>
                    </tr>
                  ))}
              </DataTable>
            </PageSection>
          ) : null}

          <PageSection title="Dönüşümler ve aramalar">
            <div className="gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
              <ShareChart title="Dönüşüm türleri" data={convActions} total={shownConv} delta={dConv} />
              {live.skippedReason ? null : (
                <>
                  <BarList
                    title="Reklam gruplarına göre harcama"
                    data={live.adGroups.rows.map((r) => ({ name: r.adGroup, value: Math.round(r.spend) }))}
                    format="money"
                    currency={currency}
                    color={GOOGLE_COLOR}
                  />
                  <BarList
                    title="En çok tıklanan arama terimleri"
                    data={live.searchTerms.rows.map((r) => ({ name: r.searchTerm, value: r.clicks }))}
                    color={GOOGLE_COLOR}
                  />
                  <BarList
                    title="En çok tıklanan anahtar kelimeler"
                    data={live.keywords.rows.map((r) => ({ name: r.keyword, value: r.clicks }))}
                    color={GOOGLE_COLOR}
                  />
                  <BarList
                    title="Anahtar kelimelere göre dönüşüm"
                    data={live.keywords.rows.map((r) => ({ name: r.keyword, value: Math.round(r.conv * 10) / 10 }))}
                    format="count1"
                    color={GOOGLE_COLOR}
                  />
                </>
              )}
            </div>
          </PageSection>
        </>
      )}
    </div>
  );
}
