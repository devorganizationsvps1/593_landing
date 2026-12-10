"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import PeriodFilterBar from "@/components/panel/PeriodFilterBar";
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
import {
  G_DECISION_LABEL,
  type GoogleControlSnapshot,
  type GCampaignRow,
  type GRow,
} from "@/lib/panel/ads-control/google-load";
import type { GDecision } from "@/lib/panel/ads-control/google-rules";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

const DECISION_CLASS: Record<GDecision, string> = {
  scale: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  keep: "bg-sky-50 text-sky-700 ring-sky-200",
  fix: "bg-amber-50 text-amber-700 ring-amber-200",
  close: "bg-red-50 text-red-700 ring-red-200",
  wait: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

const TABS = [
  { id: "campaigns", label: "Kampanyalar" },
  { id: "terms", label: "Arama terimleri" },
  { id: "keywords", label: "Anahtar kelimeler" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const eff = (
  m: { roas: number | null; cpa: number | null },
  kind: "ecommerce" | "lead",
  cur: string,
) =>
  kind === "ecommerce"
    ? dash(m.roas, (n) => `${formatNumber(n, 2)}x`)
    : dash(m.cpa, (n) => formatTry(n, cur));

function CampaignsTable({
  rows,
  kind,
  currency,
}: {
  rows: GCampaignRow[];
  kind: "ecommerce" | "lead";
  currency: string;
}) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">Bu dönemde harcama yok.</p>;
  const total = rows.reduce((s, r) => s + r.totals.cost, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>Karar</Th>
            <Th>Kampanya</Th>
            <Th right>Maliyet</Th>
            <Th right>Pay</Th>
            <Th right>CTR</Th>
            <Th right>CPC</Th>
            <Th right>CVR</Th>
            <Th right>{kind === "ecommerce" ? "ROAS" : "CPA"}</Th>
            <Th right>Kayıp IS (bütçe / sıralama)</Th>
            <Th>Teşhis ve aksiyon</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-50">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td>
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${DECISION_CLASS[r.decision]}`}>
                  {G_DECISION_LABEL[r.decision]}
                </span>
                <p className="mt-1 max-w-[200px] text-[11px] text-zinc-500">{r.decisionReason}</p>
              </Td>
              <Td>
                <p className="max-w-[240px] truncate font-medium" title={r.name}>{r.name}</p>
                <p className="text-[11px] text-zinc-400">{r.brand ? "Marka" : "Marka dışı / diğer"}</p>
              </Td>
              <Td right>{formatTry(r.totals.cost, currency)}</Td>
              <Td right>{total > 0 ? `${formatNumber((r.totals.cost / total) * 100, 0)}%` : "–"}</Td>
              <Td right>{pct(r.metrics.ctr)}<Delta cur={r.metrics.ctr} prev={r.prevMetrics?.ctr ?? null} /></Td>
              <Td right>{dash(r.metrics.cpc, (n) => formatTry(n, currency))}<Delta cur={r.metrics.cpc} prev={r.prevMetrics?.cpc ?? null} inverse /></Td>
              <Td right>{pct(r.metrics.cvr)}<Delta cur={r.metrics.cvr} prev={r.prevMetrics?.cvr ?? null} /></Td>
              <Td right>{eff(r.metrics, kind, currency)}</Td>
              <Td right>
                {r.budgetLost == null ? "–" : `%${formatNumber(r.budgetLost * 100, 0)}`} /{" "}
                {r.rankLost == null ? "–" : `%${formatNumber(r.rankLost * 100, 0)}`}
              </Td>
              <Td><Findings items={r.findings} /></Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RowsTable({
  rows,
  nameLabel,
  kind,
  currency,
  emptyText,
}: {
  rows: GRow[];
  nameLabel: string;
  kind: "ecommerce" | "lead";
  currency: string;
  emptyText: string;
}) {
  if (rows.length === 0) return <p className="px-5 py-4 text-sm text-zinc-400">{emptyText}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-100">
          <tr>
            <Th>{nameLabel}</Th>
            <Th right>Maliyet</Th>
            <Th right>Gösterim</Th>
            <Th right>Tıklama</Th>
            <Th right>CTR</Th>
            <Th right>CVR</Th>
            <Th right>Dönüşüm</Th>
            <Th right>{kind === "ecommerce" ? "ROAS" : "CPA"}</Th>
            <Th>Teşhis ve aksiyon</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-50">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td>
                <p className="max-w-[260px] truncate font-medium" title={r.name}>{r.name}</p>
                <p className="max-w-[260px] truncate text-[11px] text-zinc-400" title={r.parent}>{r.parent}</p>
              </Td>
              <Td right>{formatTry(r.totals.cost, currency)}</Td>
              <Td right>{formatNumber(r.totals.impr)}</Td>
              <Td right>{formatNumber(r.totals.clicks)}</Td>
              <Td right>{pct(r.metrics.ctr)}</Td>
              <Td right>{pct(r.metrics.cvr)}</Td>
              <Td right>{formatConv(r.totals.conv)}</Td>
              <Td right>{eff(r.metrics, kind, currency)}</Td>
              <Td><Findings items={r.findings} /></Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function GoogleControlBoard({
  snapshot,
  rangeLabel,
}: {
  snapshot: GoogleControlSnapshot;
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
        <h2 className="text-lg font-semibold tracking-tight">Google Ads kontrol</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Google Ads&apos;in marka bazlı salt okunur analizi (kural kitabına göre). Hiçbir reklam
          değişikliği yapılmaz.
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
        <EmptyState title="Google Ads verisi yok" description="Bağlı Google Ads hesabı olan marka bulunamadı." />
      ) : (
        <>
          <p className="text-xs text-zinc-500">
            {snapshot.startDate} → {snapshot.endDate} (önceki dönem {snapshot.prevStart} → {snapshot.prevEnd}) ·{" "}
            {brand.currency} · {snapshot.daysOfData} gün
            {brand.targetCpa != null ? ` · hedef CPA ${formatTry(brand.targetCpa, brand.currency)}` : " · hedef CPA/başabaş tanımsız: marka ortalaması esas"}
          </p>
          {snapshot.endClamped ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Dönüşümler tıklama tarihine gecikmeli yazılır: son {snapshot.lagDays} gün karar dışı bırakıldı
              (dönem {snapshot.endDate} ile sınırlandı).
            </p>
          ) : null}
          {snapshot.daysOfData < 14 ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Kitap: Google Ads kararları en az 2 haftalık veriyle verilir. Daha uzun bir dönem seçin.
            </p>
          ) : null}
          {snapshot.liveErrors.length > 0 ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              Canlı veri alınamadı: {snapshot.liveErrors.join(" · ")}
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
                          {a.level === "campaign" ? "Kampanya" : a.level === "term" ? "Arama terimi" : "Anahtar kelime"}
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
            {snapshot.generalFindings.length > 0 ? (
              <div className="mt-4 border-t border-zinc-100 pt-3">
                <Findings items={snapshot.generalFindings} />
              </div>
            ) : null}
          </section>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <Stat label="Maliyet" value={formatTry(summary.cur.cost, brand.currency)} delta={<Delta cur={summary.cur.cost} prev={summary.prev.cost} />} />
            <Stat label="CTR" value={pct(summary.metrics.ctr)} delta={<Delta cur={summary.metrics.ctr} prev={summary.prevMetrics.ctr} />} />
            <Stat label="CPC" value={dash(summary.metrics.cpc, (n) => formatTry(n, brand.currency))} delta={<Delta cur={summary.metrics.cpc} prev={summary.prevMetrics.cpc} inverse />} />
            <Stat label="CVR" value={pct(summary.metrics.cvr)} delta={<Delta cur={summary.metrics.cvr} prev={summary.prevMetrics.cvr} />} />
            <Stat label="Dönüşüm" value={formatConv(summary.cur.conv)} delta={<Delta cur={summary.cur.conv} prev={summary.prev.conv} />} />
            <Stat
              label={brand.kind === "ecommerce" ? "ROAS" : "CPA"}
              value={eff(summary.metrics, brand.kind, brand.currency)}
              delta={
                <Delta
                  cur={brand.kind === "ecommerce" ? summary.metrics.roas : summary.metrics.cpa}
                  prev={brand.kind === "ecommerce" ? summary.prevMetrics.roas : summary.prevMetrics.cpa}
                  inverse={brand.kind === "lead"}
                />
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label={`Marka — ${brand.kind === "ecommerce" ? "ROAS" : "CPA"}`} value={`${eff(summary.brand.metrics, brand.kind, brand.currency)} · ${formatTry(summary.brand.totals.cost, brand.currency)}`} />
            <Stat label={`Marka dışı — ${brand.kind === "ecommerce" ? "ROAS" : "CPA"}`} value={`${eff(summary.nonBrand.metrics, brand.kind, brand.currency)} · ${formatTry(summary.nonBrand.totals.cost, brand.currency)}`} />
          </div>
          <p className="text-[11px] text-zinc-500">
            Marka ve marka dışı ayrı okunur: marka kampanyasının yüksek getirisi marka dışı zararı gizleyebilir.
            Ayrım kampanya adındaki &quot;marka / brand&quot; ifadesine göredir.
          </p>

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

          <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            {tab === "campaigns" && (
              <>
                <CampaignsTable rows={snapshot.campaigns} kind={brand.kind} currency={brand.currency} />
                <p className="border-t border-zinc-100 px-5 py-3 text-[11px] text-zinc-500">
                  Karar: Ölçekle / Koru / Düzelt / Bekle / Kapat kural kitabının karar tablosuna göredir; en az
                  2 haftalık, kampanya kapatma için 4+ haftalık veri gerekir. PMax ve Görüntülü/YouTube
                  kampanyalarına Arama CTR eşikleri uygulanmaz.
                </p>
              </>
            )}
            {tab === "terms" && (
              <RowsTable rows={snapshot.terms} nameLabel="Arama terimi (harcamaya göre ilk 50)" kind={brand.kind} currency={brand.currency} emptyText="Arama terimi verisi yok (Arama kampanyası yok veya canlı veri alınamadı)." />
            )}
            {tab === "keywords" && (
              <RowsTable rows={snapshot.keywords} nameLabel="Anahtar kelime (harcamaya göre ilk 50)" kind={brand.kind} currency={brand.currency} emptyText="Anahtar kelime verisi yok." />
            )}
          </section>
        </>
      )}
    </div>
  );
}
