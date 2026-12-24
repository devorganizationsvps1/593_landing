"use client";

import DatePicker from "@/components/panel/ds/DatePicker";
import SelectBox from "@/components/panel/ds/SelectBox";
import { ArrowLeftRight, CalendarDays } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import {
  PeriodNavStatusLine,
  PeriodSpinner,
} from "@/components/panel/period-nav/PeriodNavUi";
import { usePeriodNavigation } from "@/components/panel/period-nav/usePeriodNavigation";
import {
  buildPeriodHref,
  PANEL_PERIOD_PRESETS,
  parsePanelPeriod,
  type PanelPeriod,
} from "@/lib/panel/period";

const PRESETS = PANEL_PERIOD_PRESETS;

/**
 * Açılır preset + özel aralık + önceki dönem karşılaştırma.
 */
export default function PeriodFilterBar({
  label,
  showCompare = true,
  defaultCompare = false,
  boxed = false,
}: {
  label?: string;
  showCompare?: boolean;
  /** true ise parametre yokken karşılaştırma açıktır; kapatmak compare=0 yazar. */
  defaultCompare?: boolean;
  /** İkonlu, büyük seçim kutuları (Meta / Google kontrol). */
  boxed?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { navigate, busy, status, activeKey, label: navLabel } =
    usePeriodNavigation();
  const active = parsePanelPeriod(searchParams.get("period"));
  const start = searchParams.get("start") ?? "";
  const end = searchParams.get("end") ?? "";
  const compareOn = defaultCompare
    ? searchParams.get("compare") !== "0"
    : searchParams.get("compare") === "1";
  const [customOpen, setCustomOpen] = useState(active === "custom");
  const selectId = useId();

  const activePreset =
    PRESETS.find((p) => p.period === active) ??
    (active === "custom" ? { period: "custom" as const, label: "Özel aralık" } : PRESETS[4]!);

  function go(
    period: PanelPeriod,
    navLabelText: string,
    custom?: { start: string; end: string },
  ) {
    const href = buildPeriodHref(
      pathname || "/",
      {
        period,
        start: custom?.start,
        end: custom?.end,
      },
      searchParams,
    );
    navigate(href, { key: period, label: navLabelText });
  }

  function setCompare(on: boolean) {
    const next = new URLSearchParams(searchParams.toString());
    if (defaultCompare) {
      if (on) next.delete("compare");
      else next.set("compare", "0");
    } else if (on) next.set("compare", "1");
    else next.delete("compare");
    const qs = next.toString();
    navigate(qs ? `${pathname}?${qs}` : pathname || "/", {
      key: "compare",
      label: on ? "Önceki dönemle karşılaştırma" : "Karşılaştırmasız",
    });
  }

  function pickPeriod(v: string) {
    if (v === "custom") {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    const preset = PRESETS.find((p) => p.period === v);
    if (preset) go(preset.period, preset.label);
  }

  const customLabel = boxed
    ? "inline-flex"
    : "text-[10px] font-medium uppercase tracking-wide text-zinc-500";
  const customField = boxed
    ? "h-11 w-44 rounded-xl border border-zinc-200 bg-white px-3.5 text-sm font-medium text-zinc-900 shadow-panel"
    : "mt-0.5 w-40 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-800";

  const periodOptions = (
    <>
      {PRESETS.map((p) => (
        <option key={p.period} value={p.period}>
          {p.label}
        </option>
      ))}
      <option value="custom">Özel aralık…</option>
    </>
  );
  const compareOptions = (
    <>
      <option value="off">Karşılaştırma yok</option>
      <option value="prev">Önceki dönem</option>
    </>
  );

  return (
    <div
      className={`flex flex-col gap-2 sm:flex-row sm:flex-wrap ${boxed ? "sm:items-center" : "sm:items-end"} sm:justify-between`}
      aria-busy={busy}
    >
      {boxed ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <SelectBox
            icon={CalendarDays}
            aria-label="Dönem"
            className="w-52"
            disabled={busy}
            value={active}
            onChange={(e) => pickPeriod(e.target.value)}
          >
            {periodOptions}
          </SelectBox>
          {showCompare ? (
            <SelectBox
              icon={ArrowLeftRight}
              aria-label="Karşılaştırma"
              className="w-56"
              disabled={busy}
              value={compareOn ? "prev" : "off"}
              onChange={(e) => setCompare(e.target.value === "prev")}
            >
              {compareOptions}
            </SelectBox>
          ) : null}
          {busy ? <PeriodSpinner /> : null}
        </div>
      ) : (
      <div className="flex flex-wrap items-end gap-2">
        <label
          htmlFor={selectId}
          className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500"
        >
          Dönem
          <select
            id={selectId}
            disabled={busy}
            value={active === "custom" ? "custom" : active}
            onChange={(e) => pickPeriod(e.target.value)}
            className="mt-0.5 block min-w-[11rem] rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 outline-none focus:border-[#e91825]/40 focus:ring-2 focus:ring-[#e91825]/15"
          >
            {periodOptions}
          </select>
        </label>

        {showCompare ? (
          <label className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
            Karşılaştırma
            <select
              disabled={busy}
              value={compareOn ? "prev" : "off"}
              onChange={(e) => setCompare(e.target.value === "prev")}
              className="mt-0.5 block min-w-[12rem] rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 outline-none focus:border-[#e91825]/40 focus:ring-2 focus:ring-[#e91825]/15"
            >
              {compareOptions}
            </select>
          </label>
        ) : null}

        {busy ? (
          <span className="inline-flex items-center gap-1.5 pb-1.5 text-xs text-zinc-500">
            <PeriodSpinner />
            {activePreset.label}
          </span>
        ) : null}
      </div>
      )}

      {customOpen || active === "custom" ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const s = String(fd.get("start") || "");
            const en = String(fd.get("end") || "");
            if (!s || !en) return;
            go("custom", "Özel aralık", { start: s, end: en });
          }}
        >
          <label className={customLabel}>
            <span className={boxed ? "sr-only" : undefined}>Başlangıç</span>
            <DatePicker
              name="start"
              defaultValue={active === "custom" ? start : ""}
              placeholder={boxed ? "Başlangıç" : undefined}
              className={customField}
            />
          </label>
          <label className={customLabel}>
            <span className={boxed ? "sr-only" : undefined}>Bitiş</span>
            <DatePicker
              name="end"
              defaultValue={active === "custom" ? end : ""}
              placeholder={boxed ? "Bitiş" : undefined}
              className={customField}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className={
              boxed
                ? "h-11 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-semibold text-zinc-900 shadow-panel transition hover:border-zinc-300 disabled:opacity-60"
                : "inline-flex items-center gap-1.5 rounded-md border border-[#e91825]/40 bg-[#e91825]/10 px-2.5 py-1 text-xs font-medium text-[#e91825] disabled:opacity-60"
            }
          >
            Uygula
          </button>
        </form>
      ) : null}

      {status === "idle" && label ? (
        <p className="w-full text-xs text-zinc-500 sm:w-auto">{label}</p>
      ) : null}
      <PeriodNavStatusLine status={status} label={navLabel} />
    </div>
  );
}
