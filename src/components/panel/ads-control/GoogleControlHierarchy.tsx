"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Megaphone, Search, ShoppingBag, Sparkles, SquarePlay } from "lucide-react";
import {
  dash,
  Findings,
  GOAL_COLOR,
  SERIES_A,
  SERIES_B,
  SEVERITY_RANK,
  ShareMeter,
  STACK,
  Td,
  Th,
  ThinSegments,
  unitMoney,
} from "@/components/panel/ads-control/ControlParts";
import { DECISION_CLASS, SeverityLabel } from "@/components/panel/ads-control/ControlUi";
import type { AdGoal, TenantKind } from "@/lib/panel/ads-control/core";
import type {
  GAdGroupRow,
  GAdRow,
  GCampaignRow,
} from "@/lib/panel/ads-control/google-load";
import {
  biddingLabel,
  channelLabel,
  EBM_LABEL,
  G_DECISION_LABEL,
  gMetrics,
  TBM_LABEL,
  type GTotals,
} from "@/lib/panel/ads-control/google-rules";
import type { GAssetGroupCreative } from "@/lib/panel/ads-control/google-creatives";
import { buildAdGroupTree, type GTreeAdGroup } from "@/lib/panel/ads-control/google-tree";
import { formatConv, formatNumber, formatTry } from "@/lib/panel/format";

export type CampaignColumn = { head: string; cell: (r: GCampaignRow) => ReactNode };

function ChannelTile({ channel }: { channel: string | null }) {
  const Icon =
    channel === "SEARCH" ? Search
    : channel === "PERFORMANCE_MAX" ? Sparkles
    : channel === "SHOPPING" ? ShoppingBag
    : channel === "VIDEO" ? SquarePlay
    : Megaphone;
  return (
    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-800" aria-hidden>
      <Icon className="size-5" strokeWidth={2} />
    </span>
  );
}

const ROW_GRID = "lg:grid lg:grid-cols-[minmax(0,1fr)_34rem] lg:gap-6";

