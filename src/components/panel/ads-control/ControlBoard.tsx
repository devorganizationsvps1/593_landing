"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
import {
  CREATIVE_INTEREST_LABEL,
  VERDICT_LABEL,
  type Assessment,
  type Metrics,
  type Verdict,
} from "@/lib/panel/ads-control/core";
import {
  DECISION_LABEL,
  type CampaignDecision,
} from "@/lib/panel/ads-control/rules";
import type {
  BreakdownKind,
  ControlBreakdownRow,
  ControlCampaign,
  ControlRow,
  ControlSnapshot,
} from "@/lib/panel/ads-control/load";
import {
  dash,
  Delta,
  Findings,
  pct,
  SEVERITY_DOT,
  Stat,
  Td,
  Th,
} from "@/components/panel/ads-control/ControlParts";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

const VERDICT_CLASS: Record<Verdict, string> = {
  good: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  watch: "bg-amber-50 text-amber-700 ring-amber-200",
  bad: "bg-red-50 text-red-700 ring-red-200",
  insufficient: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

const BREAKDOWN_TITLE: Record<BreakdownKind, string> = {
  age: "Yaş",
  gender: "Cinsiyet",
  region: "Bölge (ilk 20)",
  hour: "Saat (hesap saat dilimi)",
  placement: "Yerleşim",
  device: "Cihaz",
};

function Badge({ a }: { a: Assessment }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${VERDICT_CLASS[a.verdict]}`}
    >
      {VERDICT_LABEL[a.verdict]}
    </span>
  );
}

const DECISION_CLASS: Record<CampaignDecision, string> = {
  scale: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  keep: "bg-sky-50 text-sky-700 ring-sky-200",
  fix: "bg-amber-50 text-amber-700 ring-amber-200",
  close: "bg-red-50 text-red-700 ring-red-200",
  wait: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

function effCells(m: Metrics, kind: "ecommerce" | "lead", cur: string) {
  return kind === "ecommerce"
    ? dash(m.roas, (n) => `${formatNumber(n, 2)}x`)
    : dash(m.cpa, (n) => formatTry(n, cur));
}

function RowsTable({
  rows,
  kind,
  currency,
  showParent,
}: {
  rows: ControlRow[];
  kind: "ecommerce" | "lead";
  currency: string;
  showParent: string;
}) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">Bu dönemde harcama yok.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>Durum</Th>
            <Th>Ad</Th>
            <Th right>Harcama</Th>
            <Th right>CTR (bağlantı)</Th>
            <Th right>Sıklık</Th>
            <Th right>Dönüşüm</Th>
            <Th right>{kind === "ecommerce" ? "ROAS" : "CPA"}</Th>
            <Th>Teşhis ve aksiyon</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-50">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td><Badge a={r.assessment} /></Td>
              <Td>
                <p className="max-w-[260px] truncate font-medium" title={r.name}>{r.name}</p>
                <p className="max-w-[260px] truncate text-[11px] text-zinc-400" title={r.parent}>{showParent}: {r.parent || "–"}</p>
              </Td>
              <Td right>{formatTry(r.totals.spend, currency)}</Td>
              <Td right>{pct(r.metrics.ctr)}<Delta cur={r.metrics.ctr} prev={r.prevMetrics?.ctr ?? null} /></Td>
              <Td right>{dash(r.metrics.frequency, (n) => formatNumber(n, 2))}<Delta cur={r.metrics.frequency} prev={r.prevMetrics?.frequency ?? null} inverse /></Td>
              <Td right>{formatConv(r.totals.conversions)}</Td>
              <Td right>
                {effCells(r.metrics, kind, currency)}
                <Delta
                  cur={kind === "ecommerce" ? r.metrics.roas : r.metrics.cpa}
                  prev={kind === "ecommerce" ? (r.prevMetrics?.roas ?? null) : (r.prevMetrics?.cpa ?? null)}
                  inverse={kind === "lead"}
                />
              </Td>
              <Td><Findings items={r.findings} fallback={r.assessment} /></Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CampaignsTable({
  rows,
  kind,
  currency,
}: {
  rows: ControlCampaign[];
  kind: "ecommerce" | "lead";
  currency: string;
}) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">Bu dönemde harcama yok.</p>;
  const total = rows.reduce((s, r) => s + r.totals.spend, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>Karar</Th>
            <Th>Kampanya</Th>
            <Th right>Harcama</Th>
            <Th right>Pay</Th>
            <Th right>CTR (bağlantı)</Th>
            <Th right>CPM</Th>
            <Th right>Sıklık</Th>
            <Th right>Dönüşüm</Th>
            <Th right>{kind === "ecommerce" ? "ROAS" : "CPA"}</Th>
            <Th>Teşhis ve aksiyon</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-50">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td>
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${DECISION_CLASS[r.decision]}`}>
                  {DECISION_LABEL[r.decision]}
                </span>
                <p className="mt-1 max-w-[180px] text-[11px] text-zinc-500">{r.decisionReason}</p>
              </Td>
              <Td><p className="max-w-[240px] truncate font-medium" title={r.name}>{r.name}</p></Td>
              <Td right>{formatTry(r.totals.spend, currency)}</Td>
              <Td right>{total > 0 ? `${formatNumber((r.totals.spend / total) * 100, 0)}%` : "–"}</Td>
              <Td right>{pct(r.metrics.ctrEff)}<Delta cur={r.metrics.ctrEff} prev={r.prevMetrics?.ctrEff ?? null} /></Td>
              <Td right>{dash(r.metrics.cpm, (n) => formatTry(n, currency))}<Delta cur={r.metrics.cpm} prev={r.prevMetrics?.cpm ?? null} inverse /></Td>
              <Td right>{dash(r.metrics.frequency, (n) => formatNumber(n, 2))}</Td>
              <Td right>{formatConv(r.totals.conversions)}</Td>
              <Td right>{effCells(r.metrics, kind, currency)}</Td>
              <Td><Findings items={r.findings} fallback={r.assessment} /></Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BreakdownTable({
  title,
  rows,
  kind,
  currency,
}: {
  title: string;
  rows: ControlBreakdownRow[];
  kind: "ecommerce" | "lead";
  currency: string;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      <h3 className="border-b border-zinc-100 px-5 py-3 text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="px-5 py-4 text-sm text-zinc-400">
          Veri yok. Bu kırılım bir sonraki veri çekiminde dolacak.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100">
              <tr>
                <Th>Durum</Th>
                <Th>{title.split(" ")[0]}</Th>
                <Th right>Harcama</Th>
                <Th right>Pay</Th>
                <Th right>CTR (bağlantı)</Th>
                <Th right>Dönüşüm</Th>
                <Th right>{kind === "ecommerce" ? "ROAS" : "CPA"}</Th>
                <Th>Teşhis ve aksiyon</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {rows.map((r) => (
                <tr key={r.key}>
                  <Td><Badge a={r.assessment} /></Td>
                  <Td>{r.label}</Td>
                  <Td right>{formatTry(r.totals.spend, currency)}</Td>
                  <Td right>{formatNumber(r.spendShare, 0)}%</Td>
                  <Td right>{pct(r.metrics.ctrEff)}</Td>
                  <Td right>{formatConv(r.totals.conversions)}</Td>
                  <Td right>{effCells(r.metrics, kind, currency)}</Td>
                  <Td><Findings items={r.findings} /></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const TABS = [
  { id: "campaigns", label: "Kampanyalar" },
  { id: "adsets", label: "Reklam setleri" },
  { id: "creatives", label: "Reklamlar ve kreatif ilgisi" },
  { id: "breakdowns", label: "Kitle ve zaman" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function ControlBoard({
  snapshot,
  rangeLabel,
}: {
  snapshot: ControlSnapshot;
  rangeLabel: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [tab, setTab] = useState<TabId>("campaigns");
  const { brand, summary } = snapshot;

  function pickBrand(slug: string) {
    const next = new URLSearchParams(sp.toString());
    next.set("brand", slug);
    router.push(`${pathname}?${next.toString()}`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Reklam kontrol</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Meta reklamlarının marka bazlı salt okunur analizi. İyi/kötü etiketleri marka
          ortalamasına göre kural tabanlıdır; hiçbir reklam değişikliği yapılmaz.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Marka"
          value={brand?.slug ?? ""}
          onChange={(e) => pickBrand(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
        >
          {snapshot.brands.map((b) => (
            <option key={b.slug} value={b.slug}>{b.name}</option>
          ))}
        </select>
        <Suspense fallback={null}>
          <PeriodFilterBar label={rangeLabel} />
        </Suspense>
      </div>

      {!brand || !summary ? (
        <EmptyState title="Meta verisi yok" description="Bağlı Meta reklam hesabı olan marka bulunamadı." />
      ) : (
        <>
          <p className="text-xs text-zinc-500">
            {snapshot.startDate} → {snapshot.endDate} (önceki dönem {snapshot.prevStart} →{" "}
            {snapshot.prevEnd}) · {brand.currency} · değerlendirme eşiği en az{" "}
            {formatTry(brand.minSpend, brand.currency)} harcama · sıklık günlük ortalamadır.
          </p>
          {snapshot.endClamped ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Bugünün verisi kullanılmaz (yarım gün, dönüşümler 24–72 saat gecikmeli): dönem dünle sınırlandı.
            </p>
          ) : null}

          <section className="rounded-2xl border border-zinc-200 bg-white px-5 py-4">
            <h3 className="text-sm font-semibold">Öncelikli aksiyonlar (en fazla 5)</h3>
            {snapshot.actions.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Bu dönemde kural kitabına göre öncelikli aksiyon yok.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {snapshot.actions.map((a, i) => (
                  <li key={`${a.level}-${a.name}-${i}`} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[a.severity]}`} />
                    <div>
                      <p>
                        <span className="text-[11px] uppercase tracking-wide text-zinc-400">
                          {a.level === "campaign" ? "Kampanya" : a.level === "adset" ? "Set" : "Reklam"}
                        </span>{" "}
                        <span className="font-medium">{a.name}</span>{" "}
                        <span className="text-xs text-zinc-400">· {formatTry(a.spend, brand.currency)}</span>
                      </p>
                      <p className="text-xs text-zinc-700">{a.title}</p>
                      <p className="text-xs text-zinc-500">→ {a.action}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <Stat label="Harcama" value={formatTry(summary.cur.spend, brand.currency)} delta={<Delta cur={summary.cur.spend} prev={summary.prev.spend} />} />
            <Stat label="CTR (bağlantı)" value={pct(summary.metrics.ctrEff)} delta={<Delta cur={summary.metrics.ctrEff} prev={summary.prevMetrics.ctrEff} />} />
            <Stat label="CPM" value={dash(summary.metrics.cpm, (n) => formatTry(n, brand.currency))} delta={<Delta cur={summary.metrics.cpm} prev={summary.prevMetrics.cpm} inverse />} />
            <Stat label="Sıklık" value={dash(summary.metrics.frequency, (n) => formatNumber(n, 2))} delta={<Delta cur={summary.metrics.frequency} prev={summary.prevMetrics.frequency} inverse />} />
            <Stat label="CPC" value={dash(summary.metrics.cpc, (n) => formatTry(n, brand.currency))} delta={<Delta cur={summary.metrics.cpc} prev={summary.prevMetrics.cpc} inverse />} />
            <Stat label="Dönüşüm" value={formatConv(summary.cur.conversions)} delta={<Delta cur={summary.cur.conversions} prev={summary.prev.conversions} />} />
            <Stat
              label={brand.kind === "ecommerce" ? "ROAS" : "CPA"}
              value={effCells(summary.metrics, brand.kind, brand.currency)}
              delta={
                <Delta
                  cur={brand.kind === "ecommerce" ? summary.metrics.roas : summary.metrics.cpa}
                  prev={brand.kind === "ecommerce" ? summary.prevMetrics.roas : summary.prevMetrics.cpa}
                  inverse={brand.kind === "lead"}
                />
              }
            />
          </div>

          <div role="tablist" className="flex flex-wrap gap-2 border-b border-zinc-200">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.id ? "border-zinc-900 font-semibold" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "campaigns" && (
            <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
              <CampaignsTable rows={snapshot.campaigns} kind={brand.kind} currency={brand.currency} />
              <p className="border-t border-zinc-100 px-5 py-3 text-[11px] text-zinc-500">
                Karar (Ölçekle / Koru / Düzelt / Kapat / Bekle) kural kitabının karar tablosuna göredir.
                {brand.targetCpa == null
                  ? " Başabaş ROAS/CPA ve hedef CPA tanımlı olmadığı için marka ortalaması esas alınır."
                  : " Hedef CPA ayarı esas alınır."}{" "}
                Karar en az 3 günlük veriyle, ROAS kampanya bazında okunur.
              </p>
            </section>
          )}

          {tab === "adsets" && (
            <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
              <RowsTable rows={snapshot.adsets} kind={brand.kind} currency={brand.currency} showParent="Kampanya" />
            </section>
          )}

          {tab === "creatives" && (
            <section className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
              {snapshot.ads.length === 0 ? (
                <p className="px-5 py-4 text-sm text-zinc-400">Bu dönemde reklam harcaması yok.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="border-b border-zinc-100">
                    <tr>
                      <Th>Durum</Th>
                      <Th>Reklam</Th>
                      <Th right>Harcama</Th>
                      <Th right>CTR (bağlantı)</Th>
                      <Th right>Sıklık</Th>
                      <Th right>Kanca</Th>
                      <Th right>Tutma</Th>
                      <Th right>Etkileşim</Th>
                      <Th right>{brand.kind === "ecommerce" ? "ROAS" : "CPA"}</Th>
                      <Th>Kreatif ilgisi</Th>
                      <Th>Teşhis ve aksiyon</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-50">
                    {snapshot.ads.map((r) => (
                      <tr key={r.id}>
                        <Td><Badge a={r.assessment} /></Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            {r.thumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={r.thumbnailUrl} alt="" loading="lazy" className="h-10 w-10 rounded object-cover" />
                            ) : (
                              <span className="h-10 w-10 rounded bg-zinc-100" />
                            )}
                            <div>
                              <p className="max-w-[220px] truncate font-medium" title={r.name}>{r.name}</p>
                              <p className="max-w-[220px] truncate text-[11px] text-zinc-400" title={r.parent}>{r.parent || "–"}</p>
                            </div>
                          </div>
                        </Td>
                        <Td right>{formatTry(r.totals.spend, brand.currency)}</Td>
                        <Td right>{pct(r.metrics.ctr)}<Delta cur={r.metrics.ctr} prev={r.prevMetrics?.ctr ?? null} /></Td>
                        <Td right>{dash(r.metrics.frequency, (n) => formatNumber(n, 2))}</Td>
                        <Td right>{pct(r.metrics.hookRate, 1)}</Td>
                        <Td right>{pct(r.metrics.holdRate, 1)}</Td>
                        <Td right>{pct(r.metrics.engagementRate, 2)}</Td>
                        <Td right>{effCells(r.metrics, brand.kind, brand.currency)}</Td>
                        <Td>
                          <span className="text-xs">{CREATIVE_INTEREST_LABEL[r.interest]}</span>
                          {r.interestScore != null ? (
                            <span className="ml-1 text-[11px] text-zinc-400">({formatNumber(r.interestScore, 2)}x)</span>
                          ) : null}
                        </Td>
                        <Td><Findings items={r.findings} fallback={r.assessment} /></Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="border-t border-zinc-100 px-5 py-3 text-[11px] text-zinc-500">
                Kanca = video oynatma / gösterim. Tutma = ThruPlay / video oynatma. Kreatif ilgisi,
                CTR + kanca + etkileşim oranlarının marka ortalamasına oranıdır (≥1,15 ilgi
                çekiyor, &lt;0,8 zayıf). En az 1.000 gösterim gerekir.
              </p>
            </section>
          )}

          {tab === "breakdowns" && (
            <div className="grid gap-4 xl:grid-cols-2">
              {(Object.keys(BREAKDOWN_TITLE) as BreakdownKind[]).map((k) => (
                <BreakdownTable key={k} title={BREAKDOWN_TITLE[k]} rows={snapshot.breakdowns[k]} kind={brand.kind} currency={brand.currency} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
