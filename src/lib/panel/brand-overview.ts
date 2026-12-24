/** Marka kartı ve marka detayı özetinin saf hesapları (veritabanı yok). */
import { addDaysYmd, startOfWeekMondayYmd } from "@/lib/date/tr";
import type { AdProvider, CampaignState, ProviderCampaigns } from "@/lib/panel/campaign-status";
import { googleConversionLabel } from "@/lib/panel/classify-conversion";
import type { MockTenantBundle } from "@/lib/panel/mock-data";
import type { SetupCheckKey, SetupCheckRow, SetupCheckStatus } from "@/lib/panel/setup-checks";

export type BrandCampaignRow = {
  provider: AdProvider;
  id: string;
  name: string;
  thumbnailUrl: string | null;
  /** Dönemde satırı yoksa null (veri yok). */
  spend: number | null;
  conv: number | null;
  /** Dönüşümün türleri, ör. "12 mesaj · 3 form"; ayrıştırılamıyorsa null. */
  convNote: string | null;
  /** Yüzde (1,94 = %1,94); gösterim yoksa null. */
  ctr: number | null;
  state: CampaignState;
  delivering: boolean | null;
};

export function ctrOf(m: { clicks: number; impr: number }): number | null {
  return m.impr > 0 ? (m.clicks / m.impr) * 100 : null;
}

const STATE_RANK: Record<CampaignState, number> = { active: 0, issue: 1, pending: 2, unknown: 3, stopped: 4 };

/** Dönemde harcaması / dönüşümü olan reklam kampanyaları + platformda aktif olanlar. */
export function buildCampaignRows(
  bundle: Pick<MockTenantBundle, "metaCurrent" | "current" | "metaAds"> & {
    tenant: Pick<MockTenantBundle["tenant"], "type">;
  },
  platform: ProviderCampaigns,
): BrandCampaignRow[] {
  const keyOf = (provider: AdProvider, id: string) => `${provider}|${id}`;
  const known = new Map(platform.list.map((c) => [keyOf(c.provider, c.id), c]));
  const rows = new Map<string, BrandCampaignRow>();
  for (const provider of ["meta", "google"] as const) {
    const list = provider === "meta" ? bundle.metaCurrent.campaigns : bundle.current.campaigns;
    for (const c of list) {
      const id = c.campaignId || c.campaign;
      const k = keyOf(provider, id);
      const p = known.get(k);
      if (c.spend <= 0 && c.conv <= 0 && p?.state !== "active") continue;
      rows.set(k, {
        provider,
        id,
        name: c.campaign,
        thumbnailUrl:
          provider === "meta"
            ? (bundle.metaAds
                .filter((a) => a.campaignId === id)
                .map((a) => a.thumbnailUrl || a.imageUrl)
                .find(Boolean) ?? null)
            : null,
        spend: c.spend,
        conv: c.conv,
        convNote:
          provider === "meta" && bundle.tenant.type === "lead" && c.conv > 0
            ? [
                c.messages ? `${formatCount(c.messages)} mesaj` : null,
                c.formLeads ? `${formatCount(c.formLeads)} form` : null,
              ]
                .filter(Boolean)
                .join(" · ") || null
            : null,
        ctr: ctrOf(c),
        // Durumlar okunduysa listede olmayan kampanya kaldırılmıştır; adı kimlik yerine
        // geçen eski satır eşleştirilemez.
        state:
          p?.state ??
          (platform.known.includes(provider) && c.campaignId && c.campaignId !== c.campaign
            ? "stopped"
            : "unknown"),
        delivering: p?.delivering ?? null,
      });
    }
  }
  for (const [k, c] of known) {
    if (rows.has(k) || c.state !== "active") continue;
    rows.set(k, {
      provider: c.provider,
      id: c.id,
      name: c.name,
      thumbnailUrl: null,
      spend: null,
      conv: null,
      convNote: null,
      ctr: null,
      state: c.state,
      delivering: c.delivering,
    });
  }
  return [...rows.values()].sort(
    (a, b) =>
      STATE_RANK[a.state] - STATE_RANK[b.state] ||
      (b.spend ?? 0) - (a.spend ?? 0) ||
      a.name.localeCompare(b.name, "tr"),
  );
}