/** Arama gösterim payı: kazanılan + bütçeden kayıp + sıralamadan kayıp = %100. */
function LostShare({ budget, rank }: { budget: number | null; rank: number | null }) {
  if (budget == null && rank == null) return <span className="text-sm text-zinc-400">Veri yok</span>;
  const b = Math.max(0, (budget ?? 0) * 100);
  const r = Math.max(0, (rank ?? 0) * 100);
  const won = Math.max(0, 100 - b - r);
  return (
    <div className="w-full max-w-xs">
      <ThinSegments
        ariaLabel="Arama gösterim payı"
        segments={[
          { key: "won", label: "Kazanılan", share: won, color: "#d4d4d8" },
          { key: "budget", label: "Bütçeden kayıp", share: b, color: SERIES_B },
          { key: "rank", label: "Sıralamadan kayıp", share: r, color: SERIES_A },
        ]}
      />
      <p className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] tabular-nums text-zinc-600">
        <span>Kazanılan %{formatNumber(won, 0)}</span>
        <span className="inline-flex items-center gap-1">
          <span className="size-1.5 rounded-full" style={{ background: SERIES_B }} aria-hidden />
          Bütçe kaybı %{formatNumber(b, 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-1.5 rounded-full" style={{ background: SERIES_A }} aria-hidden />
          Sıralama kaybı %{formatNumber(r, 0)}
        </span>
      </p>
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[11px] text-zinc-500">{label}</p>
      <div className="mt-0.5 text-sm font-medium tabular-nums text-zinc-900">{children}</div>
    </div>
  );
}

function AdGroupsTable({
  groups,
  pmax,
  goal,
  kind,
  currency,
}: {
  groups: GTreeAdGroup[];
  /** PMax'ta reklam grubu yoktur; satırlar öğe grubudur. */
  pmax: boolean;
  goal: AdGoal;
  kind: TenantKind;
  currency: string;
}) {
  if (groups.length === 0) {
    return <p className="text-sm text-zinc-500">Bu kampanya için {pmax ? "öğe grubu" : "reklam grubu"} verisi yok.</p>;
  }
  const cells = (t: GTotals) => {
    const m = gMetrics(t);
    return (
      <>
        <Td right>{formatTry(t.cost, currency)}</Td>
        <Td right>{formatNumber(t.clicks)}</Td>
        <Td right>{dash(m.cpc, (n) => unitMoney(n, currency))}</Td>
        {goal === "sales" ? (
          <>
            <Td right>{formatConv(t.conv)}</Td>
            <Td right>
              {kind === "ecommerce"
                ? dash(m.roas, (n) => `${formatNumber(n, 2)}x`)
                : dash(m.cpa, (n) => unitMoney(n, currency))}
            </Td>
          </>
        ) : null}
      </>
    );
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-200">
          <tr>
            <Th>{pmax ? "Öğe grubu" : "Reklam grubu / reklam"}</Th>
            <Th right>Maliyet</Th>
            <Th right>Tıklama</Th>
            <Th right>{TBM_LABEL}</Th>
            {goal === "sales" ? (
              <>
                <Th right>Dönüşüm</Th>
                <Th right>{kind === "ecommerce" ? "ROAS" : EBM_LABEL}</Th>
              </>
            ) : null}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key} className="border-t border-zinc-200 first-of-type:border-t-0">
            <tr className="font-semibold text-zinc-900">
              <Td>
                <span className="block w-[14rem] truncate sm:w-[20rem]" title={g.name}>{g.name}</span>
              </Td>
              {cells(g.totals)}
            </tr>
            {g.ads.map((ad) => (
              <tr key={ad.id} className="text-zinc-600">
                <Td>
                  <span className="block w-[14rem] truncate pl-4 sm:w-[20rem]" title={ad.name}>{ad.name}</span>
                </Td>
                {cells(ad.totals)}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** Google kontrol: karar listesi. Satır açılınca teşhis, gösterim payı, grup ve reklamlar. */
export function GoogleControlHierarchy({
  campaigns,
  ads,
  adGroups,
  assetGroups,
  goal,
  kind,
  currency,
  columns,
  spendTotal,
}: {
  campaigns: GCampaignRow[];
  ads: GAdRow[];
  adGroups: GAdGroupRow[];
  assetGroups: GAssetGroupCreative[];
  goal: AdGoal;
  kind: TenantKind;
  currency: string;
  /** İlk üçü satırda, kalanı açılan bölümde. */
  columns: CampaignColumn[];
  /** Pay hesabının paydası: filtreden bağımsız hedef maliyeti. */
  spendTotal: number;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const tree = useMemo(() => buildAdGroupTree(campaigns, adGroups, ads), [campaigns, adGroups, ads]);
  const inRow = columns.slice(0, 3);
  const inDetail = columns.slice(3);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
    <div aria-hidden className={`hidden border-b border-zinc-200 bg-zinc-50 py-2.5 pl-5 pr-14 text-xs font-medium text-zinc-600 ${ROW_GRID}`}>
      <span>Kampanya</span>
      <span className="grid grid-cols-4 gap-x-4">
        <span>Maliyet</span>
        {inRow.map((col) => <span key={col.head}>{col.head}</span>)}
      </span>
    </div>
    <ul className="divide-y divide-zinc-100">
      {campaigns.map((c) => {
        const isOpen = open.has(c.id);
        const detailId = `google-campaign-${c.id}`;
        const findings = [...c.findings].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
        const top = findings[0];
        const pmax = c.channelType === "PERFORMANCE_MAX";
        const groups = pmax
          ? assetGroups
              .filter((g) => g.campaignId === c.id || g.campaign === c.name)
              .map((g) => ({ key: g.id, name: g.name, totals: g.totals, ads: [] }))
          : (tree.get(c.id) ?? []);
        return (
          <li key={c.id}>
            <div className={`relative grid gap-4 px-4 py-4 pr-12 transition-colors hover:bg-zinc-50/70 sm:px-5 sm:pr-14 ${ROW_GRID}`}>
              <div className="flex items-start gap-3.5">
              <ChannelTile channel={c.channelType} />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${DECISION_CLASS[c.decision]}`}>
                    {G_DECISION_LABEL[c.decision]}
                  </span>
                  <span className="text-xs text-zinc-500">
                    {c.channelType ? channelLabel(c.channelType) : "Kanal okunamadı"}
                    {c.brand ? " · Marka" : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggle(c.id)}
                  aria-expanded={isOpen}
                  aria-controls={detailId}
                  className="mt-1.5 block w-full text-left text-base font-bold tracking-tight text-zinc-900 [overflow-wrap:anywhere] after:absolute after:inset-0"
                >
                  {c.name}
                </button>
                <p className="mt-0.5 text-xs text-zinc-600">{c.decisionReason}</p>
                {top && !isOpen ? (
                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-zinc-700">
                    <SeverityLabel severity={top.severity} />
                    {top.title}
                    {findings.length > 1 ? <span className="text-zinc-500">+{findings.length - 1} teşhis</span> : null}
                  </p>
                ) : null}
              </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-zinc-600 lg:sr-only">Maliyet</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-zinc-900">
                    {formatTry(c.totals.cost, currency)}
                    <span className="flex">
                      <ShareMeter
                        share={spendTotal > 0 ? (c.totals.cost / spendTotal) * 100 : 0}
                        color={GOAL_COLOR[goal]}
                      />
                    </span>
                  </dd>
                </div>
                {inRow.map((col) => (
                  <div key={col.head}>
                    <dt className="text-xs text-zinc-600 lg:sr-only">{col.head}</dt>
                    <dd className={`mt-0.5 text-base font-bold tabular-nums text-zinc-900 ${STACK}`}>{col.cell(c)}</dd>
                  </div>
                ))}
              </dl>
              <ChevronDown
                aria-hidden
                strokeWidth={2}
                className={`absolute right-4 top-4 size-5 text-zinc-400 transition-transform motion-reduce:transition-none sm:right-5 ${isOpen ? "rotate-180" : ""}`}
              />
            </div>
            <div id={detailId} hidden={!isOpen}>
              {isOpen ? (
                <div className="space-y-5 border-t border-zinc-100 bg-zinc-50/70 px-4 py-4 sm:px-5">
                  {findings.length > 0 ? <Findings items={findings} fluid /> : null}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Labelled label="Teklif stratejisi">
                      {c.biddingStrategyType ? biddingLabel(c.biddingStrategyType) : "Okunamadı, hedef addan tahmin edildi"}
                    </Labelled>
                    {inDetail.map((col) => (
                      <Labelled key={col.head} label={col.head}>{col.cell(c)}</Labelled>
                    ))}
                    <Labelled label="Arama gösterim payı">
                      <LostShare budget={c.budgetLost} rank={c.rankLost} />
                    </Labelled>
                  </div>
                  <AdGroupsTable groups={groups} pmax={pmax} goal={goal} kind={kind} currency={currency} />
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
    </>
  );
}
