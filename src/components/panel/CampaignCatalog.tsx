"use client";

import {
  Archive,
  CalendarDays,
  FileText,
  Filter,
  House,
  Kanban,
  Megaphone,
  Plus,
  Search,
  Table2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import CampaignCalendar from "@/components/panel/campaigns/CampaignCalendar";
import CampaignForm, { type CampaignDraft } from "@/components/panel/campaigns/CampaignForm";
import CampaignKanban from "@/components/panel/campaigns/CampaignKanban";
import CampaignTable from "@/components/panel/campaigns/CampaignTable";
import type { CampaignActions } from "@/components/panel/campaigns/campaign-ui";
import DatePicker from "@/components/panel/ds/DatePicker";
import FilterListbox from "@/components/panel/ds/FilterListbox";
import { BrandLogo, PersonAvatar } from "@/components/panel/ds/ListboxVisuals";
import { alertDialog, confirmDialog } from "@/components/panel/ds/confirm";
import {
  CAMPAIGN_STAGES,
  ENDING_SOON_DAYS,
  PANEL_CAMPAIGN_TYPES,
  STAGE_LABEL,
  TYPE_LABEL,
  addDays,
  campaignStage,
  endingInDays,
  foldText,
  overlapsRange,
  stageChangeIssue,
  startedThisWeek,
  statusForStage,
  type CampaignStage,
} from "@/lib/panel/panel-campaign-rules";
import type {
  PanelCampaignBrand,
  PanelCampaignPerson,
  PanelCampaignRow,
} from "@/lib/panel/panel-campaigns";

type StageFilter = CampaignStage | "all";
type View = "list" | "kanban" | "calendar";

const VIEWS: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "list", label: "Liste", icon: Table2 },
  { id: "kanban", label: "Kanban", icon: Kanban },
  { id: "calendar", label: "Takvim", icon: CalendarDays },
];

const RANGES = [
  { value: "month", label: "Bu ay" },
  { value: "next-month", label: "Gelecek ay" },
  { value: "next-30", label: "Önümüzdeki 30 gün" },
  { value: "custom", label: "Özel aralık" },
];

const NO_FILTERS = { query: "", brandId: "all", range: "", from: "", to: "", type: "", assigneeId: "" };

const control =
  "min-h-11 w-full rounded-panel-md border border-panel-border bg-panel-surface text-[13px] font-medium text-panel-fg shadow-panel";

function blankDraft(tenantId: string, status: CampaignDraft["status"]): CampaignDraft {
  return { id: null, tenantId, headline: "", detail: "", status, type: "", startsOn: "", endsOn: "", assigneeId: "" };
}

function rangeDates(range: string, today: string): { from: string; to: string } {
  if (range === "next-30") return { from: today, to: addDays(today, 30) };
  const monthStart = (ymd: string) => `${ymd.slice(0, 7)}-01`;
  const start = monthStart(today);
  const next = monthStart(addDays(start, 31));
  if (range === "month") return { from: start, to: addDays(next, -1) };
  if (range === "next-month") return { from: next, to: addDays(monthStart(addDays(next, 31)), -1) };
  return { from: "", to: "" };
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || "İşlem tamamlanamadı");
  }
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "İşlem tamamlanamadı");