const formatCount = (n: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(n);

type AccountTotals = { spend: number; conv: number; clicks: number; impr: number };
export type BrandTotals = { spend: number; conv: number; clicks: number; ctr: number | null };

/** Meta + Google hesap toplamı; null kanal "veri yok" demektir ve toplama girmez. */
export function totalsOf(meta: AccountTotals | null, google: AccountTotals | null): BrandTotals | null {
  const known = [meta, google].filter((x) => x != null);
  if (known.length === 0) return null;
  const sum = (key: keyof AccountTotals) => known.reduce((s, x) => s + x[key], 0);
  const clicks = sum("clicks");
  return { spend: sum("spend"), conv: sum("conv"), clicks, ctr: ctrOf({ clicks, impr: sum("impr") }) };
}

export type ConversionPart = { provider: AdProvider; label: string; count: number };

/**
 * Dönüşüm toplamının türleri. Meta: lead markada başlayan mesajlaşma + form,
 * e-ticarette satın alma. Google: panelde sayılan dönüşüm işlemleri. Parçaların
 * toplamı kanal toplamına eşittir; ayrıştırılamayan kısım "Türü bilinmeyen" olur.
 */
export function conversionParts(
  bundle: Pick<MockTenantBundle, "metaCurrent" | "current" | "conversions"> & {
    tenant: Pick<MockTenantBundle["tenant"], "type">;
  },
): ConversionPart[] {
  const out: ConversionPart[] = [];
  const add = (provider: AdProvider, parts: Array<[string, number]>, total: number) => {
    const by = new Map<string, number>();
    for (const [label, count] of parts) by.set(label, (by.get(label) ?? 0) + count);
    const rest = total - parts.reduce((s, [, n]) => s + n, 0);
    if (rest > 0.05) by.set("Türü bilinmeyen", rest);
    for (const [label, count] of [...by].sort((a, b) => b[1] - a[1])) {
      if (count > 0) out.push({ provider, label, count });
    }
  };
  const lead = bundle.tenant.type === "lead";
  const meta = bundle.metaCurrent.account;
  add(
    "meta",
    lead ? [["WhatsApp / mesaj", meta.messages ?? 0], ["Form", meta.formLeads ?? 0]] : [["Satın alma", meta.conv]],
    meta.conv,
  );
  add(
    "google",
    bundle.conversions
      .filter((c) => c.source === "Google Ads" && c.primary)
      .map((c) => [lead ? googleConversionLabel(c.name) : "Satın alma", c.count]),
    bundle.current.account.conv,
  );
  return out;
}

/** Bugünün saatlik harcamasını günlük seriye yazar (kart ve tabloyla aynı kural). */
export function withTodaySpend(
  daily: MockTenantBundle["dailySpend"],
  today: string,
  hourly: Partial<Record<AdProvider, number>>,
): MockTenantBundle["dailySpend"] {
  if (hourly.meta == null && hourly.google == null) return daily;
  const row = daily.find((d) => d.date === today);
  const meta = hourly.meta ?? row?.meta ?? 0;
  const google = hourly.google ?? row?.google ?? 0;
  return [
    ...daily.filter((d) => d.date !== today),
    { ...row, date: today, meta, google, total: meta + google },
  ];
}

/** null: o günün verisi henüz çekilmedi. */
export type TrendPoint = { date: string; spend: number | null; conv: number | null };

/** Dönemin her günü. Satırı olmayan gün, `through` gününe kadar 0, sonrası null. */
export function dailyTrend(
  daily: MockTenantBundle["dailySpend"],
  from: string,
  to: string,
  through: string | null,
): TrendPoint[] {
  const by = new Map(daily.map((d) => [d.date, d]));
  const out: TrendPoint[] = [];
  for (let date = from; date <= to; date = addDaysYmd(date, 1)) {
    const d = by.get(date);
    const empty = through && date <= through ? 0 : null;
    out.push({
      date,
      spend: d?.total ?? empty,
      conv: d ? (d.metaConv ?? 0) + (d.googleConv ?? 0) : empty,
    });
  }
  return out;
}

/** Pazartesi başlayan haftalar; ilk hafta dönem başından başlar. */
export function weeklyTrend(days: TrendPoint[]): TrendPoint[] {
  const plus = (a: number | null, b: number | null) => (a == null ? b : a + (b ?? 0));
  const out = new Map<string, TrendPoint>();
  for (const d of days) {
    const week = startOfWeekMondayYmd(d.date);
    const p = out.get(week);
    if (p) {
      p.spend = plus(p.spend, d.spend);
      p.conv = plus(p.conv, d.conv);
    } else out.set(week, { ...d });
  }
  return [...out.values()];
}

export type SetupStep = { key: string; label: string; status: SetupCheckStatus; detail: string | null };

/** Otomatik kurulum kontrolleri + hesap eşleşmeleri, müşteri girişi, bütçe planı. */
export function buildSetupSteps(opts: {
  checks: SetupCheckRow[];
  /** Markada beklenen kontroller; henüz çalışmamış olan "kontrol edilemedi" sayılır. */
  expected: { key: SetupCheckKey; label: string }[];
  /** getBrandMissingIntegrations çıktısı. */
  missing: string[];
}): { steps: SetupStep[]; pct: number } {
  const accounts = opts.missing.filter((m) => m !== "müşteri" && m !== "bütçe");
  const steps: SetupStep[] = [
    ...opts.expected.map(({ key, label }): SetupStep => {
      const row = opts.checks.find((c) => c.key === key);
      return { key, label, status: row?.status ?? "unknown", detail: row ? row.detail : "Kontrol henüz çalışmadı" };
    }),
    {
      key: "accounts",
      label: accounts.length ? `Hesap eşleşmesi: ${accounts.join(", ")}` : "Hesap eşleşmeleri",
      status: accounts.length ? "missing" : "ok",
      detail: accounts.length ? "Ayarlar sekmesinden tanımlanır" : null,
    },
    {
      key: "client",
      label: "Müşteri girişi",
      status: opts.missing.includes("müşteri") ? "missing" : "ok",
      detail: null,
    },
    {
      key: "budget",
      label: "Bütçe planı",
      status: opts.missing.includes("bütçe") ? "missing" : "ok",
      detail: null,
    },
  ];
  const ok = steps.filter((s) => s.status === "ok").length;
  return { steps, pct: Math.round((ok / steps.length) * 100) };
}
