"use client";

import {
  ArrowDownUp,
  ChartNoAxesColumn,
  Check,
  CirclePause,
  House,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Move,
  Search,
  Shapes,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import BrandArrangeGrid from "@/components/panel/brands/BrandArrangeGrid";
import BrandCard from "@/components/panel/brands/BrandCard";
import { BRAND_GRID, StatCard, TYPE_LABEL } from "@/components/panel/brands/brand-parts";
import { BulkSyncMenu } from "@/components/panel/SyncButton";
import Pager from "@/components/panel/ds/Pager";
import SelectBox from "@/components/panel/ds/SelectBox";
import type { BrandDirectory as Directory } from "@/lib/panel/brand-directory";
import { formatNumber } from "@/lib/panel/format";
import { foldText } from "@/lib/text/fold";

export type BrandStatus = "all" | "active" | "inactive";
type Sort = "saved" | "az" | "za" | "campaigns";

const PAGE_SIZE = 12;
const STATUSES: { id: BrandStatus; label: string }[] = [
  { id: "all", label: "Tümü" },
  { id: "active", label: "Aktif" },
  { id: "inactive", label: "Devre dışı" },
];

/** Durumu okunamayan marka 0'ın da altında sıralanır. */
const adsRank = (r: Directory["rows"][number]) => (r.campaigns.known.length ? r.campaigns.active : -1);

function hrefFor(status: BrandStatus, table: boolean): string {
  const q = new URLSearchParams();
  if (status !== "all") q.set("status", status);
  if (table) q.set("view", "table");
  const qs = q.toString();
  return qs ? `/brands?${qs}` : "/brands";
}

/** Markalar: özet, filtreler, kart ızgarası; tablo görünümü sunucudan `table` ile gelir. */
export default function BrandDirectory({
  data,
  initialStatus,
  table,
  addBrand,
}: {
  data: Directory;
  initialStatus: BrandStatus;
  table: ReactNode | null;
  addBrand: ReactNode;
}) {
  const { rows, added } = data;
  const [status, setStatus] = useState(initialStatus);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<Sort>("saved");
  const [page, setPage] = useState(1);
  const [arranging, setArranging] = useState(false);

  const matching = useMemo(() => {
    const q = foldText(query.trim());
    return rows.filter(
      (r) =>
        (!type || r.type === type) &&
        (!q ||
          foldText(
            `${r.name} ${r.slug} ${r.website ?? ""} ${r.type ? TYPE_LABEL[r.type] : ""}`,
          ).includes(q)),
    );
  }, [rows, query, type]);

  const inStatus = (list: Directory["rows"], s: BrandStatus) =>
    s === "all" ? list : list.filter((r) => r.visible === (s === "active"));

  const visible = useMemo(() => {
    const list = status === "all" ? matching : matching.filter((r) => r.visible === (status === "active"));
    if (sort === "saved") return list;
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "tr");
    return [...list].sort((a, b) =>
      sort === "za" ? byName(b, a) : sort === "campaigns" ? adsRank(b) - adsRank(a) || byName(a, b) : byName(a, b),
    );
  }, [matching, status, sort]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const shown = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const activeCount = inStatus(rows, "active").length;
  const tableStatus = initialStatus === "inactive" ? "inactive" : "active";

  function changeStatus(next: BrandStatus) {
    setStatus(next);
    setPage(1);
    window.history.replaceState(null, "", hrefFor(next, false));
  }

  function startArranging() {
    // Sıra, aynı durumdaki markaların tamamı için kaydedilir.
    if (status === "all") changeStatus("active");
    setQuery("");
    setType("");
    setSort("saved");
    setArranging(true);
  }

  const tab = (on: boolean) =>
    `inline-flex min-h-10 items-center rounded-panel-md border px-4 text-sm font-semibold tabular-nums transition ${
      on
        ? "border-panel-accent bg-panel-accent text-white"
        : "border-panel-border bg-panel-surface text-panel-fg shadow-panel hover:border-panel-border-strong"
    }`;
  const viewTab = (on: boolean) =>
    `inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition ${
      on ? "bg-red-50 text-panel-accent" : "text-panel-fg hover:bg-panel-surface-muted"
    }`;

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Konum" className="flex items-center gap-2 text-[13px]">
            <Link href="/brands" aria-label="Ana sayfa" className="text-panel-fg-secondary hover:text-panel-fg">
              <House className="size-4" aria-hidden />
            </Link>
            <span className="text-panel-fg-muted" aria-hidden>/</span>
            <span aria-current="page" className="font-medium text-panel-fg">Markalar</span>
          </nav>
          {table ? null : (
            <label className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-panel-fg-secondary" aria-hidden />
              <input
                type="search"
                value={query}
                disabled={arranging}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Marka, tür veya domain ara…"
                aria-label="Marka, tür veya domain ara"
                className="h-11 w-full rounded-panel-md border border-panel-border bg-panel-surface pl-10 pr-3 text-sm text-panel-fg shadow-panel placeholder:text-panel-fg-secondary disabled:opacity-60"
              />
            </label>
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-panel-fg">Markalar</h1>
            <p className="mt-1 text-sm text-panel-fg-secondary">
              Ajans portföyündeki tüm markaları tek merkezden yönetin.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BulkSyncMenu />
            {addBrand}
          </div>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={Layers}
          tone="bg-red-50 text-panel-accent"
          label="Toplam marka"
          value={formatNumber(rows.length)}
          note={
            added > 0 ? (
              <span title="Bu ay eklenen" className="ml-auto rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <span aria-hidden>↑ +{added}</span>
                <span className="sr-only">Bu ay {added} marka eklendi</span>
              </span>
            ) : null
          }
        />
        <StatCard
          icon={ChartNoAxesColumn}
          tone="bg-emerald-50 text-emerald-700"
          label="Aktif marka"
          value={formatNumber(activeCount)}
        />
        <StatCard
          icon={CirclePause}
          tone="bg-zinc-100 text-zinc-700"
          label="Devre dışı"
          value={formatNumber(rows.length - activeCount)}
        />
        <StatCard
          icon={Link2}
          tone="bg-violet-50 text-violet-700"
          label="Entegrasyonlu"
          value={formatNumber(rows.filter((r) => r.connected).length)}
          title="Kullandığı Meta, Google Ads ve GA4 hesaplarının hepsi eşleşmiş markalar"
          note={<span className="text-xs text-panel-fg-secondary">Meta · Google · GA4</span>}
        />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {table
            ? STATUSES.filter((s) => s.id !== "all").map((s) => (
                <Link
                  key={s.id}
                  href={hrefFor(s.id, true)}
                  aria-current={tableStatus === s.id ? "page" : undefined}
                  className={tab(tableStatus === s.id)}
                >
                  {s.label} ({inStatus(rows, s.id).length})
                </Link>
              ))
            : STATUSES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={status === s.id}
                  disabled={arranging}
                  onClick={() => changeStatus(s.id)}
                  className={`${tab(status === s.id)} disabled:opacity-60`}
                >
                  {s.label} ({inStatus(matching, s.id).length})
                </button>
              ))}
          {table ? null : (
            <SelectBox
              icon={Shapes}
              aria-label="Marka türü"
              className="w-44"
              value={type}
              disabled={arranging}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tüm türler</option>
              <option value="ecommerce">{TYPE_LABEL.ecommerce}</option>
              <option value="lead">{TYPE_LABEL.lead}</option>
            </SelectBox>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Görünüm" className="inline-flex rounded-panel-md border border-panel-border bg-panel-surface p-1 shadow-panel">
            <Link href={hrefFor(table ? tableStatus : status, false)} aria-current={table ? undefined : "page"} className={viewTab(!table)}>
              <LayoutGrid className="size-4" aria-hidden />
              Kart
            </Link>
            <Link href={hrefFor(status === "all" ? "active" : status, true)} aria-current={table ? "page" : undefined} className={viewTab(Boolean(table))}>
              <List className="size-4" aria-hidden />
              Tablo
            </Link>
          </div>
          {table ? null : (
            <>
              <SelectBox
                icon={ArrowDownUp}
                aria-label="Sıralama"
                className="w-48"
                value={sort}
                disabled={arranging}
                onChange={(e) => {
                  setSort(e.target.value as Sort);
                  setPage(1);
                }}
              >
                <option value="saved">Kayıtlı sıra</option>
                <option value="az">A-Z</option>
                <option value="za">Z-A</option>
                <option value="campaigns">Aktif reklam sayısı</option>
              </SelectBox>
              <button
                type="button"
                aria-pressed={arranging}
                onClick={() => (arranging ? setArranging(false) : startArranging())}
                className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition ${
                  arranging
                    ? "border-panel-accent bg-panel-accent text-white"
                    : "border-zinc-200 bg-white text-zinc-900 shadow-panel hover:border-zinc-300"
                }`}
              >
                {arranging ? <Check className="size-4" aria-hidden /> : <Move className="size-4" aria-hidden />}
                {arranging ? "Bitti" : "Sırayı düzenle"}
              </button>
            </>
          )}
        </div>
      </div>

      {table ??
        (arranging ? (
          <BrandArrangeGrid key={status} brands={visible} />
        ) : visible.length === 0 ? (
          <p className="rounded-panel-lg border border-dashed border-panel-border bg-panel-surface px-4 py-12 text-center text-sm text-panel-fg-secondary">
            {query || type
              ? "Aramaya veya filtreye uyan marka yok."
              : status === "inactive"
                ? "Devre dışı marka yok."
                : "Henüz marka yok. Yeni marka ekleyin."}
          </p>
        ) : (
          <>
            <ul className={BRAND_GRID}>
              {shown.map((row) => (
                <li key={row.slug}>
                  <BrandCard brand={row} />
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm tabular-nums text-panel-fg-secondary">
                {pageCount > 1
                  ? `${visible.length} markadan ${(current - 1) * PAGE_SIZE + 1}-${(current - 1) * PAGE_SIZE + shown.length} arası gösteriliyor`
                  : `${visible.length} marka gösteriliyor`}
              </p>
              {pageCount > 1 ? <Pager page={current} count={pageCount} onPage={setPage} /> : null}
            </div>
          </>
        ))}
    </div>
  );
}
