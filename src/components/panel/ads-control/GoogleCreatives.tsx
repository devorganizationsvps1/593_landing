"use client";

/**
 * Google reklam içerikleri — her format kendi yapısıyla gösterilir. Arama metin
 * kombinasyonu, PMax öğe grubu, video izlenme, alışveriş ürün üzerinden okunur.
 */
import { useState, type ReactNode } from "react";
import {
  Card,
  dash,
  Findings,
  pct,
  Pills,
  SegmentedBar,
  ShareMeter,
  FindingsRow,
  Td,
  Th,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import { toolChip } from "@/components/panel/ds/buttons";
import type { AdsAsset } from "@/lib/integrations/google/ads-creatives";
import type { AdGoal, TenantKind } from "@/lib/panel/ads-control/core";
import {
  G_FORMAT_LABEL,
  PMAX_ASSET_SPEC,
  type GAdCreative,
  type GAssetGroupCreative,
  type GFormat,
  type GoogleCreatives,
  type GProductCreative,
  type GVideoCreative,
} from "@/lib/panel/ads-control/google-creatives";
import { EBM_LABEL, gMetrics, TBM_LABEL, type GTotals } from "@/lib/panel/ads-control/google-rules";
import type { Finding } from "@/lib/panel/ads-control/rules";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

type Item = { goal: AdGoal; totals: GTotals; findings: Finding[] };
type GoalFilter = "all" | AdGoal;
type Ctx = { kind: TenantKind; currency: string };

const FORMAT_ORDER: GFormat[] = ["search", "pmax", "shopping", "video", "demand_gen", "display", "other"];

/** Her formatın hangi ölçütle okunduğu. */
const FORMAT_NOTE: Record<GFormat, string> = {
  search: "Başlık ve açıklama çeşitliliği, reklam gücü ve CTR. Yalnızca diğer arama reklamlarıyla kıyaslanır.",
  pmax: "Reklam değil öğe grubu okunur: eksik öğeler, reklam gücü ve grubun sonucu. Karışık ağlarda CTR yanıltıcı olduğu için ölçüt sayılmaz.",
  shopping: "Reklam metni yoktur; sonuç ürün başlığı, görseli ve fiyatından gelir. Ürün bazında okunur.",
  video: "İzlenme oranı, izlenme başına maliyet ve videonun ne kadarının izlendiği. CTR ölçüt sayılmaz.",
  demand_gen: "Görsel ve videoların keşif akışındaki ilgisi ve sonucu.",
  display: "Görsel ve metin kombinasyonu. Düşük CTR bu ağda olağandır; arama reklamıyla kıyaslanmaz.",
  other: "Bu tür için Google ayrıntılı içerik verisi sunmuyor.",
};

const STRENGTH: Record<string, { label: string; className: string }> = {
  POOR: { label: "Zayıf", className: "bg-red-50 text-red-700 ring-red-200" },
  AVERAGE: { label: "Ortalama", className: "bg-amber-50 text-amber-900 ring-amber-200" },
  GOOD: { label: "İyi", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  EXCELLENT: { label: "Mükemmel", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
};
const ASSET_LABEL: Record<string, { label: string; className: string }> = {
  BEST: { label: "En iyi", className: "text-emerald-700" },
  GOOD: { label: "İyi", className: "text-emerald-700" },
  LOW: { label: "Düşük", className: "text-red-700" },
  LEARNING: { label: "Öğreniyor", className: "text-zinc-500" },
  PENDING: { label: "Bekliyor", className: "text-zinc-500" },
};
const FIELD_LABEL: Record<string, string> = {
  HEADLINE: "Başlık",
  LONG_HEADLINE: "Uzun başlık",
  DESCRIPTION: "Açıklama",
  BUSINESS_NAME: "İşletme adı",
};
const NETWORK_LABEL: Record<string, string> = {
  SEARCH: "Arama",
  SEARCH_PARTNERS: "Arama ortakları",
  CONTENT: "Görüntülü Ağ",
  YOUTUBE: "YouTube",
  GOOGLE_TV: "Google TV",
  GMAIL: "Gmail",
  DISCOVER: "Keşfet",
  MAPS: "Haritalar",
  GOOGLE_OWNED_CHANNELS: "Google kanalları",
  MIXED: "Karışık (ayrılmamış)",
};
const NETWORK_COLORS = ["#0866FF", "#E37400", "#0891B2", "#9333EA", "#A8A29E"];

const hasWarning = (r: Item) => r.findings.some((f) => f.severity === "critical" || f.severity === "warning");
const ctrOf = (a: AdsAsset) => (a.impr > 0 ? (a.clicks / a.impr) * 100 : null);
const uniqueBy = <T,>(list: T[], key: (t: T) => string) => [...new Map(list.map((x) => [key(x), x])).values()];

export function countCreatives(c: GoogleCreatives, goal: GoalFilter): number {
  return [c.ads, c.assetGroups, c.videos, c.products].reduce(
    (s, list) => s + (list as Item[]).filter((r) => goal === "all" || r.goal === goal).length,
    0,
  );
}

function Strength({ value }: { value: string | null }) {
  const s = value ? STRENGTH[value] : undefined;
  if (!s) return null;
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium ring-1 ${s.className}`}>Reklam gücü: {s.label}</span>;
}

function Metrics({ items }: { items: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]">
      {items.map((m) => (
        <div key={m.label}>
          <dt className="text-xs text-zinc-500">{m.label}</dt>
          <dd className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Satış hedefinde sonuç ölçütleri; diğer hedeflerde dönüşüm gösterilmez. */
function outcome(r: Item, { kind, currency }: Ctx): Array<{ label: string; value: ReactNode }> {
  if (r.goal !== "sales") return [];
  const m = gMetrics(r.totals);
  return [
    { label: "Dönüşüm", value: formatConv(r.totals.conv) },
    kind === "ecommerce"
      ? { label: "ROAS", value: dash(m.roas, (n) => `${formatNumber(n, 2)}x`) }
      : { label: EBM_LABEL, value: dash(m.cpa, (n) => unitMoney(n, currency)) },
  ];
}

function Heading({ title, sub, right }: { title: string; sub: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h4 className="text-sm font-semibold text-zinc-900 [overflow-wrap:anywhere]">{title}</h4>
        <p className="mt-0.5 text-xs text-zinc-500 [overflow-wrap:anywhere]">{sub}</p>
      </div>
      {right}
    </div>
  );
}

function TextAssets({ assets, showLabel, showCtr }: { assets: AdsAsset[]; showLabel: boolean; showCtr: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-200">
          <tr>
            <Th>Metin</Th>
            <Th>Tür</Th>
            {showLabel ? <Th>Google notu</Th> : null}
            <Th right>Gösterim</Th>
            <Th right>Tıklama</Th>
            {showCtr ? <Th right>CTR</Th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {assets.map((a) => {
            const l = a.label ? ASSET_LABEL[a.label] : undefined;
            return (
              <tr key={`${a.id}-${a.fieldType}`}>
                <Td><span className="block w-[16rem] sm:w-[24rem]">{a.text}</span></Td>
                <Td><span className="whitespace-nowrap text-zinc-600">{FIELD_LABEL[a.fieldType] ?? "Metin"}</span></Td>
                {showLabel ? <Td><span className={l?.className ?? "text-zinc-400"}>{l?.label ?? "–"}</span></Td> : null}
                <Td right>{formatNumber(a.impr)}</Td>
                <Td right>{formatNumber(a.clicks)}</Td>
                {showCtr ? <Td right>{pct(ctrOf(a))}</Td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Media({ assets, showCtr = true }: { assets: AdsAsset[]; showCtr?: boolean }) {
  return (
    <ul className="flex gap-3 overflow-x-auto pb-1">
      {assets.map((a) => (
        <li key={`${a.id}-${a.fieldType}`} className="w-32 shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={a.imageUrl ?? `https://i.ytimg.com/vi/${encodeURIComponent(a.videoId ?? "")}/mqdefault.jpg`}
            alt={a.text ?? (a.videoId ? "Reklam videosu" : "Reklam görseli")}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-24 w-32 rounded-lg bg-zinc-100 object-contain"
          />
          <p className="mt-1 text-[11px] tabular-nums text-zinc-600">
            {a.videoId ? "Video · " : ""}
            {a.impr > 0 ? `${formatNumber(a.impr)} gösterim` : "Gösterim yok"}
          </p>
          {showCtr && a.impr > 0 && !a.videoId ? <p className="text-[11px] tabular-nums text-zinc-500">CTR {pct(ctrOf(a))}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function AssetDetails({
  assets,
  summary,
  showLabel = false,
  showCtr = true,
}: {
  assets: AdsAsset[];
  summary: string;
  showLabel?: boolean;
  /** PMax karışık ağlarda sunulduğu için öğe CTR'ı gösterilmez. */
  showCtr?: boolean;
}) {
  const byImpr = [...assets].sort((a, b) => b.impr - a.impr);
  const media = byImpr.filter((a) => a.imageUrl || a.videoId);
  const text = byImpr.filter((a) => a.text && !a.imageUrl && !a.videoId);
  if (media.length === 0 && text.length === 0) return null;
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium text-zinc-700 hover:text-zinc-900">{summary}</summary>
      <div className="mt-3 space-y-3">
        {media.length > 0 ? <Media assets={media} showCtr={showCtr} /> : null}
        {text.length > 0 ? <TextAssets assets={text} showLabel={showLabel && text.some((a) => a.label)} showCtr={showCtr} /> : null}
        <p className="text-xs text-zinc-500">
          Bir gösterimde birden çok öğe birlikte sunulur; satırlar toplanmaz.
        </p>
      </div>
    </details>
  );
}

function hostOf(url: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Arama sonucu önizlemesi: sabitlenmiş başlıklar önce, sonra en çok gösterilenler. */
function SearchPreview({ ad }: { ad: GAdCreative }) {
  const c = ad.content;
  if (!c || c.headlines.length === 0) return null;
  const pick = (list: typeof c.headlines, type: string, n: number) => {
    const impr = new Map(ad.assets.filter((a) => a.fieldType === type).map((a) => [a.text, a.impr]));
    const slots: Array<string | undefined> = Array.from({ length: n }, (_, i) =>
      list.find((t) => t.pinned === `${type}_${i + 1}`)?.text,
    );
    const rest = list
      .filter((t) => !t.pinned)
      .sort((a, b) => (impr.get(b.text) ?? 0) - (impr.get(a.text) ?? 0))
      .map((t) => t.text);
    return slots.map((s) => s ?? rest.shift()).filter((s): s is string => !!s);
  };
  return (
    <figure className="rounded-xl border border-zinc-200 bg-white p-4">
      <p className="text-xs text-zinc-600 [overflow-wrap:anywhere]">
        <span className="font-semibold text-zinc-900">Sponsorlu</span>{" "}
        {[hostOf(c.finalUrl), ...c.paths].filter(Boolean).join(" › ")}
      </p>
      <p className="mt-1 text-lg leading-snug text-[#1a0dab]">{pick(c.headlines, "HEADLINE", 3).join(" | ")}</p>
      <p className="mt-1 text-sm text-zinc-700">{pick(c.descriptions, "DESCRIPTION", 2).join(" ")}</p>
      <figcaption className="mt-3 text-[11px] text-zinc-500">
        Örnek kombinasyon. Google her aramada başlıkları farklı dizebilir.
      </figcaption>
    </figure>
  );
}

function AdCard({ ad, ctx }: { ad: GAdCreative; ctx: Ctx }) {
  const m = gMetrics(ad.totals);
  const search = ad.format === "search";
  const c = ad.content;
  const images = uniqueBy(ad.assets.filter((a) => a.imageUrl || a.videoId), (a) => a.id);
  const text = uniqueBy(ad.assets.filter((a) => a.text && !a.imageUrl && !a.videoId), (a) => `${a.id}-${a.fieldType}`);
  const metrics = [
    { label: "Maliyet", value: formatTry(ad.totals.cost, ctx.currency) },
    ...outcome(ad, ctx),
    { label: "CTR", value: pct(m.ctr) },
    { label: TBM_LABEL, value: dash(m.cpc, (n) => unitMoney(n, ctx.currency)) },
    { label: "Gösterim", value: formatNumber(ad.totals.impr) },
  ];
  // Metrikli öğe gelmediyse reklamdaki metinler yine de okunabilsin.
  const plain = text.length === 0 && c ? [...c.headlines, ...c.descriptions] : [];
  return (
    <article className="space-y-4 px-4 py-5 sm:px-5">
      <Heading
        title={ad.adGroup || ad.name}
        sub={ad.campaign}
        right={<Strength value={c?.adStrength ?? null} />}
      />
      <div className={search && c?.headlines.length ? "grid items-start gap-5 lg:grid-cols-2" : "space-y-4"}>
        {search ? <SearchPreview ad={ad} /> : null}
        {!search && images.length > 0 ? <Media assets={images} /> : null}
        {!search && images.length === 0 && c && c.images.length > 0 ? (
          <ul className="flex gap-3 overflow-x-auto pb-1">
            {[...new Set(c.images)].map((src) => (
              <li key={src} className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="Reklam görseli" loading="lazy" referrerPolicy="no-referrer" className="h-28 w-auto rounded-lg bg-zinc-100" />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="space-y-4">
          <Metrics items={metrics} />
          {ad.findings.length > 0 ? <Findings items={ad.findings} fluid /> : null}
        </div>
      </div>
      {text.length > 0 ? (
        <AssetDetails
          assets={text}
          showLabel
          summary={
            search && c
              ? `${c.headlines.length} başlık ve ${c.descriptions.length} açıklamanın performansı`
              : `${text.length} metnin performansı`
          }
        />
      ) : plain.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-zinc-700 hover:text-zinc-900">Reklamdaki {plain.length} metin</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700">
            {plain.map((t, i) => <li key={i}>{t.text}</li>)}
          </ul>
        </details>
      ) : null}
    </article>
  );
}

function AssetGroupCard({ group: g, ctx }: { group: GAssetGroupCreative; ctx: Ctx }) {
  const assets = g.assets;
  return (
    <article className="space-y-4 px-4 py-5 sm:px-5">
      <Heading title={g.name} sub={g.campaign} right={<Strength value={g.adStrength} />} />
      <Metrics
        items={[
          { label: "Maliyet", value: formatTry(g.totals.cost, ctx.currency) },
          ...outcome(g, ctx),
          { label: "Tıklama", value: formatNumber(g.totals.clicks) },
          { label: "Gösterim", value: formatNumber(g.totals.impr) },
        ]}
      />
      {assets && assets.length > 0 ? (
        <ul aria-label="Öğe doluluğu" className="flex flex-wrap gap-2">
          {PMAX_ASSET_SPEC.map((s) => {
            const n = assets.filter((a) => a.fieldType === s.type).length;
            const tone = n < s.min ? "bg-red-50 text-red-700" : n === 0 ? "bg-amber-50 text-amber-900" : "bg-zinc-100 text-zinc-700";
            return (
              <li key={s.type} className={`rounded-lg px-2.5 py-1.5 text-xs tabular-nums ${tone}`}>
                {s.label} <span className="font-semibold">{n}/{s.max}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {g.findings.length > 0 ? <Findings items={g.findings} fluid /> : null}
      {assets ? <AssetDetails assets={assets} summary={`${assets.length} öğenin performansı`} showCtr={false} /> : null}
    </article>
  );
}

function VideoCard({ video: v, ctx }: { video: GVideoCreative; ctx: Ctx }) {
  return (
    <article className="grid gap-4 px-4 py-5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:px-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`https://i.ytimg.com/vi/${encodeURIComponent(v.videoId)}/mqdefault.jpg`}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className="aspect-video w-full rounded-xl bg-zinc-100 object-cover"
      />
      <div className="space-y-4">
        <Heading title={v.title} sub={`${v.campaign}${v.durationSec ? ` · ${v.durationSec} sn` : ""}`} />
        <Metrics
          items={[
            { label: "Maliyet", value: formatTry(v.totals.cost, ctx.currency) },
            { label: "İzlenme", value: v.views > 0 ? formatNumber(v.views) : "–" },
            { label: "İzlenme oranı", value: pct(v.views > 0 && v.totals.impr > 0 ? (v.views / v.totals.impr) * 100 : null, 1) },
            { label: "İzlenme maliyeti", value: v.views > 0 ? unitMoney(v.totals.cost / v.views, ctx.currency) : "–" },
            { label: "Gösterim", value: formatNumber(v.totals.impr) },
            ...outcome(v, ctx),
          ]}
        />
        {v.quartiles ? (
          <div>
            <p className="text-xs text-zinc-500">Gösterimlerin videonun ne kadarına ulaştığı</p>
            <ol className="mt-1.5 grid max-w-md grid-cols-4 gap-2">
              {v.quartiles.map((q, i) => (
                <li key={i} className="text-xs tabular-nums text-zinc-600">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
                    <span className="block h-full rounded-full bg-[#9333EA]" style={{ width: `${Math.min(100, q)}%` }} />
                  </span>
                  <span className="mt-1 block">{["%25'i", "Yarısı", "%75'i", "Tamamı"][i]}</span>
                  <span className="font-semibold text-zinc-900">%{formatNumber(q, 0)}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {v.findings.length > 0 ? <Findings items={v.findings} fluid /> : null}
      </div>
    </article>
  );
}

function ProductsTable({ rows, ctx }: { rows: GProductCreative[]; ctx: Ctx }) {
  const total = rows.reduce((s, r) => s + r.totals.cost, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>Ürün</Th>
            <Th right>Maliyet</Th>
            <Th right>Tıklama</Th>
            <Th right>{TBM_LABEL}</Th>
            <Th right>Dönüşüm</Th>
            {ctx.kind === "ecommerce" ? <Th right>Ciro</Th> : null}
            <Th right>{ctx.kind === "ecommerce" ? "ROAS" : EBM_LABEL}</Th>
          </tr>
        </thead>
        {rows.map((r) => {
          const m = gMetrics(r.totals);
          return (
            <tbody key={r.id} className="border-t border-zinc-100">
              <tr>
                <Td>
                  <p className="w-[14rem] font-medium sm:w-[22rem]">{r.title}</p>
                  <p className="text-xs text-zinc-500">{r.itemId} · {r.campaign}</p>
                </Td>
                <Td right>
                  {formatTry(r.totals.cost, ctx.currency)}
                  <ShareMeter share={total > 0 ? (r.totals.cost / total) * 100 : 0} />
                </Td>
                <Td right>{formatNumber(r.totals.clicks)}</Td>
                <Td right>{dash(m.cpc, (n) => unitMoney(n, ctx.currency))}</Td>
                <Td right>{formatConv(r.totals.conv)}</Td>
                {ctx.kind === "ecommerce" ? <Td right>{formatTry(r.totals.convValue, ctx.currency)}</Td> : null}
                <Td right>
                  {ctx.kind === "ecommerce"
                    ? dash(m.roas, (n) => `${formatNumber(n, 2)}x`)
                    : dash(m.cpa, (n) => unitMoney(n, ctx.currency))}
                </Td>
              </tr>
              <FindingsRow colSpan={ctx.kind === "ecommerce" ? 7 : 6} items={r.findings} />
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

const PAGE = 12;

/** Harcamaya göre sıralı liste; ilk sayfa sonrası düğmeyle açılır. */
function Section<R extends Item & { id: string }>({
  title,
  rows,
  note,
  children,
}: {
  title: string;
  rows: R[];
  note?: string;
  children: (shown: R[]) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => b.totals.cost - a.totals.cost);
  const shown = all ? sorted : sorted.slice(0, PAGE);
  return (
    <Card title={`${title} · ${rows.length}`} note={note} flush>
      {children(shown)}
      {shown.length < rows.length ? (
        <div className="border-t border-zinc-100 px-5 py-3 text-center">
          <button type="button" onClick={() => setAll(true)} className={toolChip()}>
            Kalan {rows.length - shown.length} kaydı göster
          </button>
        </div>
      ) : null}
    </Card>
  );
}

function PmaxNetworks({ rows, currency }: { rows: GoogleCreatives["networks"]; currency: string }) {
  const byNet = new Map<string, number>();
  for (const r of rows) byNet.set(r.network, (byNet.get(r.network) ?? 0) + r.spend);
  const sorted = [...byNet].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) return null;
  const head = sorted.slice(0, 4);
  const rest = sorted.slice(4).reduce((s, [, v]) => s + v, 0);
  return (
    <Card title="PMax bütçesi nerede harcandı">
      <SegmentedBar
        ariaLabel="PMax maliyetinin ağlara dağılımı"
        format={(v) => formatTry(v, currency)}
        showLegend
        segments={[
          ...head.map(([net, value], i) => ({ key: net, label: NETWORK_LABEL[net] ?? "Diğer", value, color: NETWORK_COLORS[i]! })),
          { key: "rest", label: "Diğer ağlar", value: rest, color: NETWORK_COLORS[4]! },
        ]}
      />
    </Card>
  );
}

export function GoogleCreativesView({
  creatives,
  goal,
  onlyWarnings,
  kind,
  currency,
}: {
  creatives: GoogleCreatives;
  goal: GoalFilter;
  onlyWarnings: boolean;
  kind: TenantKind;
  currency: string;
}) {
  const [picked, setPicked] = useState<GFormat | null>(null);
  const inGoal = <R extends { goal: AdGoal }>(rows: R[]) => rows.filter((r) => goal === "all" || r.goal === goal);
  const ads = inGoal(creatives.ads);
  const assetGroups = inGoal(creatives.assetGroups);
  const videos = inGoal(creatives.videos);
  const products = inGoal(creatives.products);

  const present = new Set<GFormat>([
    ...ads.map((a) => a.format),
    ...videos.map((v) => v.format),
    ...products.map((p) => p.format),
    ...(assetGroups.length > 0 ? (["pmax"] as const) : []),
  ]);
  const formats = FORMAT_ORDER.filter((f) => present.has(f));
  const format = picked && present.has(picked) ? picked : formats[0];
  if (!format) {
    return <p className="rounded-2xl border border-zinc-200 bg-white px-5 py-4 text-sm text-zinc-500">Bu dönemde reklam içeriği verisi yok.</p>;
  }

  const ctx: Ctx = { kind, currency };
  const pick = <R extends Item & { format?: GFormat }>(rows: R[]) =>
    rows.filter((r) => (r.format ?? "pmax") === format && (!onlyWarnings || hasWarning(r)));
  const list = { ads: pick(ads), groups: format === "pmax" ? pick(assetGroups) : [], videos: pick(videos), products: pick(products) };
  const empty = Object.values(list).every((l) => l.length === 0);

  return (
    <div className="space-y-4">
      <Pills
        ariaLabel="Reklam formatı"
        active={format}
        onChange={setPicked}
        options={formats.map((f) => ({ id: f, label: G_FORMAT_LABEL[f] }))}
      />
      <p className="max-w-3xl text-sm text-zinc-600">{FORMAT_NOTE[format]}</p>
      {format === "pmax" ? <PmaxNetworks rows={inGoal(creatives.networks)} currency={currency} /> : null}
      {empty ? (
        <p className="rounded-2xl border border-zinc-200 bg-white px-5 py-4 text-sm text-zinc-500">Bu formatta uyarılı içerik yok.</p>
      ) : null}
      {/* key: format değişince "tümünü göster" durumu sıfırlanır. */}
      <Section key={`g-${format}`} title="Öğe grupları" rows={list.groups}>
        {(rows) => <div className="divide-y divide-zinc-100">{rows.map((g) => <AssetGroupCard key={g.id} group={g} ctx={ctx} />)}</div>}
      </Section>
      <Section key={`v-${format}`} title="Videolar" rows={list.videos}>
        {(rows) => <div className="divide-y divide-zinc-100">{rows.map((v) => <VideoCard key={v.id} video={v} ctx={ctx} />)}</div>}
      </Section>
      <Section key={`a-${format}`} title="Reklamlar" rows={list.ads}>
        {(rows) => <div className="divide-y divide-zinc-100">{rows.map((a) => <AdCard key={a.id} ad={a} ctx={ctx} />)}</div>}
      </Section>
      <Section
        key={`p-${format}`}
        title="Ürünler"
        rows={list.products}
        note={format === "pmax" ? "Ürün feed'inden sunulan reklamlar; maliyeti öğe gruplarının içindedir" : undefined}
      >
        {(rows) => <ProductsTable rows={rows} ctx={ctx} />}
      </Section>
    </div>
  );
}