export default function CampaignCatalog({
  campaigns,
  brands,
  staff,
  today,
  canEdit,
  initial,
}: {
  campaigns: PanelCampaignRow[];
  brands: PanelCampaignBrand[];
  staff: PanelCampaignPerson[];
  /** İstanbul'a göre bugün, YYYY-MM-DD. */
  today: string;
  canEdit: boolean;
  /** Marka sayfasındaki kısayollardan gelen açılış durumu. */
  initial: { brandId: string | null; calendar: boolean; create: boolean };
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(initial.calendar ? "calendar" : "list");
  const [stage, setStage] = useState<StageFilter>(initial.brandId ? "all" : "active");
  const [filters, setFilters] = useState({ ...NO_FILTERS, brandId: initial.brandId ?? "all" });
  const [moreOpen, setMoreOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState<CampaignDraft | null>(() =>
    initial.create && canEdit ? blankDraft(initial.brandId ?? "", "draft") : null,
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Durum dışındaki filtreler; sekme sayıları bu listeden çıkar.
  const matching = useMemo(() => {
    const q = foldText(filters.query.trim());
    const { from, to } = filters.range === "custom" ? filters : rangeDates(filters.range, today);
    return campaigns.filter(
      (c) =>
        (filters.brandId === "all" || c.brand.id === filters.brandId) &&
        (!filters.type || c.type === filters.type) &&
        (!filters.assigneeId || c.assignee?.id === filters.assigneeId) &&
        ((!from && !to) || overlapsRange(c, from, to)) &&
        (!q || foldText(`${c.headline} ${c.detail} ${c.brand.name}`).includes(q)),
    );
  }, [campaigns, filters, today]);

  const count = (list: PanelCampaignRow[], s: CampaignStage) =>
    list.filter((c) => campaignStage(c, today) === s).length;
  const visible =
    stage === "all" ? matching : matching.filter((c) => campaignStage(c, today) === stage);
  const picked = visible.filter((c) => selected.has(c.id));

  const startedCount = campaigns.filter((c) => startedThisWeek(c, today)).length;
  const endingCount = campaigns.filter((c) => endingInDays(c, today) != null).length;
  const extraCount =
    (filters.type ? 1 : 0) + (filters.assigneeId ? 1 : 0) + (filters.range === "custom" ? 1 : 0);
  const isFiltered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  function resetList() {
    setPage(1);
    setSelected(new Set());
  }
  function changeFilters(patch: Partial<typeof NO_FILTERS>) {
    setFilters((f) => ({ ...f, ...patch }));
    resetList();
  }
  function changeStage(next: StageFilter) {
    setStage(next);
    resetList();
  }

  /** Kayıtları sırayla işler; biri hata verse de kalanlar sürer. */
  async function run(rows: PanelCampaignRow[], job: (row: PanelCampaignRow) => Promise<void>) {
    setBusyIds(new Set(rows.map((r) => r.id)));
    const failed: string[] = [];
    for (const row of rows) {
      try {
        await job(row);
      } catch (err) {
        failed.push(rows.length > 1 ? `${row.headline}: ${messageOf(err)}` : messageOf(err));
      }
    }
    setBusyIds(new Set());
    setSelected(new Set());
    router.refresh();
    if (failed.length > 0) await alertDialog(failed.join("\n"));
    return failed.length === 0;
  }

  function openForm(next: CampaignDraft, error: string | null = null) {
    setFormError(error);
    setDraft(next);
  }

  function toDraft(row: PanelCampaignRow): CampaignDraft {
    return {
      id: row.id,
      tenantId: row.brand.id,
      headline: row.headline,
      detail: row.detail,
      status: row.status,
      type: row.type ?? "",
      startsOn: row.startsOn ?? "",
      endsOn: row.endsOn ?? "",
      assigneeId: row.assignee?.id ?? "",
    };
  }

  const patchStatus = (target: CampaignStage) => (row: PanelCampaignRow) =>
    send(`/api/panel/campaigns/${row.id}`, "PATCH", { status: statusForStage(target) });
  const deleteRow = (row: PanelCampaignRow) => send(`/api/panel/campaigns/${row.id}`, "DELETE");

  const actions: CampaignActions = {
    canEdit,
    busyIds,
    onEdit: (row) => openForm(toDraft(row)),
    onMove: (row, target) => {
      const issue = stageChangeIssue(row, target, today);
      // Tarihler izin vermiyorsa düzeltilebilmesi için form açılır.
      if (issue) openForm({ ...toDraft(row), status: statusForStage(target) }, issue);
      else void run([row], patchStatus(target));
    },
    onDuplicate: async (row) => {
      const copy = toDraft(row);
      // Ekipten ayrılmış sorumlu yeni kayda taşınmaz.
      const assigneeId = staff.some((s) => s.id === copy.assigneeId) ? copy.assigneeId : "";
      const ok = await run([row], () =>
        send("/api/panel/campaigns", "POST", { ...copy, assigneeId, status: "draft" }),
      );
      if (ok) changeStage("draft");
    },
    onRemove: async (row) => {
      if (await confirmDialog(`“${row.headline}” silinsin mi?`)) await run([row], deleteRow);
    },
  };

  async function movePicked(target: CampaignStage) {
    const blocked = picked.filter((r) => stageChangeIssue(r, target, today));
    const movable = picked.filter((r) => !blocked.includes(r));
    if (movable.length > 0) await run(movable, patchStatus(target));
    if (blocked.length > 0) {
      await alertDialog(
        `${blocked.length} kampanyanın durumu değişmedi\n\nTarihleri buna uymuyor: ${blocked
          .map((r) => r.headline)
          .join(", ")}`,
      );
    }
  }

  async function removePicked() {
    if (await confirmDialog(`${picked.length} kampanya silinsin mi?`)) await run(picked, deleteRow);
  }

  function openCreate() {
    openForm(
      blankDraft(
        filters.brandId === "all" ? "" : filters.brandId,
        stage === "active" || stage === "off" ? stage : "draft",
      ),
    );
  }

  async function saveDraft() {
    if (!draft) return;
    if (!draft.tenantId) return setFormError("Marka seçin");
    if (!draft.headline.trim()) return setFormError("Kampanya metni gerekli");
    if (draft.startsOn && draft.endsOn && draft.endsOn < draft.startsOn) {
      return setFormError("Bitiş tarihi başlangıçtan önce olamaz");
    }
    setSaving(true);
    setFormError(null);
    try {
      const { id, ...body } = draft;
      await send(id ? `/api/panel/campaigns/${id}` : "/api/panel/campaigns", id ? "PATCH" : "POST", body);
      setDraft(null);
      // Kaydedilen kampanya görünen sekmede kalsın.
      if (stage !== "all") {
        changeStage(
          campaignStage(
            { status: draft.status, startsOn: draft.startsOn || null, endsOn: draft.endsOn || null },
            today,
          ),
        );
      }
      router.refresh();
    } catch (err) {
      setFormError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  // Ekipten ayrılmış sorumlu, düzenlenen kayıtta seçili kalabilsin.
  const draftAssignee = campaigns.find((c) => c.id === draft?.id)?.assignee;
  const formStaff =
    draftAssignee && !staff.some((s) => s.id === draftAssignee.id) ? [...staff, draftAssignee] : staff;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Konum" className="mb-3 flex items-center gap-2 text-[13px]">
            <Link href="/brands" aria-label="Ana sayfa" className="text-panel-fg-secondary hover:text-panel-fg">
              <House className="size-4" aria-hidden />
            </Link>
            <span className="text-panel-fg-muted" aria-hidden>/</span>
            <span aria-current="page" className="font-medium text-panel-fg">Kampanyalar</span>
          </nav>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-panel-fg">Kampanyalar</h1>
          <p className="mt-1 text-sm text-panel-fg-secondary">
            Tüm marka kampanyalarını planlayın, takip edin ve yönetin.
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-11 items-center gap-2 rounded-panel-md bg-panel-accent px-5 text-sm font-semibold text-white transition hover:bg-[#c9141f]"
          >
            <Plus className="size-4" aria-hidden />
            Yeni Kampanya Ekle
          </button>
        ) : null}
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          icon={Megaphone}
          tone="bg-red-50 text-panel-accent"
          label="Aktif Kampanyalar"
          value={count(campaigns, "active")}
          note={
            startedCount > 0 ? (
              <span title="Son 7 günde başlayan" className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <span aria-hidden>↑ +{startedCount}</span>
                <span className="sr-only">Son 7 günde {startedCount} kampanya başladı</span>
              </span>
            ) : null
          }
        />
        <Stat
          icon={CalendarDays}
          tone="bg-amber-50 text-amber-700"
          label="Yakında Bitecek"
          value={endingCount}
          note={
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
              ≤ {ENDING_SOON_DAYS} gün
            </span>
          }
        />
        <Stat
          icon={FileText}
          tone="bg-violet-50 text-zinc-700"
          label="Taslak Kampanyalar"
          value={count(campaigns, "draft")}
        />
        <Stat
          icon={Archive}
          tone="bg-zinc-100 text-zinc-700"
          label="Geçmiş Kampanyalar"
          value={count(campaigns, "past")}
        />
      </dl>

      <div
        role="group"
        aria-label="Görünüm"
        className="inline-flex rounded-panel-md border border-panel-border bg-panel-surface p-1 shadow-panel"
      >
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => {
              setView(id);
              resetList();
            }}
            className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold transition ${
              view === id ? "bg-panel-accent text-white" : "text-panel-fg hover:bg-panel-surface-muted"
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5 lg:flex">
          <label className="relative col-span-2 lg:flex-[1.6]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-panel-fg-secondary" aria-hidden />
            <input
              type="search"
              value={filters.query}
              onChange={(e) => changeFilters({ query: e.target.value })}
              placeholder="Kampanya ara…"
              aria-label="Kampanya ara"
              className={`${control} pl-10 pr-3 placeholder:font-normal placeholder:text-panel-fg-secondary`}
            />
          </label>
          <div className="min-w-0 lg:flex-1">
            <FilterListbox
              variant="field"
              label="Marka"
              emptyLabel={null}
              value={filters.brandId}
              onChange={(brandId) => changeFilters({ brandId })}
              className={`${control} px-3.5`}
              options={[
                { value: "all", label: "Tüm Markalar" },
                ...brands.map((b) => ({
                  value: b.id,
                  label: b.name,
                  leading: <BrandLogo name={b.name} slug={b.slug} coverUrl={b.coverUrl} />,
                })),
              ]}
            />
          </div>
          {/* Kanban durumları zaten sütunlara ayırır. */}
          {view !== "kanban" ? (
            <div className="min-w-0 lg:flex-1">
              <FilterListbox
                variant="field"
                label="Durum"
                emptyLabel={null}
                value={stage}
                onChange={(v) => changeStage(v as StageFilter)}
                className={`${control} px-3.5`}
                options={[
                  { value: "all", label: "Tüm Durumlar" },
                  ...CAMPAIGN_STAGES.map((s) => ({ value: s, label: STAGE_LABEL[s] })),
                ]}
              />
            </div>
          ) : null}
          <div className="relative min-w-0 lg:flex-1">
            <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-panel-fg-secondary" aria-hidden />
            <FilterListbox
              variant="field"
              label="Tarih aralığı"
              emptyLabel="Tüm tarihler"
              placeholder="Tarih Aralığı"
              value={filters.range}
              onChange={(range) => {
                changeFilters({ range });
                if (range === "custom") setMoreOpen(true);
              }}
              className={`${control} pl-10 pr-3.5`}
              options={RANGES}
            />
          </div>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="campaign-more-filters"
            onClick={() => setMoreOpen((v) => !v)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-panel-md border border-panel-border bg-panel-surface px-4 text-[13px] font-semibold text-panel-fg shadow-panel transition hover:bg-panel-surface-muted"
          >
            <Filter className="size-4" aria-hidden />
            Filtrele{extraCount > 0 ? ` (${extraCount})` : ""}
          </button>
        </div>

        {moreOpen ? (
          <div
            id="campaign-more-filters"
            className="grid gap-2.5 rounded-panel-md border border-panel-border bg-panel-surface-muted p-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <FilterListbox
              variant="field"
              label="Kampanya türü"
              emptyLabel="Tüm türler"
              value={filters.type}
              onChange={(type) => changeFilters({ type })}
              className={`${control} px-3.5`}
              options={PANEL_CAMPAIGN_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
            />
            <FilterListbox
              variant="field"
              label="Sorumlu"
              emptyLabel="Tüm sorumlular"
              value={filters.assigneeId}
              onChange={(assigneeId) => changeFilters({ assigneeId })}
              className={`${control} px-3.5`}
              options={staff.map((s) => ({
                value: s.id,
                label: s.label,
                leading: <PersonAvatar id={s.id} name={s.label} avatarUrl={s.avatarUrl} />,
              }))}
            />
            {filters.range === "custom" ? (
              <>
                <DatePicker
                  value={filters.from}
                  onChange={(from) => changeFilters({ from })}
                  placeholder="Başlangıç"
                  aria-label="Aralık başlangıcı"
                  className={`${control} px-3.5`}
                />
                <DatePicker
                  value={filters.to}
                  onChange={(to) => changeFilters({ to })}
                  min={filters.from || undefined}
                  placeholder="Bitiş"
                  aria-label="Aralık bitişi"
                  className={`${control} px-3.5`}
                />
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {view !== "kanban" || isFiltered ? (
        <div className="flex flex-wrap items-center gap-2">
          {view !== "kanban"
            ? (["all", ...CAMPAIGN_STAGES] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={stage === s}
                  onClick={() => changeStage(s)}
                  className={`min-h-9 rounded-full border px-4 text-[13px] font-semibold tabular-nums transition ${
                    stage === s
                      ? "border-transparent bg-red-100 text-[#c9141f]"
                      : "border-panel-border bg-panel-surface text-panel-fg hover:bg-panel-surface-muted"
                  }`}
                >
                  {s === "all" ? `Tümü (${matching.length})` : `${STAGE_LABEL[s]} (${count(matching, s)})`}
                </button>
              ))
            : null}
          {isFiltered ? (
            <button
              type="button"
              onClick={() => changeFilters(NO_FILTERS)}
              className="min-h-9 px-2 text-[13px] font-medium text-panel-fg-secondary underline-offset-4 hover:text-panel-fg hover:underline"
            >
              Filtreleri temizle
            </button>
          ) : null}
        </div>
      ) : null}

      {view === "list" && picked.length > 0 ? (
        <div
          role="region"
          aria-label="Toplu işlemler"
          className="flex flex-wrap items-center gap-2 rounded-panel-md border border-panel-border-strong bg-panel-surface px-4 py-2.5 shadow-panel"
        >
          <p className="mr-auto text-[13px] font-semibold text-panel-fg" aria-live="polite">
            {picked.length} kampanya seçildi
          </p>
          <BulkButton disabled={busyIds.size > 0} onClick={() => void movePicked("active")}>Aktif yap</BulkButton>
          <BulkButton disabled={busyIds.size > 0} onClick={() => void movePicked("off")}>Pasife al</BulkButton>
          <BulkButton disabled={busyIds.size > 0} onClick={() => void movePicked("past")}>Arşivle</BulkButton>
          <BulkButton danger disabled={busyIds.size > 0} onClick={() => void removePicked()}>Sil</BulkButton>
        </div>
      ) : null}

      {view === "list" ? (
        <CampaignTable
          rows={visible}
          today={today}
          page={page}
          onPage={(p) => {
            setPage(p);
            setSelected(new Set());
          }}
          selected={selected}
          onSelect={(ids, on) =>
            setSelected((prev) => {
              const next = new Set(prev);
              for (const id of ids) {
                if (on) next.add(id);
                else next.delete(id);
              }
              return next;
            })
          }
          actions={actions}
          emptyText={isFiltered ? "Filtrelere uyan kampanya yok." : "Bu durumda kampanya yok."}
        />
      ) : view === "kanban" ? (
        <CampaignKanban rows={matching} today={today} actions={actions} />
      ) : (
        <CampaignCalendar rows={visible} today={today} actions={actions} />
      )}

      {draft ? (
        <CampaignForm
          draft={draft}
          onChange={setDraft}
          onSubmit={() => void saveDraft()}
          onClose={() => setDraft(null)}
          brands={brands}
          staff={formStaff}
          today={today}
          saving={saving}
          error={formError}
        />
      ) : null}
    </div>
  );
}

function Stat({
  icon: Icon,
  tone,
  label,
  value,
  note,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: number;
  note?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:gap-4">
      <span className={`hidden size-12 shrink-0 items-center justify-center rounded-panel-md sm:flex ${tone}`} aria-hidden>
        <Icon className="size-6" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] font-medium text-panel-fg-secondary">{label}</dt>
        <dd className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-3xl font-bold leading-none tabular-nums text-panel-fg">{value}</span>
          {note}
        </dd>
      </div>
    </div>
  );
}

function BulkButton({
  danger = false,
  disabled,
  onClick,
  children,
}: {
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-lg border border-panel-border px-3 text-[13px] font-medium transition disabled:opacity-50 ${
        danger ? "text-panel-critical hover:bg-panel-critical-bg" : "text-panel-fg hover:bg-panel-surface-muted"
      }`}
    >
      {children}
    </button>
  );
}
