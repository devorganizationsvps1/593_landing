"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";
import { DeltaPill } from "@/components/panel/brand/parts";
import { chipClass, fieldClass } from "@/components/panel/ds/buttons";
import { SocialIcon } from "@/components/panel/ds/social-icons";
import { formatNumber } from "@/lib/panel/format";
import type { BrandImage, InsightPlatform } from "@/lib/social-insights/types";
import { Avatar, platformStyle } from "./parts";

export type AccountRow = {
  href: string;
  brand: string;
  platform: InsightPlatform;
  name: string;
  username: string;
  pictureUrl: string | null;
  brandImage: BrandImage | null;
  followers: number | null;
  gain: number | null;
  gainDelta: number | null;
  median: number | null;
  medianDelta: number | null;
  /** Dönem başındaki takipçiye oranla artış, %. */
  growth: number | null;
  /** Son paylaşımdan bu yana; hiç paylaşım yoksa null. */
  idleDays: number | null;
  /** Alışılmış aralığın çok üstünde sessiz. */
  silent: boolean;
  winners: number;
  posts: number;
  /** Son çekim sorunu ya da "henüz okunmadı". */
  problem: string | null;
};

const FILTERS: Array<["all" | InsightPlatform, string]> = [["all", "Tümü"], ["instagram", "Instagram"], ["youtube", "YouTube"]];
type Sort = "growth" | "engagement" | "winners" | "idle" | "name";
const SORTS: Array<[Sort, string]> = [
  ["growth", "En çok büyüyen"],
  ["engagement", "İlgisi en çok artan"],
  ["winners", "Tutan içerik oranı"],
  ["idle", "En uzun süredir sessiz"],
  ["name", "Marka adı"],
];
/** Yeni gönderisi olmayan hesap "sessiz" sıralamasında en üste, diğerlerinde en sona gider. */
const sortValue: Record<Exclude<Sort, "name">, (r: AccountRow) => number> = {
  growth: (r) => r.growth ?? -Infinity,
  engagement: (r) => r.medianDelta ?? -Infinity,
  winners: (r) => (r.posts ? r.winners / r.posts : -Infinity),
  idle: (r) => r.idleDays ?? (r.problem ? -Infinity : Infinity),
};
const order = (sort: Sort) => (a: AccountRow, b: AccountRow) => {
  const byName = a.brand.localeCompare(b.brand, "tr");
  if (sort === "name") return byName;
  const [x, y] = [sortValue[sort](a), sortValue[sort](b)];
  return x === y ? byName : y > x ? 1 : -1;
};
const pct = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}%${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(Math.abs(v))}`;

const fold = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Tüm markaların hesapları; marka adı veya kullanıcı adıyla aranır. */
export default function AccountList({ rows }: { rows: AccountRow[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | InsightPlatform>("all");
  const [sort, setSort] = useState<Sort>("growth");
  const needle = fold(q.trim());
  const shown = rows.filter((r) => (filter === "all" || r.platform === filter) && (fold(r.brand).includes(needle) || fold(r.username).includes(needle))).sort(order(sort));
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Platform filtresi">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={chipClass(filter === key)}>
              {label} <span className="tabular-nums opacity-70">{key === "all" ? rows.length : rows.filter((r) => r.platform === key).length}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
        <label>
          <span className="sr-only">Sıralama</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${fieldClass} w-full`}>
            {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="relative sm:w-56">
          <span className="sr-only">Marka ara</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-panel-fg-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marka ara" className={`${fieldClass} w-full !pl-9`} />
        </label>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-panel-fg-secondary">Hesap bulunamadı. Aramayı veya filtreyi değiştirin.</p>
      ) : (
        <ul className="divide-y divide-panel-border overflow-hidden rounded-2xl border border-panel-border bg-panel-surface shadow-panel">
          {shown.map((r) => (
            <li key={r.href} style={platformStyle(r.platform)}>
              <Link href={r.href} className="flex items-center gap-4 px-4 py-4 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ads-accent)] sm:px-5">
                <Avatar name={r.name} src={r.pictureUrl} brandImage={r.brandImage} platform={r.platform} className="size-12" />
                <span className="grid min-w-0 flex-1 gap-x-6 gap-y-2 lg:grid-cols-[1.4fr_0.7fr_1.4fr_1.1fr_0.7fr_0.9fr] lg:items-center">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-panel-fg">{r.brand}</span>
                    <span className="flex items-center gap-1.5 text-xs text-panel-fg-secondary"><SocialIcon platform={r.platform} brand className="size-3.5" />@{r.username}</span>
                    {r.problem ? <span className="block text-xs font-medium text-amber-800">{r.problem}</span> : null}
                  </span>
                  <Cell label={r.platform === "youtube" ? "Abone" : "Takipçi"} value={r.followers == null ? "—" : formatNumber(r.followers)} />
                  <Cell label="Yeni" value={r.gain == null ? "—" : `${r.gain > 0 ? "+" : ""}${formatNumber(r.gain)}`} extra={<><span className="text-xs font-normal text-panel-fg-secondary">{r.growth == null ? null : pct(r.growth)}</span><DeltaPill value={r.gainDelta} /></>} />
                  <Cell label={r.platform === "youtube" ? "Video başına" : "Gönderi başına"} value={r.median == null ? "—" : formatNumber(Math.round(r.median))} extra={<DeltaPill value={r.medianDelta} />} />
                  <Cell label="Tutan içerik" value={`${r.winners} / ${r.posts}`} />
                  <Cell label="Son paylaşım" value={r.idleDays == null ? "—" : r.idleDays === 0 ? "Bugün" : `${r.idleDays} gün önce`} warn={r.silent} />
                </span>
                <ChevronRight className="size-5 shrink-0 text-panel-fg-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Cell({ label, value, extra, warn = false }: { label: string; value: string; extra?: ReactNode; warn?: boolean }) {
  return (
    <span className="flex items-center justify-between gap-2 text-sm lg:block">
      <span className="text-xs text-panel-fg-secondary">{label}</span>
      <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold tabular-nums ${warn ? "text-red-700" : "text-panel-fg"}`}>{value}{extra}</span>
    </span>
  );
}
