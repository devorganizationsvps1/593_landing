"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useRef } from "react";
import Pager from "@/components/panel/ds/Pager";
import { campaignStage, formatRange } from "@/lib/panel/panel-campaign-rules";
import type { PanelCampaignRow } from "@/lib/panel/panel-campaigns";
import {
  AssigneeMark,
  CampaignLogo,
  EndingNote,
  Missing,
  RowActions,
  StagePill,
  TypeTag,
  type CampaignActions,
} from "./campaign-ui";

const PAGE_SIZE = 10;
const checkboxClass = "size-4 cursor-pointer rounded accent-[var(--panel-accent)]";

function DateCell({ row, today }: { row: PanelCampaignRow; today: string }) {
  const range = formatRange(row);
  if (!range) return <Missing label="Tarih girilmedi" />;
  return (
    <span className="flex items-start gap-2 text-[13px] text-panel-fg">
      <CalendarDays className="mt-0.5 size-4 shrink-0 text-panel-fg-secondary" aria-hidden />
      <span className="flex flex-col whitespace-nowrap tabular-nums">
        {range}
        <EndingNote row={row} today={today} />
      </span>
    </span>
  );
}

export default function CampaignTable({
  rows,
  today,
  page,
  onPage,
  selected,
  onSelect,
  actions,
  emptyText,
}: {
  rows: PanelCampaignRow[];
  today: string;
  page: number;
  onPage: (page: number) => void;
  selected: ReadonlySet<string>;
  onSelect: (ids: string[], on: boolean) => void;
  actions: CampaignActions;
  emptyText: string;
}) {
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  // Silme veya filtre sonrası boş sayfada kalınmaz.
  const current = Math.min(page, pageCount);
  const visible = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const ids = visible.map((r) => r.id);
  const checkedCount = ids.filter((id) => selected.has(id)).length;
  const { canEdit, busyIds } = actions;

  const headBox = useRef<HTMLInputElement>(null);
  const partial = checkedCount > 0 && checkedCount < ids.length;
  useEffect(() => {
    if (headBox.current) headBox.current.indeterminate = partial;
  }, [partial]);

  const rowBox = (row: PanelCampaignRow) => (
    <input
      type="checkbox"
      className={checkboxClass}
      aria-label={`Seç: ${row.brand.name}, ${row.headline}`}
      checked={selected.has(row.id)}
      onChange={(e) => onSelect([row.id], e.target.checked)}
    />
  );

  return (
    <section
      aria-label="Kampanya listesi"
      className="overflow-hidden rounded-panel-lg border border-panel-border bg-panel-surface shadow-panel"
    >
      {rows.length === 0 ? (
        <p className="px-5 py-14 text-center text-sm text-panel-fg-secondary">{emptyText}</p>
      ) : (
        <>
          {/* Geniş ekran: tablo */}
          <div className="relative hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1040px] text-left">
              <thead className="text-xs font-medium text-panel-fg-secondary">
                <tr className="border-b border-panel-border">
                  {canEdit ? (
                    <th scope="col" className="w-12 py-3 pl-5">
                      <input
                        ref={headBox}
                        type="checkbox"
                        className={checkboxClass}
                        aria-label="Bu sayfadakilerin tümünü seç"
                        checked={checkedCount === ids.length}
                        onChange={(e) => onSelect(ids, e.target.checked)}
                      />
                    </th>
                  ) : null}
                  <th scope="col" className={`py-3 pr-3 font-medium ${canEdit ? "pl-1" : "pl-5"}`}>Marka</th>
                  <th scope="col" className="px-3 py-3 font-medium">Kampanya</th>
                  <th scope="col" className="px-3 py-3 font-medium">Kampanya Türü</th>
                  <th scope="col" className="px-3 py-3 font-medium">Tarih Aralığı</th>
                  <th scope="col" className="px-3 py-3 font-medium">Durum</th>
                  <th scope="col" className="px-3 py-3 text-center font-medium">Sorumlu</th>
                  {canEdit ? <th scope="col" className="w-36 py-3 pl-3 pr-5 font-medium">İşlem</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-panel-border">
                {visible.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition hover:bg-panel-surface-muted/50 ${busyIds.has(row.id) ? "opacity-50" : ""}`}
                  >
                    {canEdit ? <td className="py-2.5 pl-5">{rowBox(row)}</td> : null}
                    <td className={`py-2.5 pr-3 ${canEdit ? "pl-1" : "pl-5"}`}>
                      <span className="flex items-center gap-3">
                        <CampaignLogo brand={row.brand} />
                        <span className="max-w-36 text-[13px] font-medium text-panel-fg">{row.brand.name}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="text-sm font-semibold text-panel-fg">{row.headline}</p>
                      {row.detail ? <p className="mt-0.5 text-xs text-panel-fg-secondary">{row.detail}</p> : null}
                    </td>
                    <td className="px-3 py-2.5"><TypeTag type={row.type} /></td>
                    <td className="px-3 py-2.5"><DateCell row={row} today={today} /></td>
                    <td className="px-3 py-2.5"><StagePill stage={campaignStage(row, today)} /></td>
                    <td className="px-3 py-2.5 text-center"><AssigneeMark person={row.assignee} /></td>
                    {canEdit ? (
                      <td className="py-2.5 pl-3 pr-5"><RowActions row={row} today={today} actions={actions} /></td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Dar ekran: kartlar */}
          <ul className="divide-y divide-panel-border md:hidden">
            {visible.map((row) => (
              <li key={row.id} className={`space-y-3 p-4 ${busyIds.has(row.id) ? "opacity-50" : ""}`}>
                <div className="flex items-center gap-3">
                  {canEdit ? rowBox(row) : null}
                  <CampaignLogo brand={row.brand} />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-panel-fg">{row.brand.name}</span>
                  <StagePill stage={campaignStage(row, today)} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-panel-fg">{row.headline}</p>
                  {row.detail ? <p className="mt-0.5 text-xs text-panel-fg-secondary">{row.detail}</p> : null}
                </div>
                {row.type || row.startsOn || row.endsOn ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {row.type ? <TypeTag type={row.type} /> : null}
                    {row.startsOn || row.endsOn ? <DateCell row={row} today={today} /> : null}
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  {row.assignee ? (
                    <AssigneeMark person={row.assignee} />
                  ) : (
                    <span className="text-xs text-panel-fg-secondary">Sorumlu atanmadı</span>
                  )}
                  <RowActions row={row} today={today} actions={actions} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-panel-border px-5 py-3.5">
        <p className="text-[13px] text-panel-fg-secondary" aria-live="polite">
          {pageCount > 1
            ? `${rows.length} kampanyadan ${(current - 1) * PAGE_SIZE + 1}–${Math.min(current * PAGE_SIZE, rows.length)} arası gösteriliyor`
            : `${rows.length} kampanya gösteriliyor`}
        </p>
        <Pager page={current} count={pageCount} onPage={onPage} />
      </div>
    </section>
  );
}
