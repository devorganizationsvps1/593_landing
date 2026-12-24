"use client";

import { useMemo, useState } from "react";
import { DataTable, type DataTableSortDir } from "@/components/panel/ds";
import { DeltaCell } from "@/components/panel/ds/DeltaCell";
import { formatLead, formatNumber, formatRate, formatTry } from "@/lib/panel/format";
import {
  costPerLead,
  displayCampaignName,
  metaLeads,
} from "@/lib/panel/metrics/lead";
import { derivedMetrics, type MockCampaignMetric } from "@/lib/panel/mock-data";
import { deltaPct } from "@/components/panel/ds/chart-theme";

type SortKey =
  | "name"
  | "spend"
  | "impr"
  | "clicks"
  | "ctr"
  | "conv"
  | "messages"
  | "form"
  | "cost"
  | "roas";

export type CampaignReportRow = MockCampaignMetric & {
  prev?: MockCampaignMetric | null;
};

type Props = {
  rows: CampaignReportRow[];
  currency?: string;
  ecommerce?: boolean;
  /** Önceki dönem deltalarını göster (varsayılan kapalı). */
  compare?: boolean;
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

/** Lead markada mesaj + form = talep; ikisi yoksa conv yedek. */
export function leadOutcomes(c: Pick<MockCampaignMetric, "messages" | "formLeads" | "conv">): {
  messages: number;
  form: number;
  primary: number;
} {
  const form = c.formLeads ?? 0;
  const messages = c.messages ?? 0;
  const primary = metaLeads({ messages, formLeads: form, conv: c.conv });
  return { messages, form, primary };
}

/** Sayfa ortalaması maliyet — "Yüksek maliyet" rozetinin eşiği (2×). */
export function pageAverageCost(rows: MockCampaignMetric[], ecommerce: boolean): number | null {
  if (ecommerce) {
    return median(rows.filter((r) => r.conv > 0).map((r) => r.spend / r.conv));
  }
  const spend = rows.reduce((s, r) => s + r.spend, 0);
  const leads = rows.reduce((s, r) => s + leadOutcomes(r).primary, 0);
  return costPerLead(spend, leads);
}

export function warnFlags(
  c: MockCampaignMetric,
  pageAvgCpl: number | null,
  ecommerce: boolean,
  primary: number,
): string[] {
  const flags: string[] = [];
  if (ecommerce && c.spend >= 100 && c.conv <= 0) {
    flags.push("0 satış");
  }
  if (!ecommerce && primary > 0 && pageAvgCpl != null && pageAvgCpl > 0) {
    const cpl = costPerLead(c.spend, primary);
    if (cpl != null && cpl >= pageAvgCpl * 2 && c.spend > 5000) {
      flags.push("Yüksek maliyet");
    }
  }
  if (ecommerce && c.spend > 0 && c.convValue / c.spend < 1 && c.conv > 0) {
    flags.push("Düşük getiri");
  }
  return flags;
}

/**
 * Sıralanabilir kampanya tablosu — Meta’da mesaj / form ayrı; isteğe bağlı delta.
 */
export function CampaignReportTable({
  rows,
  currency = "TRY",
  ecommerce = false,
  compare = false,
  resultLabel = ecommerce ? "Satış" : "Lead",
  costLabel = ecommerce ? "Satış maliyeti" : "Maliyet",
  empty = "Bu dönemde aktif kampanya yok.",
}: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("spend");
  const [sortDir, setSortDir] = useState<DataTableSortDir>("desc");

  const splitOutcomes =
    !ecommerce &&
    rows.some((r) => r.formLeads != null || r.messages != null);

  const pageAvgCpl = useMemo(() => pageAverageCost(rows, ecommerce), [rows, ecommerce]);

  const sorted = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const da = derivedMetrics(a);
      const db = derivedMetrics(b);
      const oa = leadOutcomes(a);
      const ob = leadOutcomes(b);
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
          av = ecommerce ? a.conv : oa.primary;
          bv = ecommerce ? b.conv : ob.primary;
          break;
        case "messages":
          av = oa.messages;
          bv = ob.messages;
          break;
        case "form":
          av = oa.form;
          bv = ob.form;
          break;
        case "cost": {
          const pa = ecommerce ? a.conv : oa.primary;
          const pb = ecommerce ? b.conv : ob.primary;
          av = pa > 0 ? a.spend / pa : Number.POSITIVE_INFINITY;
          bv = pb > 0 ? b.spend / pb : Number.POSITIVE_INFINITY;
          break;
        }
        case "roas":
          av = da.roas;
          bv = db.roas;
          break;
      }
      if (av === bv) return a.campaign.localeCompare(b.campaign, "tr");
      return dir * (av < bv ? -1 : 1);
    });
  }, [rows, sortKey, sortDir, ecommerce]);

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
      <p className="rounded-2xl border border-panel-border bg-panel-surface px-5 py-4 text-sm text-panel-fg-secondary shadow-panel">
        {empty}
      </p>
    );
  }

  const headers = splitOutcomes
    ? [
        col("name", "Kampanya"),
        col("spend", "Harcama"),
        col("impr", "Gösterim"),
        col("clicks", "Tıklama"),
        col("ctr", "CTR"),
        col("messages", "Mesaj"),
        col("form", "Form lead"),
        col("conv", "Lead"),
        col("cost", costLabel),
      ]
    : [
        col("name", "Kampanya"),
        col("spend", "Harcama"),
        col("impr", "Gösterim"),
        col("clicks", "Tıklama"),
        col("ctr", "CTR"),
        col("conv", resultLabel),
        ecommerce ? col("roas", "Getiri") : col("cost", costLabel),
      ];

  return (
    <DataTable
      headers={headers}
      numericCols={
        splitOutcomes ? [1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3, 4, 5, 6]
      }
    >
      {sorted.map((c) => {
        const p = compare ? (c.prev ?? null) : null;
        const cd = derivedMetrics(c);
        const pd = p ? derivedMetrics(p) : null;
        const outcomes = leadOutcomes(c);
        const prevOutcomes = p ? leadOutcomes(p) : null;
        const flags = warnFlags(c, pageAvgCpl, ecommerce, outcomes.primary);
        const primary = ecommerce ? c.conv : outcomes.primary;
        const prevPrimary = p
          ? ecommerce
            ? p.conv
            : prevOutcomes!.primary
          : 0;
        const cpl = costPerLead(c.spend, primary);
        const prevCpl =
          p && prevPrimary > 0 ? costPerLead(p.spend, prevPrimary) : null;
        return (
          <tr
            key={c.campaignId ?? c.campaign}
            className={flags.length ? "bg-amber-50/70" : undefined}
          >
            <td className="font-bold text-panel-fg">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span title={c.campaign}>{displayCampaignName(c.campaign)}</span>
                {flags.map((f) => (
                  <span
                    key={f}
                    className="inline-flex rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-800"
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
                neutral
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
            <td className="num font-bold">{formatRate(cd.ctr)}</td>
            {splitOutcomes ? (
              <>
                <td className="num">
                  <DeltaCell
                    value={formatLead(outcomes.messages)}
                    delta={
                      prevOutcomes
                        ? deltaPct(outcomes.messages, prevOutcomes.messages)
                        : null
                    }
                  />
                </td>
                <td className="num">
                  <DeltaCell
                    value={formatLead(outcomes.form)}
                    delta={
                      prevOutcomes
                        ? deltaPct(outcomes.form, prevOutcomes.form)
                        : null
                    }
                  />
                </td>
                <td className="num">
                  <DeltaCell
                    value={formatLead(outcomes.primary)}
                    delta={
                      prevOutcomes
                        ? deltaPct(outcomes.primary, prevOutcomes.primary)
                        : null
                    }
                  />
                </td>
                <td className="num">
                  <DeltaCell
                    value={cpl != null ? formatTry(cpl, currency) : "—"}
                    delta={
                      cpl != null && prevCpl != null
                        ? deltaPct(cpl, prevCpl)
                        : null
                    }
                    invert
                  />
                </td>
              </>
            ) : (
              <>
                <td className="num">
                  <DeltaCell
                    value={
                      ecommerce
                        ? formatNumber(c.conv, 0)
                        : formatLead(primary)
                    }
                    delta={p ? deltaPct(primary, prevPrimary) : null}
                  />
                </td>
                <td className="num">
                  {ecommerce ? (
                    <DeltaCell
                      value={
                        c.spend > 0 ? `${formatNumber(cd.roas, 2)}x` : "—"
                      }
                      delta={
                        pd && c.spend > 0 && p!.spend > 0
                          ? deltaPct(cd.roas, pd.roas)
                          : null
                      }
                    />
                  ) : (
                    <DeltaCell
                      value={cpl != null ? formatTry(cpl, currency) : "—"}
                      delta={
                        cpl != null && prevCpl != null
                          ? deltaPct(cpl, prevCpl)
                          : null
                      }
                      invert
                    />
                  )}
                </td>
              </>
            )}
          </tr>
        );
      })}
    </DataTable>
  );
}
