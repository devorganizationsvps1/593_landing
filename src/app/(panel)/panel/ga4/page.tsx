import { headers } from "next/headers";
import {
  BarList,
  CompareTrendChart,
  ShareChart,
  type ComparePoint,
} from "@/components/panel/ds/viz";
import { MetricsCard, Notice, PageToolbar, type Metric } from "@/components/panel/brand/BrandUi";
import { deltaPct } from "@/components/panel/ds/chart-theme";
import { requireBundle } from "@/lib/panel/data";
import { resolveGa4PropertyId } from "@/lib/panel/ga4-property-map";
import { isIntegrationDisabled } from "@/lib/panel/integrations";
import { resolvePanelDateRange } from "@/lib/panel/period";
import { loadTenantStatus } from "@/lib/panel/tenant-status";
import {
  fetchGa4Snapshot,
  type Ga4KeyEventRow,
} from "@/lib/integrations/google/ga4";
import { useMockPanelData } from "@/lib/integrations/tokens";
import { formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import { ga4ChannelLabel, ga4LandingLabel } from "@/lib/i18n/ga4-channels";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { rangeEndsToday } from "@/lib/panel/period";
import type {
  MockGa4DailyPoint,
  MockGa4Overview,
  MockGa4Row,
} from "@/lib/panel/mock-data";

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const TR_MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
function dayLabel(ymd: string): string {
  return `${Number(ymd.slice(8, 10))} ${TR_MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
}

/** Bu dönem günlükleri önceki dönemle aynı sırada eşler. */
function compare(
  cur: MockGa4DailyPoint[],
  prev: MockGa4DailyPoint[],
  key: keyof Omit<MockGa4DailyPoint, "date">,
): ComparePoint[] {
  return cur.map((p, i) => ({
    label: dayLabel(p.date),
    current: Number(p[key] ?? 0),
    previous: prev[i] ? Number(prev[i]![key] ?? 0) : null,
  }));
}

function pctDelta(
  cur: number,
  prev: MockGa4Overview | null | undefined,
  key: keyof MockGa4Overview,
  compareOn: boolean,
) {
  if (!compareOn || !prev) return null;
  const p = prev[key];
  return typeof p === "number" ? deltaPct(cur, p) : null;
}

export default async function Ga4Page({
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
  const bundle = await requireBundle(slug, {
    from: range.startDate,
    to: range.endDate,
  });
  const { tenant, syncJobs } = bundle;
  const ecommerce = tenant.type === "ecommerce";
  const ga4Job = syncJobs.find((j) => j.service === "ga4");
  const ga4Property =
    resolveGa4PropertyId(tenant) || tenant.mapping.ga4PropertyId;
  const status = await loadTenantStatus(bundle, null);

  let ga4: MockGa4Overview = bundle.ga4;
  let ga4Channels: MockGa4Row[] = bundle.ga4Channels;
  let ga4Landings: MockGa4Row[] = bundle.ga4Landings;
  let keyEventsByName: Ga4KeyEventRow[] = [];
  let liveError: string | null = null;
  let mode: "mock" | "live" | "db" | "empty" = useMockPanelData()
    ? "mock"
    : "empty";

  if (!useMockPanelData() && ga4Property && !isIntegrationDisabled(tenant, "ga4")) {
    try {
      const snap = await fetchGa4Snapshot({
        propertyId: ga4Property,
        from: range.startDate,
        to: range.endDate,
        ecommerce,
      });
      ga4 = {
        totalUsers: snap.overview.totalUsers,
        sessions: snap.overview.sessions,
        averageSessionDuration: snap.overview.averageSessionDuration,
        bounceRate: snap.overview.bounceRate,
        screenPageViewsPerSession: snap.overview.screenPageViewsPerSession,
        sessionConversionRate: snap.overview.sessionConversionRate,
        purchaseRevenue: snap.overview.purchaseRevenue,
        transactions: snap.overview.transactions,
      };
      ga4Channels = snap.channels.map((r) => ({
        dimension: r.dimension,
        sessions: r.sessions,
        users: r.users,
        conversions: r.conversions,
      }));
      ga4Landings = snap.landings.map((r) => ({
        dimension: r.dimension,
        sessions: r.sessions,
        users: r.users,
        conversions: r.conversions,
      }));
      keyEventsByName = snap.keyEventsByName;
      mode = "live";
    } catch (err) {
      liveError = err instanceof Error ? err.message : String(err);
      const hasDb =
        bundle.ga4.sessions > 0 || bundle.ga4Channels.length > 0;
      if (hasDb) {
        mode = "db";
      } else {
        ga4Channels = [];
        ga4Landings = [];
        mode = "empty";
      }
    }
  } else if (!useMockPanelData() && !ga4Property) {
    liveError = "GA4 property eşleşmemiş (map / Ayarlar)";
    mode = "empty";
  } else if (useMockPanelData()) {
    mode = "mock";
  }

  const unknown = mode === "empty";
  const daily = bundle.ga4Daily ?? [];
  const prevDaily = bundle.ga4PrevDaily ?? [];
  const prev = bundle.ga4Previous ?? null;
  const convRate = ga4.sessionConversionRate * 100;
  const bounce = ga4.bounceRate * 100;
  const partialToday = rangeEndsToday(range.endDate);
  const channelRows = ga4Channels.map((c) => ({
    name: ga4ChannelLabel(c.dimension),
    value: c.sessions,
    conversions: c.conversions,
  }));
  const landingRows = ga4Landings.map((r) => ({
    name: ga4LandingLabel(r.dimension),
    value: r.sessions,
  }));
  const keyEventRows = keyEventsByName.map((r) => ({
    name: r.eventName,
    value: Math.round(r.keyEvents),
  }));
  const hasKeyEvents = keyEventRows.some((r) => r.value > 0);

  const rest: Metric[] = [
    { label: "Çıkma oranı", value: formatRate(bounce, 1) },
    { label: "Sayfa / oturum", value: formatNumber(ga4.screenPageViewsPerSession, 1) },
  ];
  if (hasKeyEvents) rest.unshift({ label: "Dönüşüm oranı", value: formatRate(convRate) });
  if (ecommerce && ga4.purchaseRevenue != null) {
    rest.push({
      label: "Satın alma geliri",
      value: formatTry(ga4.purchaseRevenue, tenant.currency),
      delta: compareOn && prev?.purchaseRevenue != null ? deltaPct(ga4.purchaseRevenue, prev.purchaseRevenue) : null,
    });
    if (ga4.transactions != null) {
      rest.push({
        label: "Sipariş sayısı",
        value: formatNumber(ga4.transactions),
        delta: compareOn && prev?.transactions != null ? deltaPct(ga4.transactions, prev.transactions) : null,
      });
    }
  }

  return (
    <div className="space-y-5">
      <PageToolbar label={range.label} />

      {unknown ? (
        <Notice>Web sitesi verileri şu an alınamıyor. Bağlantı tamamlanınca burada görünecek.</Notice>
      ) : (
        <>
          <MetricsCard
            main={[
              {
                label: "Kullanıcı",
                value: formatNumber(ga4.totalUsers),
                delta: pctDelta(ga4.totalUsers, prev, "totalUsers", compareOn),
              },
              {
                label: "Oturum",
                value: formatNumber(ga4.sessions),
                delta: pctDelta(ga4.sessions, prev, "sessions", compareOn),
              },
              {
                label: "Ort. oturum süresi",
                value: formatDuration(ga4.averageSessionDuration),
                delta: pctDelta(ga4.averageSessionDuration, prev, "averageSessionDuration", compareOn),
                hint: "dakika:saniye",
              },
            ]}
            rest={rest}
          />

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <CompareTrendChart
              title="Günlük kullanıcı"
              data={compare(daily, compareOn ? prevDaily : [], "users")}
              total={ga4.totalUsers}
              delta={pctDelta(ga4.totalUsers, prev, "totalUsers", compareOn)}
              lastIsPartial={partialToday}
              variant="light"
            />
            <ShareChart
              title="Ziyaretçiler nereden geldi? (oturum)"
              data={channelRows}
              total={ga4.sessions}
              delta={pctDelta(ga4.sessions, prev, "sessions", compareOn)}
            />
          </div>

          <div className="gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
            {landingRows.some((r) => r.value > 0) ? (
              <BarList title="En çok ziyaret edilen açılış sayfaları" data={landingRows} color="var(--panel-ga4)" max={8} />
            ) : null}
            {hasKeyEvents ? (
              <>
                <BarList title="Anahtar etkinlikler" data={keyEventRows} color="var(--panel-ga4)" />
                <BarList
                  title="Kanallara göre anahtar etkinlik"
                  data={channelRows.map((c) => ({ name: c.name, value: Math.round(c.conversions) }))}
                  color="var(--panel-ga4)"
                  max={8}
                />
              </>
            ) : (
              <EmptyState
                title="Dönüşüm ölçümü yok"
                description="Web sitesinde henüz dönüşüm ölçülmüyor. Ölçüm kurulumu tamamlanınca burada görünecek."
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
