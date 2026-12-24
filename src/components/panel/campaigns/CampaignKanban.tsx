"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useState } from "react";
import {
  CAMPAIGN_STAGES,
  STAGE_LABEL,
  campaignStage,
  formatRange,
  type CampaignStage,
} from "@/lib/panel/panel-campaign-rules";
import type { PanelCampaignRow } from "@/lib/panel/panel-campaigns";
import {
  AssigneeMark,
  CampaignLogo,
  EndingNote,
  MoreMenu,
  TypeTag,
  stageDot,
  type CampaignActions,
} from "./campaign-ui";

/** Durum sütunları. Kart sürüklenir; klavyede aynı işlem kart menüsündedir. */
export default function CampaignKanban({
  rows,
  today,
  actions,
}: {
  rows: PanelCampaignRow[];
  today: string;
  actions: CampaignActions;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const dragged = rows.find((r) => r.id === dragId);

  return (
    <DndContext
      id="campaign-kanban"
      sensors={sensors}
      onDragStart={(e) => setDragId(String(e.active.id))}
      onDragCancel={() => setDragId(null)}
      onDragEnd={(e) => {
        setDragId(null);
        const row = rows.find((r) => r.id === e.active.id);
        const target = e.over?.id as CampaignStage | undefined;
        if (row && target && target !== campaignStage(row, today)) actions.onMove(row, target);
      }}
    >
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[1080px] grid-cols-5 gap-3">
          {CAMPAIGN_STAGES.map((stage) => (
            <Column
              key={stage}
              stage={stage}
              rows={rows.filter((r) => campaignStage(r, today) === stage)}
              today={today}
              actions={actions}
            />
          ))}
        </div>
      </div>
      <DragOverlay>
        {dragged ? (
          <div className="rounded-panel-md border border-panel-border-strong bg-panel-surface p-3 shadow-panel-md">
            <CardBody row={dragged} today={today} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  stage,
  rows,
  today,
  actions,
}: {
  stage: CampaignStage;
  rows: PanelCampaignRow[];
  today: string;
  actions: CampaignActions;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section
      ref={setNodeRef}
      aria-label={STAGE_LABEL[stage]}
      className={`flex min-h-64 flex-col rounded-panel-lg border p-2 transition ${
        isOver ? "border-panel-accent bg-panel-accent-soft" : "border-panel-border bg-panel-surface-muted"
      }`}
    >
      <h2 className="flex items-center gap-2 px-1.5 pb-2.5 pt-1 text-[13px] font-semibold text-panel-fg">
        <span className={`size-2 rounded-full ${stageDot(stage)}`} aria-hidden />
        {STAGE_LABEL[stage]}
        <span className="font-medium tabular-nums text-panel-fg-secondary">{rows.length}</span>
      </h2>
      <ul className="max-h-[36rem] space-y-2 overflow-y-auto">
        {rows.map((row) => (
          <Card key={row.id} row={row} today={today} actions={actions} />
        ))}
      </ul>
      {rows.length === 0 ? (
        <p className="px-2 py-8 text-center text-xs text-panel-fg-secondary">Kampanya yok</p>
      ) : null}
    </section>
  );
}

function Card({
  row,
  today,
  actions,
}: {
  row: PanelCampaignRow;
  today: string;
  actions: CampaignActions;
}) {
  const busy = actions.busyIds.has(row.id);
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: row.id,
    disabled: !actions.canEdit || busy,
  });
  return (
    <li
      ref={setNodeRef}
      className={`relative rounded-panel-md border border-panel-border bg-panel-surface p-3 shadow-panel ${
        isDragging || busy ? "opacity-40" : ""
      }`}
    >
      <div {...listeners} className={actions.canEdit ? "cursor-grab select-none" : undefined}>
        <CardBody row={row} today={today} />
      </div>
      {actions.canEdit ? (
        <div className="absolute right-1.5 top-2.5">
          <MoreMenu row={row} today={today} actions={actions} withEdit />
        </div>
      ) : null}
    </li>
  );
}

function CardBody({ row, today }: { row: PanelCampaignRow; today: string }) {
  const range = formatRange(row);
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 pr-8">
        <CampaignLogo brand={row.brand} />
        <span className="min-w-0 text-xs font-medium text-panel-fg-secondary">{row.brand.name}</span>
      </div>
      <div>
        <p className="text-[13px] font-semibold leading-snug text-panel-fg">{row.headline}</p>
        {row.detail ? <p className="mt-0.5 text-xs text-panel-fg-secondary">{row.detail}</p> : null}
      </div>
      {row.type ? <TypeTag type={row.type} /> : null}
      {range || row.assignee ? (
        <div className="flex items-end justify-between gap-2">
          <span className="flex flex-col text-xs tabular-nums text-panel-fg-secondary">
            {range}
            <EndingNote row={row} today={today} />
          </span>
          {row.assignee ? <AssigneeMark person={row.assignee} /> : null}
        </div>
      ) : null}
    </div>
  );
}
