"use client";

import { useState, type ReactNode } from "react";
import { DataTable, type DataTableHeader } from "@/components/panel/ds/DataTable";
import { accentChip } from "@/components/panel/brand/parts";

/** Uzun tablo: ilk `initial` satır görünür, kalanı düğmeyle açılır. */
export default function ExpandableTable({
  headers,
  numericCols,
  rows,
  initial = 10,
}: {
  headers: DataTableHeader[];
  numericCols?: number[];
  rows: ReactNode[];
  initial?: number;
}) {
  const [all, setAll] = useState(false);
  const hidden = rows.length - initial;
  return (
    <div className="space-y-3">
      <DataTable headers={headers} numericCols={numericCols}>
        {all ? rows : rows.slice(0, initial)}
      </DataTable>
      {hidden > 0 ? (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={accentChip(false)}>
          {all ? "Daha az göster" : `Kalan ${hidden} satırı göster`}
        </button>
      ) : null}
    </div>
  );
}
