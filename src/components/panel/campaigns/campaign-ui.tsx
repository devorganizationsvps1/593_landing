"use client";

import { Copy, Ellipsis, Gift, Pencil, Tag } from "lucide-react";
import type { ReactNode } from "react";
import ActionMenu, { type ActionMenuItem } from "@/components/panel/ds/ActionMenu";
import { brandInitials, resolveBrandCover } from "@/lib/panel/brand-logos";
import {
  CAMPAIGN_STAGES,
  STAGE_LABEL,
  TYPE_LABEL,
  campaignStage,
  endingInDays,
  type CampaignStage,
  type PanelCampaignType,
} from "@/lib/panel/panel-campaign-rules";
import type {
  PanelCampaignBrand,
  PanelCampaignPerson,
  PanelCampaignRow,
} from "@/lib/panel/panel-campaigns";

/** Liste, kanban ve takvimin ortak kullandığı satır işlemleri. */
export type CampaignActions = {
  canEdit: boolean;
  busyIds: ReadonlySet<string>;
  onEdit: (row: PanelCampaignRow) => void;
  onDuplicate: (row: PanelCampaignRow) => void;
  onMove: (row: PanelCampaignRow, stage: CampaignStage) => void;
  onRemove: (row: PanelCampaignRow) => void;
};

const STAGE_TONE: Record<CampaignStage, { badge: string; dot: string; bar: string }> = {
  active: {
    badge: "bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-600",
    bar: "border-emerald-200 bg-emerald-50 text-emerald-900",
  },
  planned: {
    badge: "bg-sky-50 text-sky-700",
    dot: "bg-sky-600",
    bar: "border-sky-200 bg-sky-50 text-sky-900",
  },
  draft: {
    badge: "bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
    bar: "border-amber-200 bg-amber-50 text-amber-900",
  },
  off: {
    badge: "bg-zinc-100 text-zinc-600",
    dot: "bg-zinc-400",
    bar: "border-zinc-200 bg-zinc-100 text-zinc-700",
  },
  past: {
    badge: "bg-zinc-100 text-zinc-600",
    dot: "bg-zinc-400",
    bar: "border-zinc-200 bg-zinc-50 text-zinc-500",
  },
};

export const stageDot = (stage: CampaignStage) => STAGE_TONE[stage].dot;
export const stageBar = (stage: CampaignStage) => STAGE_TONE[stage].bar;

export function StagePill({ stage }: { stage: CampaignStage }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STAGE_TONE[stage].badge}`}
    >
      <span className={`size-2 rounded-full ${STAGE_TONE[stage].dot}`} aria-hidden />
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function TypeTag({ type }: { type: PanelCampaignType | null }) {
  if (!type) return <Missing label="Tür seçilmedi" />;
  const Icon = type === "gift" ? Gift : Tag;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-panel-border bg-panel-surface px-2 py-1 text-xs font-medium text-panel-fg">
      <Icon className="size-3.5 shrink-0 text-panel-accent" aria-hidden />
      {TYPE_LABEL[type]}
    </span>
  );
}

/** Girilmemiş alan: gözle "—", ekran okuyucuda açıklama. */
export function Missing({ label }: { label: string }) {
  return (
    <span className="text-panel-fg-secondary" title={label}>
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function EndingNote({ row, today }: { row: PanelCampaignRow; today: string }) {
  const left = endingInDays(row, today);
  if (left == null) return null;
  return (
    <span className="text-xs font-medium text-panel-warn">
      {left === 0 ? "Bugün bitiyor" : `${left} gün kaldı`}
    </span>
  );
}

export function CampaignLogo({ brand }: { brand: PanelCampaignBrand }) {
  const media = resolveBrandCover(brand);
  return (
    <span className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-panel-border bg-white">
      {media ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={media.src}
          alt=""
          loading="lazy"
          draggable={false}
          className={media.fit === "cover" ? "size-full object-cover" : "size-full object-contain p-1"}
        />
      ) : (
        <span className="text-xs font-semibold text-panel-fg-secondary">{brandInitials(brand.name)}</span>
      )}
    </span>
  );
}

export function AssigneeMark({ person }: { person: PanelCampaignPerson | null }) {
  if (!person) return <Missing label="Sorumlu atanmadı" />;
  return (
    <span
      title={person.label}
      className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-200/70 text-[11px] font-semibold text-zinc-700"
    >
      {person.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.avatarUrl} alt="" loading="lazy" draggable={false} className="size-full object-cover" />
      ) : (
        <span aria-hidden>{brandInitials(person.label)}</span>
      )}
      <span className="sr-only">{person.label}</span>
    </span>
  );
}

export function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-9 items-center justify-center rounded-lg border border-panel-border bg-panel-surface text-panel-fg-secondary transition hover:bg-panel-surface-muted hover:text-panel-fg disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** Düzenle · Kopyala · diğer işlemler. */
export function RowActions({
  row,
  today,
  actions,
}: {
  row: PanelCampaignRow;
  today: string;
  actions: CampaignActions;
}) {
  if (!actions.canEdit) return null;
  const busy = actions.busyIds.has(row.id);
  return (
    <div className="flex items-center gap-1.5">
      <IconButton label={`Düzenle: ${row.headline}`} disabled={busy} onClick={() => actions.onEdit(row)}>
        <Pencil className="size-4" aria-hidden />
      </IconButton>
      <IconButton label={`Kopyala: ${row.headline}`} disabled={busy} onClick={() => actions.onDuplicate(row)}>
        <Copy className="size-4" aria-hidden />
      </IconButton>
      <MoreMenu row={row} today={today} actions={actions} />
    </div>
  );
}

const MOVE_LABEL: Record<CampaignStage, string> = {
  active: "Aktif yap",
  planned: "Planla",
  draft: "Taslağa al",
  off: "Pasife al",
  past: "Arşivle",
};

export function MoreMenu({
  row,
  today,
  actions,
  withEdit = false,
}: {
  row: PanelCampaignRow;
  today: string;
  actions: CampaignActions;
  /** Kanban kartında düzenle ve kopyala da menüde durur. */
  withEdit?: boolean;
}) {
  const stage = campaignStage(row, today);

  const items: ActionMenuItem[] = [
    ...(withEdit
      ? [
          { label: "Düzenle", run: () => actions.onEdit(row) },
          { label: "Kopyala", run: () => actions.onDuplicate(row) },
        ]
      : []),
    ...CAMPAIGN_STAGES.filter((s) => s !== stage).map((s) => ({
      label: MOVE_LABEL[s],
      run: () => actions.onMove(row, s),
    })),
    { label: "Sil", danger: true, run: () => actions.onRemove(row) },
  ];

  return (
    <ActionMenu
      label={`Diğer işlemler: ${row.headline}`}
      items={items}
      disabled={actions.busyIds.has(row.id)}
      className="inline-flex size-9 items-center justify-center rounded-lg text-panel-fg-secondary transition hover:bg-panel-surface-muted hover:text-panel-fg disabled:opacity-40"
    >
      <Ellipsis className="size-4" aria-hidden />
    </ActionMenu>
  );
}
