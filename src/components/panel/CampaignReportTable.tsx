"use client";

import { useMemo, useState } from "react";
import { DataTable, type DataTableSortDir } from "@/components/panel/ds";
import { DeltaCell } from "@/components/panel/ds/DeltaCell";
import { formatLead, formatNumber, formatTry } from "@/lib/panel/format";
import { derivedMetrics, type MockCampaignMetric } from "@/lib/panel/mock-data";
import { deltaPct } from "@/components/panel/ds/chart-theme";

type SortKey =
  | "name"
  | "spend"
  | "impr"
  | "clicks"
  | "ctr"
  | "conv"
  | "cost"
  | "roas";

export type CampaignReportRow = MockCampaignMetric & {
  prev?: MockCampaignMetric | null;
};

type Props = {
  rows: CampaignReportRow[];
  currency?: string;
  ecommerce?: boolean;
  resultLabel?: string;
  costLabel?: string;
  empty?: string;
};

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function warnFlags(
  c: MockCampaignMetric,
  medCpl: number | null,
  ecommerce: boolean,
): string[] {
  const flags: string[] = [];
  if (c.spend >= 100 && c.conv <= 0) {
    flags.push(ecommerce ? "0 satış" : "0 lead");
  }
  if (!ecommerce && c.conv > 0 && medCpl != null && medCpl > 0) {
    const cpl = c.spend / c.conv;
    if (cpl >= medCpl * 2) flags.push("Yüksek maliyet");
  }
  if (ecommerce && c.spend > 0 && c.convValue / c.spend < 1 && c.conv > 0) {
    flags.push("Düşük getiri");
  }
  return flags;
}

/**
 * Sıralanabilir kampanya tablosu — 0 lead / yüksek maliyet uyarı rozetleri.
 */
export function CampaignReportTable({
  rows,
  currency = "TRY",
  ecommerce = false,
  resultLabel = ecommerce ? "Satış" : "Lead",
  costLabel = ecommerce ? "Satış maliyeti" : "Lead maliyeti",
  empty = "Bu dönemde aktif kampanya yok.",
}: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("spend");
  const [sortDir, setSortDir] = useState<DataTableSortDir>("desc");

  const medCpl = useMemo(() => {
    const costs = rows
      .filter((r) => r.conv > 0)
      .map((r) => r.spend / r.conv);
    return median(costs);
  }, [rows]);

  const sorted = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const da = derivedMetrics(a);
      const db = derivedMetrics(b);
      let av = 0;
      let bv = 0;
      switch (sortKey) {
        case "name":
          return dir * a.campaign.localeCompare(b.campaign, "tr");
        case "spend":
          av = a.spend;
          bv = b.spend;
          break;
        case "impr":
          av = a.impr;
          bv = b.impr;
          break;
        case "clicks":
          av = a.clicks;
          bv = b.clicks;
          break;
        case "ctr":
          av = da.ctr;
          bv = db.ctr;
          break;
        case "conv":
          av = a.conv;
          bv = b.conv;
          break;
        case "cost":
          av = a.conv > 0 ? da.cpa : Number.POSITIVE_INFINITY;
          bv = b.conv > 0 ? db.cpa : Number.POSITIVE_INFINITY;
          break;
        case "roas":
          av = da.roas;
          bv = db.roas;
          break;
      }
      if (av === bv) return a.campaign.localeCompare(b.campaign, "tr");
      return dir * (av < bv ? -1 : 1);
    });
  }, [rows, sortKey, sortDir]);

  function toggle(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  function col(
    key: SortKey,
    label: string,
  ): {
    key: string;
    label: string;
    sortable: true;
    sortDir: DataTableSortDir;
    onSort: () => void;
    align?: "left" | "right";
  } {
    return {
      key,
      label,
      sortable: true,
      sortDir: sortKey === key ? sortDir : null,
      onSort: () => toggle(key),
      align: key === "name" ? "left" : "right",
    };
  }

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
        {empty}
      </p>
    );
  }

  return (
    <DataTable
      headers={[
        col("name", "Kampanya"),
        col("spend", "Harcama"),
        col("impr", "Gösterim"),
        col("clicks", "Tıklama"),
        col("ctr", "CTR"),
        col("conv", resultLabel),
        ecommerce ? col("roas", "Getiri") : col("cost", costLabel),
      ]}
      numericCols={[1, 2, 3, 4, 5, 6]}
    >
      {sorted.map((c) => {
        const p = c.prev ?? null;
        const cd = derivedMetrics(c);
        const pd = p ? derivedMetrics(p) : null;
        const flags = warnFlags(c, medCpl, ecommerce);
        return (
          <tr
            key={c.campaignId ?? c.campaign}
            className={flags.length ? "bg-amber-50/70" : undefined}
          >
            <td className="font-medium text-panel-fg">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {c.campaign}
                {flags.map((f) => (
                  <span
                    key={f}
                    className="inline-flex rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900"
                  >
                    {f}
                  </span>
                ))}
              </span>
            </td>
            <td className="num">
              <DeltaCell
                value={formatTry(c.spend, currency)}
                delta={p ? deltaPct(c.spend, p.spend) : null}
                invert
              />
            </td>
            <td className="num">
              <DeltaCell
                value={formatNumber(c.impr)}
                delta={p ? deltaPct(c.impr, p.impr) : null}
              />
            </td>
            <td className="num">
              <DeltaCell
                value={formatNumber(c.clicks)}
                delta={p ? deltaPct(c.clicks, p.clicks) : null}
              />
            </td>
            <td className="num">{formatNumber(cd.ctr, 2)}%</td>
            <td className="num">
              <DeltaCell
                value={ecommerce ? formatNumber(c.conv, 0) : formatLead(c.conv)}
                delta={p ? deltaPct(c.conv, p.conv) : null}
              />
            </td>
            <td className="num">
              {ecommerce ? (
                <DeltaCell
                  value={c.spend > 0 ? `${formatNumber(cd.roas, 2)}x` : "—"}
                  delta={
                    pd && c.spend > 0 && p!.spend > 0
                      ? deltaPct(cd.roas, pd.roas)
                      : null
                  }
                />
              ) : (
                <DeltaCell
                  value={c.conv > 0 ? formatTry(cd.cpa, currency) : "—"}
                  delta={
                    pd && c.conv > 0 && p!.conv > 0
                      ? deltaPct(cd.cpa, pd.cpa)
                      : null
                  }
                  invert
                />
              )}
            </td>
          </tr>
        );
      })}
    </DataTable>
  );
}
