"use client";

import DatePicker from "@/components/panel/ds/DatePicker";
import FilterListbox from "@/components/panel/ds/FilterListbox";
import { brandInitials, resolveBrandCover } from "@/lib/panel/brand-logos";

import { confirmDialog } from "@/components/panel/ds/confirm";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  defaultDropAnimationSideEffects,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Calendar,
  Clock,
  GripVertical,
  ClipboardPaste,
  FileText,
  ImagePlus,
  Link2,
  LayoutGrid,
  Paperclip,
  Rows3,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toolChip, toolField } from "@/components/panel/ds/buttons";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isCardOverdue, overdueDays } from "@/lib/panel/board";
import {
  BOARD_FILE_ACCEPT,
  BOARD_FILE_MAX_BYTES,
  BOARD_FILE_TYPES_LABEL,
  boardFileExt,
  formatFileSize,
  parseBoardAttachments,
  type BoardAttachment,
} from "@/lib/panel/board-files";
import { isCardDueToday, isReviewColumn } from "@/lib/panel/board-summary";
import {
  TeamPlatformIcon,
  avatarTone,
  getColumnStatusMeta,
} from "@/components/panel/TeamPlatformIcon";
import { RichText, URL_RE, shortUrl, stripFormatting } from "@/components/panel/RichText";
import FormatToolbar, { handleFormatKeyDown } from "@/components/panel/FormatToolbar";

type StaffUser = {
  id: string;
  name: string | null;
  email: string;
  role?: string;
  avatarUrl?: string | null;
};

type TeamRef = {
  id: string;
  name: string;
  slug: string;
  color: string;
  members?: Array<{ userId: string }>;
};

type TenantRef = {
  id: string;
  name: string;
  slug: string;
  coverUrl?: string | null;
};

type Activity = {
  id: string;
  type: string;
  message: string | null;
  createdAt: string;
  actor: StaffUser | null;
};

type Card = {
  id: string;
  columnId: string;
  title: string;
  description: string | null;
  position: number;
  priority: "low" | "normal" | "high" | "urgent";
  teamId: string | null;
  tenantId: string | null;
  dueAt: string | null;
  labels: string[];
  /** Referans görselleri; ilki kart kapağı. */
  images: string[];
  /** Dosya ekleri (PDF, Office…). */
  attachments: BoardAttachment[];
  sourceAlertId: string | null;
  assignees: StaffUser[];
  assignee: StaffUser | null;
  createdBy: StaffUser | null;
  team: TeamRef | null;
  tenant: TenantRef | null;
  sourceAlert: {
    id: string;
    type: string;
    severity: string;
    message: string | null;
  } | null;
  activities?: Activity[];
};

type Column = {
  id: string;
  name: string;
  position: number;
  color: string | null;
  cards: Card[];
};

type Board = {
  id: string;
  name: string;
  columns: Column[];
};

const PRIORITY_LABEL: Record<Card["priority"], string> = {
  low: "Düşük",
  normal: "Normal",
  high: "Yüksek",
  urgent: "Acil",
};

/** Filtre listesindeki öncelik noktası — kart rozetleriyle aynı tonlar. */
const PRIORITY_DOT: Record<Card["priority"], string> = {
  low: "bg-zinc-300",
  normal: "bg-amber-400",
  high: "bg-orange-500",
  urgent: "bg-rose-600",
};

const PRIORITY_STYLE: Record<Card["priority"], string> = {
  low: "bg-zinc-200 text-zinc-700",
  normal: "bg-amber-400 text-amber-950",
  high: "bg-orange-500 text-white",
  urgent: "bg-rose-600 text-white",
};

function displayName(u: StaffUser | null | undefined) {
  if (!u) return null;
  return u.name?.trim() || u.email;
}

function initials(u: StaffUser) {
  const n = displayName(u) || "?";
  return n.slice(0, 2).toUpperCase();
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

function findColumnId(board: Board, id: string): string | undefined {
  if (board.columns.some((c) => c.id === id)) return id;
  return board.columns.find((c) => c.cards.some((card) => card.id === id))?.id;
}

function normalizeCard(raw: Partial<Card> & { id: string }): Card {
  const assignees = Array.isArray(raw.assignees)
    ? raw.assignees
    : raw.assignee
      ? [raw.assignee]
      : [];
  return {
    id: raw.id,
    columnId: raw.columnId ?? "",
    title: raw.title ?? "",
    description: raw.description ?? null,
    position: raw.position ?? 0,
    priority: raw.priority ?? "normal",
    teamId: raw.teamId ?? null,
    tenantId: raw.tenantId ?? null,
    dueAt: raw.dueAt ?? null,
    labels: raw.labels ?? [],
    images: raw.images ?? [],
    attachments: parseBoardAttachments(raw.attachments),
    sourceAlertId: raw.sourceAlertId ?? null,
    assignees,
    assignee: assignees[0] ?? null,
    createdBy: raw.createdBy ?? null,
    team: raw.team ?? null,
    tenant: raw.tenant ?? null,
    sourceAlert: raw.sourceAlert ?? null,
    activities: raw.activities ?? [],
  };
}

type BoardFilters = {
  team: string; // "" = tümü
  tenant: string;
  assignee: string;
  priority: string;
  overdue: boolean;
  /** Son tarihi bugün olanlar (üst çubuk özeti). */
  today: boolean;
  /** Onay bekleyenler — İncelemede kolonu (üst çubuk özeti). */
  review: boolean;
  group: "status" | "team";
};

function parseFilters(sp: URLSearchParams): BoardFilters {
  const group = sp.get("group") === "team" ? "team" : "status";
  const priority = sp.get("priority") ?? "";
  const validPriority = ["low", "normal", "high", "urgent"].includes(priority)
    ? priority
    : "";
  return {
    team: sp.get("team") ?? "",
    tenant: sp.get("tenant") ?? "",
    assignee: sp.get("assignee") ?? "",
    priority: validPriority,
    overdue: sp.get("overdue") === "1",
    today: sp.get("today") === "1",
    review: sp.get("review") === "1",
    group,
  };
}

function cardMatchesFilters(
  card: Card,
  filters: BoardFilters,
  columnName: string,
): boolean {
  if (filters.team) {
    if (filters.team === "none") {
      if (card.teamId) return false;
    } else if (card.teamId !== filters.team) {
      return false;
    }
  }
  if (filters.tenant && card.tenantId !== filters.tenant) return false;
  if (filters.assignee) {
    if (!card.assignees.some((a) => a.id === filters.assignee)) return false;
  }
  if (filters.priority && card.priority !== filters.priority) return false;
  if (filters.overdue) {
    if (!isCardOverdue({ dueAt: card.dueAt, columnName })) return false;
  }
  if (filters.today && !isCardDueToday({ dueAt: card.dueAt, columnName })) return false;
  if (filters.review && !isReviewColumn(columnName)) return false;
  return true;
}

/** Ajans portalı durum tablosu — dnd-kit + zengin kart yüzü. */
export default function StatusBoard({
  initialBoard,
  staff,
  teams,
  tenants,
  canDeleteCards,
  canEdit,
}: {
  initialBoard: Board;
  staff: StaffUser[];
  teams: TeamRef[];
  tenants: TenantRef[];
  canDeleteCards: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(
    () => parseFilters(searchParams),
    [searchParams],
  );

  const setFilters = useCallback(
    (patch: Partial<BoardFilters>) => {
      const next = { ...filters, ...patch };
      const params = new URLSearchParams();
      if (next.team) params.set("team", next.team);
      if (next.tenant) params.set("tenant", next.tenant);
      if (next.assignee) params.set("assignee", next.assignee);
      if (next.priority) params.set("priority", next.priority);
      if (next.overdue) params.set("overdue", "1");
      if (next.today) params.set("today", "1");
      if (next.review) params.set("review", "1");
      if (next.group === "team") params.set("group", "team");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [filters, pathname, router],
  );

  const [titleQuery, setTitleQuery] = useState("");
  const normalizedQuery = useMemo(
    () => titleQuery.trim().toLocaleLowerCase("tr"),
    [titleQuery],
  );

  const [board, setBoard] = useState(initialBoard);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeColumnId, setActiveColumnId] = useState<string | null>(null);
  const [composerColumnId, setComposerColumnId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Card | null>(null);
  const [uploadingImages, setUploadingImages] = useState(0);
  // Yeni görevde seçilen görseller: kart oluşunca sırayla yüklenir.
  const [pendingImages, setPendingImages] = useState<Array<{ file: File; url: string }>>([]);
  const [uploadingFiles, setUploadingFiles] = useState(0);
  // Yeni görevde seçilen dosyalar: kart oluşunca sırayla yüklenir.
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Pencerenin açılıştaki hali; kaydedilmemiş değişikliği anlamak için.
  const editorBase = useRef("");
  // Metin seçerken fare dışarıda bırakılırsa pencere kapanmasın.
  const backdropPressed = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const [draftTitle, setDraftTitle] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftAssigneeIds, setDraftAssigneeIds] = useState<string[]>([]);
  const [draftTeamId, setDraftTeamId] = useState("");
  const [draftTenantId, setDraftTenantId] = useState("");
  const [draftPriority, setDraftPriority] =
    useState<Card["priority"]>("normal");
  const [draftDue, setDraftDue] = useState("");
  const [draftLabels, setDraftLabels] = useState("");

  const resetDraft = useCallback(() => {
    setPendingImages((prev) => {
      for (const p of prev) URL.revokeObjectURL(p.url);
      return [];
    });
    setPendingFiles([]);
    setDraftTitle("");
    setDraftDesc("");
    setDraftAssigneeIds([]);
    setDraftTeamId("");
    setDraftTenantId("");
    setDraftPriority("normal");
    setDraftDue("");
    setDraftLabels("");
  }, []);

  // Düzenleme penceresini kartla birlikte açar — taslak aynı render'da dolar
  // (açıklama ilk kareden okunur modda gelsin diye efekt değil).
  const openEditor = useCallback((card: Card) => {
    setDraftTitle(card.title);
    setDraftDesc(card.description ?? "");
    setDraftAssigneeIds(card.assignees.map((a) => a.id));
    setDraftTeamId(card.teamId ?? "");
    setDraftTenantId(card.tenantId ?? "");
    setDraftPriority(card.priority);
    setDraftDue(card.dueAt ? card.dueAt.slice(0, 10) : "");
    setDraftLabels((card.labels ?? []).join(", "));
    editorBase.current = editorSnapshot({
      title: card.title,
      description: card.description ?? "",
      assigneeIds: card.assignees.map((a) => a.id),
      teamId: card.teamId ?? "",
      tenantId: card.tenantId ?? "",
      priority: card.priority,
      due: card.dueAt ? card.dueAt.slice(0, 10) : "",
      labels: (card.labels ?? []).join(", "),
    });
    setEditing(card);
  }, []);

  // Yeni görev: düzenleme penceresiyle aynı büyük pencere, boş taslakla.
  const creating = composerColumnId !== null && editing === null;
  const dialogOpen = editing !== null || creating;

  const openComposer = useCallback(
    (columnId: string) => {
      resetDraft();
      editorBase.current = editorSnapshot({
        title: "",
        description: "",
        assigneeIds: [],
        teamId: "",
        tenantId: "",
        priority: "normal",
        due: "",
        labels: "",
      });
      setError(null);
      setComposerColumnId(columnId);
    },
    [resetDraft],
  );

  // Kaydedilmemiş değişiklik varsa kapatmadan önce sorar.
  const closeEditor = useCallback(async () => {
    const current = editorSnapshot({
      title: draftTitle,
      description: draftDesc,
      assigneeIds: draftAssigneeIds,
      teamId: draftTeamId,
      tenantId: draftTenantId,
      priority: draftPriority,
      due: draftDue,
      labels: draftLabels,
    });
    if (current !== editorBase.current && !await confirmDialog("Kaydedilmemiş değişiklikler silinsin mi?")) {
      return;
    }
    setEditing(null);
    setComposerColumnId(null);
    setPendingImages((prev) => {
      for (const p of prev) URL.revokeObjectURL(p.url);
      return [];
    });
  }, [
    draftTitle,
    draftDesc,
    draftAssigneeIds,
    draftTeamId,
    draftTenantId,
    draftPriority,
    draftDue,
    draftLabels,
  ]);

  // WhatsApp "Görevi aç" bağlantısı: /board?card=<id> → kart açılır, parametre temizlenir.
  const deepLinkCardId = searchParams.get("card");
  const deepLinkHandled = useRef(false);
  useEffect(() => {
    if (!deepLinkCardId || deepLinkHandled.current) return;
    deepLinkHandled.current = true;
    const card = board.columns.flatMap((c) => c.cards).find((c) => c.id === deepLinkCardId);
    // URL'den gelen dış tetik; açılış bir sonraki karede (efekt içinde setState yok).
    // Temizlenmez: router.replace efekti yeniden çalıştırınca açılış iptal olmasın.
    if (card) window.setTimeout(() => openEditor(card), 0);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("card");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [deepLinkCardId, board.columns, openEditor, pathname, router, searchParams]);

  // Esc: odak pencere dışına düşse de (ör. arka plana tıklayınca) çalışsın.
  useEffect(() => {
    if (!dialogOpen) return;
    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape") closeEditor();
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [dialogOpen, closeEditor]);

  // Pencere açılınca odak panodaki karttan pencereye geçer (kart vurgulu
  // kalmasın), arka plan kaydırılamaz; kapanınca eski hâline döner.
  useEffect(() => {
    if (!dialogOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const t = window.setTimeout(() => {
      dialogRef.current?.focus({ preventScroll: true });
      dialogRef.current?.scrollTo?.({ top: 0 });
    }, 0);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
    };
  }, [dialogOpen]);

  const columnIds = useMemo(
    () => board.columns.map((c) => c.id),
    [board.columns],
  );

  // Görsel yükleme `editing`i değiştirmez (taslak sıfırlanmasın); güncel liste board’dan.
  const editingImages = editing
    ? (board.columns
        .flatMap((c) => c.cards)
        .find((c) => c.id === editing.id)?.images ?? editing.images)
    : [];
  const editingFiles = editing
    ? (board.columns
        .flatMap((c) => c.cards)
        .find((c) => c.id === editing.id)?.attachments ?? editing.attachments)
    : [];

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: reducedMotion
        ? { distance: 2 }
        : { distance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const dropAnimation: DropAnimation | null = reducedMotion
    ? null
    : {
        sideEffects: defaultDropAnimationSideEffects({
          styles: { active: { opacity: "0.5" } },
        }),
      };

  async function refreshBoard() {
    const fresh = await fetch("/api/panel/board");
    if (!fresh.ok) return;
    const data = (await fresh.json()) as { board: Board };
    setBoard({
      ...data.board,
      columns: data.board.columns.map((col) => ({
        ...col,
        cards: col.cards.map((c) => normalizeCard(c)),
      })),
    });
  }

  async function persistCardMove(
    cardId: string,
    columnId: string,
    position: number,
  ) {
    setError(null);
    const res = await fetch(`/api/panel/board/cards/${cardId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ columnId, position }),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(j?.error || "Taşıma başarısız");
      await refreshBoard();
    }
  }

  async function persistColumnOrder(order: string[]) {
    setError(null);
    const res = await fetch("/api/panel/board", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ columnOrder: order }),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(j?.error || "Kolon sırası kaydedilemedi");
      await refreshBoard();
    }
  }

  function onDragStart(event: DragStartEvent) {
    const id = String(event.active.id);
    const col = board.columns.find((c) => c.id === id);
    if (col) {
      setActiveColumnId(id);
      setActiveCard(null);
      return;
    }
    for (const c of board.columns) {
      const card = c.cards.find((x) => x.id === id);
      if (card) {
        setActiveCard(card);
        setActiveColumnId(null);
        return;
      }
    }
  }

  function onDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    if (board.columns.some((c) => c.id === activeId)) return;

    const fromColId = findColumnId(board, activeId);
    const toColId = findColumnId(board, overId);
    if (!fromColId || !toColId || fromColId === toColId) return;

    setBoard((prev) => {
      const next = prev.columns.map((col) => ({
        ...col,
        cards: [...col.cards],
      }));
      const fromCol = next.find((c) => c.id === fromColId);
      const toCol = next.find((c) => c.id === toColId);
      if (!fromCol || !toCol) return prev;

      const fromIndex = fromCol.cards.findIndex((c) => c.id === activeId);
      if (fromIndex < 0) return prev;
      const [moved] = fromCol.cards.splice(fromIndex, 1);

      const overIsColumn = toCol.id === overId;
      let toIndex = overIsColumn
        ? toCol.cards.length
        : toCol.cards.findIndex((c) => c.id === overId);
      if (toIndex < 0) toIndex = toCol.cards.length;

      toCol.cards.splice(toIndex, 0, { ...moved, columnId: toColId });
      for (const col of next) {
        col.cards = col.cards.map((c, i) => ({ ...c, position: i }));
      }
      return { ...prev, columns: next };
    });
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveCard(null);
    setActiveColumnId(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    // Kolon sıralama
    if (board.columns.some((c) => c.id === activeId)) {
      if (activeId === overId) return;
      const oldIndex = board.columns.findIndex((c) => c.id === activeId);
      const newIndex = board.columns.findIndex((c) => c.id === overId);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
      const nextCols = arrayMove(board.columns, oldIndex, newIndex).map(
        (c, i) => ({ ...c, position: i }),
      );
      setBoard((prev) => ({ ...prev, columns: nextCols }));
      startTransition(() => {
        void persistColumnOrder(nextCols.map((c) => c.id));
      });
      return;
    }

    // Kart — board state onDragOver ile güncel; son pozisyonu bul ve kaydet
    setBoard((prev) => {
      const colId = findColumnId(prev, activeId);
      if (!colId) return prev;

      // Aynı kolon içinde sıralama (onDragOver dokunmadıysa)
      const fromBefore = findColumnId(board, activeId);
      const overCol = findColumnId(prev, overId);
      if (fromBefore && overCol && fromBefore === overCol) {
        const col = prev.columns.find((c) => c.id === fromBefore);
        if (!col) return prev;
        const oldIndex = col.cards.findIndex((c) => c.id === activeId);
        const newIndex =
          overId === fromBefore
            ? col.cards.length - 1
            : col.cards.findIndex((c) => c.id === overId);
        if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) {
          const position = col.cards.findIndex((c) => c.id === activeId);
          if (position >= 0) {
            startTransition(() => {
              void persistCardMove(activeId, fromBefore, position);
            });
          }
          return prev;
        }
        const next = prev.columns.map((c) =>
          c.id !== fromBefore
            ? c
            : {
                ...c,
                cards: arrayMove(c.cards, oldIndex, newIndex).map((card, i) => ({
                  ...card,
                  position: i,
                })),
              },
        );
        const position = next
          .find((c) => c.id === fromBefore)!
          .cards.findIndex((c) => c.id === activeId);
        startTransition(() => {
          void persistCardMove(activeId, fromBefore, position);
        });
        return { ...prev, columns: next };
      }

      // Çapraz kolon — onDragOver zaten taşıdı
      const position = prev.columns
        .find((c) => c.id === colId)!
        .cards.findIndex((c) => c.id === activeId);
      if (position >= 0) {
        startTransition(() => {
          void persistCardMove(activeId, colId, position);
        });
      }
      return prev;
    });
  }

  async function createCard(columnId: string) {
    const title = draftTitle.trim();
    if (!title) return;
    setError(null);
    const labels = draftLabels
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean);
    const res = await fetch("/api/panel/board/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        columnId,
        title,
        description: draftDesc.trim() || null,
        assigneeIds: draftAssigneeIds,
        teamId: draftTeamId || null,
        tenantId: draftTenantId || null,
        priority: draftPriority,
        dueAt: draftDue || null,
        labels,
      }),
    });
    const j = (await res.json().catch(() => null)) as
      | { card?: Card; error?: string }
      | null;
    if (!res.ok || !j?.card) {
      setError(j?.error || "Kart oluşturulamadı");
      return;
    }
    const card = normalizeCard(j.card);
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((col) =>
        col.id === columnId
          ? { ...col, cards: [...col.cards, card] }
          : col,
      ),
    }));
    const files = pendingImages.map((p) => p.file);
    const docs = pendingFiles;
    resetDraft();
    setComposerColumnId(null);
    // Kart panoda görünür; görseller ve dosyalar arkada yüklenip kartı günceller.
    // Sırayla: ikisi de aynı kartı güncellediği için yanıtlar birbirini ezmesin.
    if (files.length > 0 || docs.length > 0) {
      void (async () => {
        await uploadCardImages(card.id, files);
        await uploadCardFiles(card.id, docs);
      })();
    }
  }

  async function saveEdit() {
    if (!editing) return;
    setError(null);
    const labels = draftLabels
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean);
    const res = await fetch(`/api/panel/board/cards/${editing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: draftTitle.trim(),
        description: draftDesc.trim() || null,
        assigneeIds: draftAssigneeIds,
        teamId: draftTeamId || null,
        tenantId: draftTenantId || null,
        priority: draftPriority,
        dueAt: draftDue || null,
        labels,
      }),
    });
    const j = (await res.json().catch(() => null)) as
      | { card?: Card; error?: string }
      | null;
    if (!res.ok || !j?.card) {
      setError(j?.error || "Güncelleme başarısız");
      return;
    }
    const card = normalizeCard(j.card);
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((col) => ({
        ...col,
        cards: col.cards.map((c) => (c.id === card.id ? card : c)),
      })),
    }));
    setEditing(null);
    resetDraft();
  }

  async function deleteCard(cardId: string) {
    if (!await confirmDialog("Bu görev silinsin mi?")) return;
    setError(null);
    const res = await fetch(`/api/panel/board/cards/${cardId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(j?.error || "Silinemedi");
      return;
    }
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((col) => ({
        ...col,
        cards: col.cards.filter((c) => c.id !== cardId),
      })),
    }));
    setEditing(null);
  }

  function replaceCard(card: Card) {
    setBoard((prev) => ({
      ...prev,
      columns: prev.columns.map((col) => ({
        ...col,
        cards: col.cards.map((c) => (c.id === card.id ? card : c)),
      })),
    }));
  }

  async function uploadCardImages(cardId: string, files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setError(null);
    for (const file of images) {
      setUploadingImages((n) => n + 1);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`/api/panel/board/cards/${cardId}/images`, {
          method: "POST",
          body: form,
        });
        const j = (await res.json().catch(() => null)) as {
          card?: Card;
          error?: string;
        } | null;
        if (!res.ok || !j?.card) {
          setError(j?.error || "Görsel yüklenemedi");
          return;
        }
        replaceCard(normalizeCard(j.card));
      } finally {
        setUploadingImages((n) => n - 1);
      }
    }
  }

  async function removeCardImage(cardId: string, url: string) {
    if (!await confirmDialog("Bu görsel kaldırılsın mı?")) return;
    setError(null);
    const res = await fetch(
      `/api/panel/board/cards/${cardId}/images?url=${encodeURIComponent(url)}`,
      { method: "DELETE" },
    );
    const j = (await res.json().catch(() => null)) as {
      card?: Card;
      error?: string;
    } | null;
    if (!res.ok || !j?.card) {
      setError(j?.error || "Görsel kaldırılamadı");
      return;
    }
    replaceCard(normalizeCard(j.card));
  }

  /** Görsel olmayan, izinli türde ve boyutta dosyalar; uygunsuz olan için hata gösterir. */
  function acceptableFiles(files: File[]): File[] {
    const docs = files.filter((f) => !f.type.startsWith("image/"));
    const ok: File[] = [];
    for (const f of docs) {
      if (!boardFileExt(f.name)) {
        setError(`“${f.name}” eklenemedi: ${BOARD_FILE_TYPES_LABEL} yükleyin.`);
      } else if (f.size > BOARD_FILE_MAX_BYTES) {
        setError(
          `“${f.name}” eklenemedi: dosya en fazla ${BOARD_FILE_MAX_BYTES / (1024 * 1024)} MB olabilir.`,
        );
      } else {
        ok.push(f);
      }
    }
    return ok;
  }

  async function uploadCardFiles(cardId: string, files: File[]) {
    if (files.length === 0) return;
    for (const file of files) {
      setUploadingFiles((n) => n + 1);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`/api/panel/board/cards/${cardId}/files`, {
          method: "POST",
          body: form,
        });
        const j = (await res.json().catch(() => null)) as {
          card?: Card;
          error?: string;
        } | null;
        if (!res.ok || !j?.card) {
          setError(j?.error || `“${file.name}” yüklenemedi`);
          return;
        }
        replaceCard(normalizeCard(j.card));
      } catch {
        setError(`“${file.name}” yüklenemedi — bağlantıyı kontrol edin.`);
        return;
      } finally {
        setUploadingFiles((n) => n - 1);
      }
    }
  }

  async function removeCardFile(cardId: string, file: BoardAttachment) {
    if (!await confirmDialog(`“${file.name}” kaldırılsın mı?`)) return;
    setError(null);
    const res = await fetch(
      `/api/panel/board/cards/${cardId}/files?url=${encodeURIComponent(file.url)}`,
      { method: "DELETE" },
    );
    const j = (await res.json().catch(() => null)) as {
      card?: Card;
      error?: string;
    } | null;
    if (!res.ok || !j?.card) {
      setError(j?.error || "Dosya kaldırılamadı");
      return;
    }
    replaceCard(normalizeCard(j.card));
  }

  /**
   * Pencereye bırakılan / seçilen her şey: görseller referans görseli,
   * diğerleri dosya eki olur. Yeni görevde bekletilir, mevcut kartta hemen yüklenir.
   */
  function addDialogFiles(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    addDialogImages(files);
    const docs = acceptableFiles(files);
    if (docs.length === 0) return;
    if (editing) void uploadCardFiles(editing.id, docs);
    else setPendingFiles((prev) => [...prev, ...docs]);
  }

  /**
   * Takım seçilince o takımın üyeleri atanır; önceki takımın otomatik
   * eklenen üyeleri çıkarılır. Elle eklenen diğer kişiler korunur.
   */
  function selectTeam(teamId: string) {
    const members = (id: string) =>
      new Set(teams.find((t) => t.id === id)?.members?.map((m) => m.userId) ?? []);
    const prevMembers = members(draftTeamId);
    const nextMembers = [...members(teamId)].filter((id) => staff.some((u) => u.id === id));
    setDraftTeamId(teamId);
    setDraftAssigneeIds((prev) => [
      ...new Set([...prev.filter((id) => !prevMembers.has(id)), ...nextMembers]),
    ]);
  }

  function addPendingImages(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setPendingImages((prev) => [
      ...prev,
      ...images.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
  }

  /** Pencereye gelen görseller: yeni görevde bekletilir, mevcut kartta hemen yüklenir. */
  function addDialogImages(files: File[]) {
    if (editing) void uploadCardImages(editing.id, files);
    else addPendingImages(files);
  }

  function removePendingImage(url: string) {
    URL.revokeObjectURL(url);
    setPendingImages((prev) => prev.filter((p) => p.url !== url));
  }

  function toggleAssignee(userId: string) {
    setDraftAssigneeIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  }

  const columnNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of board.columns) m.set(c.id, c.name);
    return m;
  }, [board.columns]);

  const filteredColumns = useMemo(() => {
    return board.columns.map((col) => ({
      ...col,
      cards: col.cards.filter(
        (card) =>
          cardMatchesFilters(card, filters, col.name) &&
          (!normalizedQuery ||
            card.title.toLocaleLowerCase("tr").includes(normalizedQuery)),
      ),
    }));
  }, [board.columns, filters, normalizedQuery]);

  const filteredCount = useMemo(
    () => filteredColumns.reduce((n, c) => n + c.cards.length, 0),
    [filteredColumns],
  );

  const teamStrips = useMemo(() => {
    if (filters.group !== "team") return null;
    const strips: Array<{
      key: string;
      title: string;
      color: string;
      columns: Column[];
    }> = teams.map((t) => ({
      key: t.id,
      title: t.name,
      color: t.color,
      columns: filteredColumns.map((col) => ({
        ...col,
        cards: col.cards.filter((c) => c.teamId === t.id),
      })),
    }));
    const unassigned = filteredColumns.map((col) => ({
      ...col,
      cards: col.cards.filter((c) => !c.teamId),
    }));
    if (unassigned.some((c) => c.cards.length > 0)) {
      strips.push({
        key: "none",
        title: "Takımsız",
        color: "#a8a29e",
        columns: unassigned,
      });
    }
    return strips.filter((s) => s.columns.some((c) => c.cards.length > 0));
  }, [filteredColumns, filters.group, teams]);

  const displayColumns = filteredColumns;

  const hasActiveFilters =
    Boolean(filters.team) ||
    Boolean(filters.tenant) ||
    Boolean(filters.assignee) ||
    Boolean(filters.priority) ||
    filters.overdue ||
    filters.today ||
    filters.review ||
    Boolean(normalizedQuery);

  return (
    // Arka plandaki logonun (BoardBackdrop) üstünde kalsın. Boş alanlar tıklamayı
    // geçirir ki logo basılı tutulup taşınabilsin; içerik kutuları tıklanır kalır.
    <div className="pointer-events-none relative z-10 space-y-4 [&>*]:pointer-events-auto">
      {/* Filtre barı */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilters({ team: "" })}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              !filters.team
                ? "border-[#e91825] bg-[#e91825] text-white shadow-sm"
                : "border-zinc-300 bg-white text-zinc-600 hover:border-zinc-400"
            }`}
          >
            Tümü
          </button>
          {teams.map((t) => {
            const on = filters.team === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilters({ team: on ? "" : t.id })}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${
                  on
                    ? "border-transparent text-white shadow-sm"
                    : "bg-white text-zinc-800 hover:bg-zinc-50"
                }`}
                style={
                  on
                    ? { backgroundColor: t.color, borderColor: t.color }
                    : { borderColor: t.color, color: t.color }
                }
              >
                <TeamPlatformIcon
                  name={t.name}
                  slug={t.slug}
                  className={`size-3.5 ${on ? "brightness-0 invert" : ""}`}
                />
                {t.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
          <label className="relative flex h-8 w-full items-center sm:w-56">
            <Search
              className="pointer-events-none absolute left-2.5 size-3.5 text-zinc-400"
              aria-hidden
            />
            <input
              type="search"
              value={titleQuery}
              onChange={(e) => setTitleQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setTitleQuery("");
              }}
              placeholder="Görev başlığında ara"
              aria-label="Görev başlığında ara"
              className={`${toolField} pl-8 pr-7 [&::-webkit-search-cancel-button]:hidden`}
            />
            {titleQuery ? (
              <button
                type="button"
                onClick={() => setTitleQuery("")}
                aria-label="Aramayı temizle"
                className="absolute right-1.5 rounded p-0.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </label>
          <FilterListbox
            label="Marka"
            value={filters.tenant}
            onChange={(v) => setFilters({ tenant: v })}
            options={tenants.map((t) => ({
              value: t.id,
              label: t.name,
              leading: <BrandLogo tenant={t} />,
            }))}
          />
          <FilterListbox
            label="Atanan"
            value={filters.assignee}
            onChange={(v) => setFilters({ assignee: v })}
            options={staff.map((u) => ({
              value: u.id,
              label: displayName(u) ?? u.email,
              leading: <StaffAvatar user={u} className="size-6 text-[9px]" />,
            }))}
          />
          <FilterListbox
            label="Öncelik"
            value={filters.priority}
            onChange={(v) => setFilters({ priority: v })}
            options={(Object.keys(PRIORITY_LABEL) as Card["priority"][]).map((p) => ({
              value: p,
              label: PRIORITY_LABEL[p],
              leading: (
                <span className="flex size-6 shrink-0 items-center justify-center" aria-hidden>
                  <span className={`size-2.5 rounded-full ${PRIORITY_DOT[p]}`} />
                </span>
              ),
            }))}
          />
          <button
            type="button"
            aria-pressed={filters.overdue}
            onClick={() => setFilters({ overdue: !filters.overdue })}
            className={toolChip(filters.overdue, "rose")}
          >
            <Clock className="size-3.5" aria-hidden />
            Gecikenler
          </button>
          <button
            type="button"
            aria-pressed={filters.today}
            onClick={() => setFilters({ today: !filters.today })}
            className={toolChip(filters.today, "amber")}
          >
            Bugün teslim
          </button>
          <button
            type="button"
            aria-pressed={filters.review}
            onClick={() => setFilters({ review: !filters.review })}
            className={toolChip(filters.review, "sky")}
          >
            Onay bekleyen
          </button>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setTitleQuery("");
                setFilters({
                  team: "",
                  tenant: "",
                  assignee: "",
                  priority: "",
                  overdue: false,
                  today: false,
                  review: false,
                });
              }}
              className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
            >
              <X className="size-3.5" aria-hidden />
              Temizle
            </button>
          ) : null}

          <div className="ml-auto flex items-center gap-3">
            <span className="text-xs tabular-nums text-zinc-500">
              {pending ? "Kaydediliyor… · " : ""}
              {filteredCount} kart
            </span>
            <div
              className="flex h-8 items-center gap-0.5 rounded-full bg-zinc-100 p-0.5"
              role="group"
              aria-label="Görünüm"
            >
              {(
                [
                  { key: "status", label: "Durum", Icon: LayoutGrid, title: "Durum kolonları" },
                  { key: "team", label: "Takım", Icon: Rows3, title: "Takıma göre grupla" },
                ] as const
              ).map(({ key, label, Icon, title }) => {
                const on = filters.group === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFilters({ group: key })}
                    title={title}
                    className={`inline-flex h-full items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
                      on
                        ? "bg-white text-zinc-900 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    <Icon className="size-3.5" aria-hidden />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      {filters.group === "team" ? (
        <div className="space-y-6">
          {canEdit ? (
            <p className="text-xs text-zinc-500">
              Takım görünümü — sürükle-bırak için “Durum” moduna geçin.
            </p>
          ) : null}
          {(teamStrips?.length ?? 0) === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-8 text-center text-sm text-zinc-500">
              Bu filtrelerle kart yok.
            </p>
          ) : (
            teamStrips!.map((strip) => (
              <section key={strip.key} className="space-y-2">
                <header className="flex items-center gap-2">
                  <span
                    className="flex size-7 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: strip.color }}
                  >
                    <TeamPlatformIcon
                      name={strip.title}
                      className="size-3.5 brightness-0 invert"
                    />
                  </span>
                  <h3 className="text-sm font-semibold text-zinc-800">
                    {strip.title}
                  </h3>
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {strip.columns.reduce((n, c) => n + c.cards.length, 0)}
                  </span>
                </header>
                <div className="-mx-1 flex gap-3 overflow-x-auto pb-2">
                  {strip.columns.map((col) => (
                    <div
                      key={`${strip.key}-${col.id}`}
                      className="flex min-w-[12rem] flex-1 basis-0 flex-col rounded-xl border border-zinc-200 bg-white"
                      style={{ boxShadow: `inset 0 3px 0 ${strip.color}` }}
                    >
                      <div className="flex items-center gap-2 px-3 py-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: col.color || "#a1a1aa",
                          }}
                        />
                        <span className="text-xs font-semibold text-zinc-700">
                          {col.name}
                        </span>
                        <span className="ml-auto text-[10px] text-zinc-400">
                          {col.cards.length}
                        </span>
                      </div>
                      <ul className="flex min-h-[48px] flex-col gap-2 px-2 pb-2">
                        {col.cards.map((card) => (
                          <li key={card.id}>
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => openEditor(card)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  openEditor(card);
                                }
                              }}
                              className="w-full cursor-pointer text-left"
                            >
                              <CardFace
                                card={card}
                                columnName={col.name}
                                onDelete={
                                  canDeleteCards
                                    ? () => void deleteCard(card.id)
                                    : undefined
                                }
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      ) : (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={columnIds}
          strategy={horizontalListSortingStrategy}
        >
          <div className="pointer-events-none -mx-1 flex gap-3 overflow-x-auto pb-4 pt-1 [&>*]:pointer-events-auto">
            {displayColumns.map((col) => (
              <BoardColumn
                key={col.id}
                column={col}
                canEdit={canEdit}
                reducedMotion={reducedMotion}
                onOpenComposer={() => openComposer(col.id)}
                onEditCard={openEditor}
                onDeleteCard={
                  canDeleteCards ? (id) => void deleteCard(id) : undefined
                }
              />
            ))}
          </div>
        </SortableContext>

        <DragOverlay dropAnimation={dropAnimation}>
          {activeCard ? (
            <div
              className={
                reducedMotion
                  ? "w-72 opacity-95 shadow-lg"
                  : "w-72 origin-center rotate-1 scale-[1.02] opacity-95 shadow-xl"
              }
            >
              <CardFace
                card={activeCard}
                columnName={columnNameById.get(activeCard.columnId)}
                dragging
              />
            </div>
          ) : activeColumnId ? (
            <div className="w-72 rounded-xl border border-zinc-300 bg-white px-3 py-3 text-sm font-semibold shadow-lg">
              {board.columns.find((c) => c.id === activeColumnId)?.name}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      )}

      {/* .panel-root'a taşınır: tahta z-10 katmanında; içeride kalsa üst panelin (z-30) altında kalırdı. */}
      {dialogOpen
        ? createPortal(
            <div
              className="fixed inset-0 m-0 z-50 flex items-center justify-center bg-black/40 p-4"
              role="presentation"
              onMouseDown={(e) => {
                backdropPressed.current = e.target === e.currentTarget;
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget && backdropPressed.current) closeEditor();
              }}
            >
              <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal
                aria-labelledby="card-edit-title"
                onPaste={(e) => {
                  // Açıklama alanı görseli kendisi yakalar (defaultPrevented);
                  // metin alanlarına metin yapıştırma normal kalır.
                  if (e.defaultPrevented || !canEdit) return;
                  const target = e.target as HTMLElement;
                  const inText = target.closest("input, textarea, [contenteditable=true]");
                  if (inText && e.clipboardData.getData("text/plain").trim()) return;
                  const files = Array.from(e.clipboardData.files).filter((f) =>
                    f.type.startsWith("image/"),
                  );
                  if (files.length === 0) return;
                  e.preventDefault();
                  addDialogImages(files);
                }}
                className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-zinc-900 shadow-2xl outline-none lg:max-w-5xl"
              >
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 px-5 py-3">
                  <h3 id="card-edit-title" className="text-sm font-semibold text-zinc-500">
                    {creating
                      ? `Yeni görev · ${board.columns.find((c) => c.id === composerColumnId)?.name ?? ""}`
                      : canEdit
                        ? "Görevi düzenle"
                        : "Görev"}
                  </h3>
                  <button
                    type="button"
                    onClick={closeEditor}
                    aria-label="Kapat"
                    className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>

                {/* Kaydırma ayrı kutuda: fieldset kendisi kaydırıcı olursa içerik alt düğmelerin üstüne taşıyor. */}
                <div className="min-h-0 flex-1 overflow-y-auto lg:flex lg:overflow-hidden">
                <fieldset
                  disabled={!canEdit}
                  className="grid w-full min-w-0 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_19rem] lg:grid-rows-[minmax(0,1fr)]"
                >
                  {/* içerik */}
                  <div className="min-w-0 space-y-4 px-5 py-4 lg:overflow-y-auto">
                    <input
                      autoFocus={creating}
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      placeholder="Görev başlığı"
                      aria-label="Görev başlığı"
                      className="-mx-2 w-[calc(100%+1rem)] rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-semibold text-zinc-900 outline-none hover:border-zinc-200 focus:border-[#e91825]"
                    />
                    <DescriptionField
                      key={editing?.id ?? `new-${composerColumnId}`}
                      value={draftDesc}
                      readOnly={!canEdit}
                      onChange={setDraftDesc}
                      onPasteImages={addDialogImages}
                    />
                    {editing ? (
                      <CardImagesField
                        images={editingImages}
                        uploading={uploadingImages > 0}
                        readOnly={!canEdit}
                        onAdd={addDialogFiles}
                        onRemove={(url) => void removeCardImage(editing.id, url)}
                      />
                    ) : (
                      <CardImagesField
                        images={pendingImages.map((p) => p.url)}
                        uploading={false}
                        readOnly={!canEdit}
                        onAdd={addDialogFiles}
                        onRemove={removePendingImage}
                      />
                    )}
                    {editing ? (
                      <CardFilesField
                        files={editingFiles}
                        uploading={uploadingFiles > 0}
                        readOnly={!canEdit}
                        onAdd={addDialogFiles}
                        onRemove={(i) => {
                          const f = editingFiles[i];
                          if (f) void removeCardFile(editing.id, f);
                        }}
                      />
                    ) : (
                      <CardFilesField
                        files={pendingFiles.map((f) => ({ name: f.name, size: f.size }))}
                        uploading={false}
                        readOnly={!canEdit}
                        onAdd={addDialogFiles}
                        onRemove={(i) =>
                          setPendingFiles((prev) => prev.filter((_, j) => j !== i))
                        }
                      />
                    )}
                    {editing && (editing.activities?.length ?? 0) > 0 ? (
                      <div>
                        <p className={modalLabel}>Aktivite</p>
                        <ul className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-zinc-100 bg-zinc-50 p-3 text-xs text-zinc-600">
                          {editing.activities!.map((a) => (
                            <li key={a.id} className="leading-snug">
                              <span className="font-medium text-zinc-800">
                                {displayName(a.actor) || "Sistem"}
                              </span>
                              {" · "}
                              {a.message || a.type}
                              <span className="text-zinc-400">
                                {" "}
                                ·{" "}
                                {new Date(a.createdAt).toLocaleString("tr-TR", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>

                  {/* ayrıntılar */}
                  <div className="grid content-start gap-3 border-t border-zinc-100 bg-zinc-50/70 px-5 py-4 sm:grid-cols-2 lg:grid-cols-1 lg:overflow-y-auto lg:border-l lg:border-t-0">
                    <label className={modalLabel}>
                      Takım
                      <FilterListbox
                        variant="field"
                        label="Takım"
                        emptyLabel="Takım yok"
                        value={draftTeamId}
                        onChange={selectTeam}
                        className={modalField}
                        options={teams.map((t) => ({
                          value: t.id,
                          label: t.name,
                          leading: (
                            <span className="flex size-6 shrink-0 items-center justify-center" aria-hidden>
                              <TeamPlatformIcon name={t.name} slug={t.slug} className="size-4" />
                            </span>
                          ),
                        }))}
                      />
                    </label>
                    <label className={modalLabel}>
                      Marka
                      <FilterListbox
                        variant="field"
                        label="Marka"
                        emptyLabel="Marka yok"
                        value={draftTenantId}
                        onChange={setDraftTenantId}
                        className={modalField}
                        options={tenants.map((t) => ({
                          value: t.id,
                          label: t.name,
                          leading: <BrandLogo tenant={t} />,
                        }))}
                      />
                    </label>
                    <label className={modalLabel}>
                      Öncelik
                      <FilterListbox
                        variant="field"
                        label="Öncelik"
                        emptyLabel={null}
                        value={draftPriority}
                        onChange={(v) => setDraftPriority(v as Card["priority"])}
                        className={modalField}
                        options={(Object.keys(PRIORITY_LABEL) as Card["priority"][]).map((p) => ({
                          value: p,
                          label: PRIORITY_LABEL[p],
                          leading: (
                            <span className="flex size-6 shrink-0 items-center justify-center" aria-hidden>
                              <span className={`size-2.5 rounded-full ${PRIORITY_DOT[p]}`} />
                            </span>
                          ),
                        }))}
                      />
                    </label>
                    <label className={modalLabel}>
                      Son tarih
                      <DatePicker
                        value={draftDue}
                        onChange={(v) => setDraftDue(v)}
                        className={modalField}
                      />
                    </label>

                    <div className="sm:col-span-2 lg:col-span-1">
                      <p className={modalLabel}>
                        Atananlar
                        <span className="ml-1 font-normal text-zinc-400">
                          · atananlara WhatsApp bildirimi gider
                        </span>
                      </p>
                      <div className="mt-1.5 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                        {staff.map((u) => {
                          const on = draftAssigneeIds.includes(u.id);
                          if (!canEdit && !on) return null;
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => toggleAssignee(u.id)}
                              aria-pressed={on}
                              className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs ${
                                on
                                  ? "border-[#e91825]/40 bg-[#e91825]/10 font-medium text-[#e91825]"
                                  : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                              }`}
                            >
                              <StaffAvatar user={u} className="h-6 w-6 text-[9px]" />
                              {displayName(u)}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className={`${modalLabel} sm:col-span-2 lg:col-span-1`}>
                      Etiketler (virgülle)
                      <input
                        value={draftLabels}
                        onChange={(e) => setDraftLabels(e.target.value)}
                        placeholder="acil, sync, creative"
                        className={modalField}
                      />
                    </label>
                  </div>
                </fieldset>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2 border-t border-zinc-100 px-5 py-3">
                  {canEdit ? (
                    <button
                      type="button"
                      disabled={creating && !draftTitle.trim()}
                      onClick={() =>
                        void (creating && composerColumnId
                          ? createCard(composerColumnId)
                          : saveEdit())
                      }
                      className="rounded-lg bg-[#e91825] px-4 py-2 text-sm font-medium text-white hover:bg-[#c91420] disabled:opacity-50"
                    >
                      {creating ? "Görevi ekle" : "Kaydet"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={closeEditor}
                    className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
                  >
                    Kapat
                  </button>
                  {error ? (
                    <p role="alert" className="self-center text-xs text-rose-600">
                      {error}
                    </p>
                  ) : null}
                  {canDeleteCards && editing ? (
                    <button
                      type="button"
                      onClick={() => void deleteCard(editing.id)}
                      className="ml-auto rounded-lg px-3 py-2 text-sm text-rose-600 hover:bg-rose-50"
                    >
                      Sil
                    </button>
                  ) : null}
                </div>
              </div>
            </div>,
            document.querySelector(".panel-root") ?? document.body,
          )
        : null}
    </div>
  );
}

function BoardColumn({
  column,
  canEdit,
  reducedMotion,
  onOpenComposer,
  onEditCard,
  onDeleteCard,
}: {
  column: Column;
  canEdit: boolean;
  reducedMotion: boolean;
  onOpenComposer: () => void;
  onEditCard: (card: Card) => void;
  onDeleteCard?: (cardId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: column.id,
    data: { type: "column" },
    disabled: !canEdit,
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: column.id,
    data: { type: "column" },
  });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: reducedMotion ? undefined : transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const cardIds = column.cards.map((c) => c.id);

  return (
    <section
      ref={(node) => {
        setSortableRef(node);
        setDropRef(node);
      }}
      style={style}
      className="flex max-h-[calc(100dvh-19rem)] min-h-[24rem] min-w-[12rem] flex-1 basis-0 flex-col gap-2"
    >
      <header className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-2 py-2.5 shadow-sm">
        {canEdit ? (
          <button
            type="button"
            className="cursor-grab touch-none rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 active:cursor-grabbing"
            aria-label={`${column.name} kolonunu taşı`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        ) : null}
        {(() => {
          const meta = getColumnStatusMeta(column.name);
          const Icon = meta.Icon;
          return (
            <span
              className={`flex size-6 items-center justify-center rounded-full ${meta.bg} ${meta.tone}`}
            >
              <Icon
                className={`size-3.5 ${column.name.toLocaleLowerCase("tr").includes("devam") && !reducedMotion ? "animate-spin" : ""}`}
                aria-hidden
                strokeWidth={2.25}
              />
            </span>
          );
        })()}
        <h3 className="text-sm font-semibold text-zinc-800">{column.name}</h3>
        <span className="ml-auto rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
          {column.cards.length}
        </span>
      </header>

      {/* Kartların durduğu alan — ayrı çerçeve; üzerine sürüklenince vurgulanır. */}
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-white transition ${
          isOver
            ? "border-[#e91825]/60 bg-rose-50/40 ring-2 ring-[#e91825]/20"
            : "border-zinc-200"
        }`}
      >
      <SortableContext items={cardIds} strategy={verticalListSortingStrategy}>
        <ul className="flex min-h-[120px] flex-1 flex-col gap-2 overflow-y-auto overscroll-contain p-2">
          {column.cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              columnName={column.name}
              canEdit={canEdit}
              reducedMotion={reducedMotion}
              onEdit={() => onEditCard(card)}
              onDelete={onDeleteCard ? () => onDeleteCard(card.id) : undefined}
            />
          ))}
        </ul>
      </SortableContext>

      {canEdit ? (
        <button
          type="button"
          onClick={onOpenComposer}
          className="mx-2 mb-2 rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-left text-sm text-zinc-500 hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-700"
        >
          + Görev ekle
        </button>
      ) : null}
      </div>
    </section>
  );
}

function SortableCard({
  card,
  columnName,
  canEdit,
  reducedMotion,
  onEdit,
  onDelete,
}: {
  card: Card;
  columnName: string;
  canEdit: boolean;
  reducedMotion: boolean;
  onEdit: () => void;
  onDelete?: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    data: { type: "card", card },
    disabled: !canEdit,
  });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: reducedMotion ? undefined : transition,
    opacity: isDragging ? 0.25 : 1,
  };

  return (
    <li ref={setNodeRef} style={style}>
      <div
        {...(canEdit ? attributes : { role: "button", tabIndex: 0 })}
        {...listeners}
        onClick={onEdit}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onEdit();
          }
        }}
        className={`rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[#e91825]/40 focus-visible:ring-offset-1 ${
          canEdit ? "cursor-grab touch-none active:cursor-grabbing" : "cursor-pointer"
        }`}
        aria-label={canEdit ? `${card.title} — sürükle veya düzenle` : `${card.title} — görüntüle`}
      >
        <CardFace
          card={card}
          columnName={columnName}
          dragging={isDragging}
          onDelete={onDelete}
        />
      </div>
    </li>
  );
}

/** Açıklamadaki http(s) bağlantıları (sondaki noktalama hariç, tekrarsız). */
function extractLinks(text: string | null | undefined): string[] {
  if (!text) return [];
  const found = (stripFormatting(text).match(URL_RE) ?? []).map((u) =>
    u.replace(/[.,;:!?]+$/, ""),
  );
  return [...new Set(found)];
}

/** Pencere alanlarının karşılaştırılabilir özeti; atanan sırası önemsiz. */
function editorSnapshot(fields: {
  title: string;
  description: string;
  assigneeIds: string[];
  teamId: string;
  tenantId: string;
  priority: string;
  due: string;
  labels: string;
}): string {
  return JSON.stringify({ ...fields, assigneeIds: [...fields.assigneeIds].sort() });
}

/** Düzenleme penceresi alanları. */
const modalLabel = "block text-xs font-medium text-zinc-500";
const modalField =
  "mt-1 w-full min-w-0 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-normal text-zinc-900 outline-none focus:border-[#e91825] disabled:bg-zinc-50 disabled:text-zinc-500";

/** Okuma görünümü için: arka arkaya boş satırları teke indirir (kayıtlı metne dokunmaz). */
function tidyDescription(text: string): string {
  return text.trim().replace(/\n\s*\n(\s*\n)+/g, "\n\n");
}

/** Metin düzenlenirken linkleri tıklanabilir gösterir. */
function DescriptionLinks({ text }: { text: string }) {
  const links = extractLinks(text);
  if (links.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium text-zinc-500">Bağlantılar</p>
      <ul className="flex flex-col gap-1">
        {links.map((href) => {
          return (
            <li key={href} className="min-w-0">
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                title={href}
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-xs text-sky-700 transition hover:border-sky-300 hover:bg-sky-50"
              >
                <Link2 className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{shortUrl(href)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Açıklama — doluysa okunaklı büyük metin olarak gösterilir (linkler tıklanır),
 * üzerine tıklayınca veya "Düzenle" ile kendiliğinden büyüyen alana geçer.
 */
function DescriptionField({
  value,
  readOnly,
  onChange,
  onPasteImages,
}: {
  value: string;
  readOnly: boolean;
  onChange: (next: string) => void;
  onPasteImages: (files: File[]) => void;
}) {
  const [mode, setMode] = useState<"read" | "edit">(
    value.trim() ? "read" : "edit",
  );
  const focusOnEdit = useRef(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (mode !== "edit") return;
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 140), 520)}px`;
    if (focusOnEdit.current) {
      focusOnEdit.current = false;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [mode, value]);

  function startEdit() {
    focusOnEdit.current = true;
    setMode("edit");
  }

  if (readOnly) {
    if (!value.trim()) return null;
    return (
      <div className="whitespace-pre-wrap break-words rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 text-sm leading-relaxed text-zinc-800">
        <RichText text={tidyDescription(value)} compactLinks />
      </div>
    );
  }

  if (mode === "read") {
    return (
      <div className="rounded-lg border border-zinc-200 bg-zinc-50/70">
        <div className="flex items-center justify-between px-3 pt-2">
          <span className={modalLabel}>Açıklama</span>
          <button
            type="button"
            onClick={startEdit}
            className="rounded-md px-2 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900"
          >
            Düzenle
          </button>
        </div>
        <div
          role="button"
          tabIndex={0}
          onClick={startEdit}
          onKeyDown={(e) => {
            if (e.key === "Enter") startEdit();
          }}
          title="Düzenlemek için tıklayın"
          className="cursor-text whitespace-pre-wrap break-words px-3 pb-3 pt-1 text-sm leading-relaxed text-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-[#e91825]/30"
        >
          <RichText text={tidyDescription(value)} compactLinks />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border border-zinc-200 focus-within:border-[#e91825]">
      <FormatToolbar
        textareaRef={ref}
        value={value}
        onChange={onChange}
        className="border-b border-zinc-100 bg-zinc-50/70 px-1.5 py-1"
      />
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => handleFormatKeyDown(e, { ref, value, onChange })}
        onBlur={() => {
          if (value.trim()) setMode("read");
        }}
        onPaste={(e) => {
          // Linkler çoğu uygulamadan önizleme görseliyle birlikte kopyalanır;
          // metin varsa normal yapıştır, yalnızca saf görseli yükle.
          if (e.clipboardData.getData("text/plain").trim()) return;
          const files = Array.from(e.clipboardData.files);
          if (files.some((f) => f.type.startsWith("image/"))) {
            e.preventDefault();
            onPasteImages(files);
          }
        }}
        rows={5}
        placeholder="Açıklama — link ve ekran görüntüsü yapıştırabilirsiniz"
        className="block w-full resize-y border-0 px-3 py-2.5 text-sm leading-relaxed outline-none focus:ring-0"
      />
      </div>
      <DescriptionLinks text={value} />
    </div>
  );
}

/** Marka logosu (kapak ya da statik logo); yoksa baş harfler. */
function BrandLogo({ tenant }: { tenant: TenantRef }) {
  const cover = resolveBrandCover(tenant);
  return (
    <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-zinc-100 ring-1 ring-zinc-200/70">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover.src}
          alt=""
          loading="lazy"
          draggable={false}
          className={
            cover.fit === "cover" ? "h-full w-full object-cover" : "h-full w-full bg-white object-contain p-0.5"
          }
        />
      ) : (
        <span className="text-[9px] font-bold text-zinc-500">{brandInitials(tenant.name)}</span>
      )}
    </span>
  );
}

/** Profil fotoğrafı varsa onu, yoksa baş harfleri gösterir. */
function StaffAvatar({
  user,
  className = "",
  style,
}: {
  user: StaffUser;
  className?: string;
  style?: CSSProperties;
}) {
  const label = displayName(user) || undefined;
  if (user.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.avatarUrl}
        alt={label ?? ""}
        title={label}
        draggable={false}
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={style}
      />
    );
  }
  return (
    <span
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${avatarTone(user.id)} ${className}`}
      style={style}
    >
      {initials(user)}
    </span>
  );
}

/** Hex zemin üstünde okunur yazı için açık mı? (WCAG göreli parlaklık) */
function isLightColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const h =
    m[1].length === 3
      ? m[1]
          .split("")
          .map((c) => c + c)
          .join("")
      : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4;
}

function CardFace({
  card,
  columnName,
  dragging,
  onDelete,
}: {
  card: Card;
  columnName?: string;
  dragging?: boolean;
  onDelete?: () => void;
}) {
  // Ekip rengi kartın zemini olur; ekipsiz kart beyaz kalır.
  const bg = card.team?.color ?? "#ffffff";
  const light = isLightColor(bg);
  const fg = light ? "text-zinc-900" : "text-white";
  const muted = light ? "text-zinc-900/60" : "text-white/70";
  const chip = light ? "bg-black/[0.07]" : "bg-white/20";
  const overdue =
    card.dueAt &&
    isCardOverdue({ dueAt: card.dueAt, columnName: columnName ?? null });
  const days = overdue && card.dueAt ? overdueDays(card.dueAt) : 0;
  const linkCount = extractLinks(card.description).length;
  const subtitle = [card.tenant?.name, card.team?.name]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      className={[
        "group relative overflow-hidden rounded-2xl p-3.5 transition",
        fg,
        card.team ? "" : "border border-zinc-200",
        dragging
          ? "rotate-2 shadow-2xl"
          : "shadow-sm hover:-translate-y-0.5 hover:shadow-md",
        "motion-reduce:rotate-0 motion-reduce:hover:translate-y-0",
      ].join(" ")}
      style={{ backgroundColor: bg }}
    >
      {card.images.length > 0 ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={card.images[0]}
          alt=""
          loading="lazy"
          draggable={false}
          className="-mx-3.5 -mt-3.5 mb-3 block max-h-40 w-[calc(100%+1.75rem)] max-w-none object-cover"
        />
      ) : null}

      <div className="flex min-h-7 items-center gap-2">
        {card.dueAt ? (
          overdue ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
              <Clock className="size-3" aria-hidden />
              {days} gün gecikti
            </span>
          ) : (
            <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${muted}`}>
              <Calendar className="size-3" aria-hidden />
              Son{" "}
              {new Date(card.dueAt).toLocaleDateString("tr-TR", {
                day: "numeric",
                month: "short",
              })}
            </span>
          )
        ) : card.team ? (
          <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${muted}`}>
            <TeamPlatformIcon
              name={card.team.name}
              slug={card.team.slug}
              className={`size-3 ${light ? "" : "brightness-0 invert"}`}
            />
            {card.team.name}
          </span>
        ) : null}
        {card.sourceAlertId || card.sourceAlert ? (
          <AlertTriangle
            className={`size-3.5 shrink-0 ${light ? "text-amber-700" : "text-amber-300"}`}
            aria-label="Uyarıdan türedi"
          />
        ) : null}
        {onDelete ? (
          <button
            type="button"
            title="Kartı sil"
            aria-label={`${card.title} kartını sil`}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className={[
              "ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-full border opacity-0 transition focus-visible:opacity-100 group-hover:opacity-100",
              light
                ? "border-black/15 hover:border-rose-600 hover:bg-rose-600 hover:text-white"
                : "border-white/30 hover:border-rose-600 hover:bg-rose-600",
            ].join(" ")}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>

      <p className="mt-1.5 text-[15px] font-semibold leading-snug">
        {card.title}
      </p>
      {subtitle ? (
        <p className={`mt-0.5 truncate text-xs ${muted}`}>{subtitle}</p>
      ) : null}

      <div className="mt-3 flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {linkCount > 0 ? (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${chip}`}
              title={`${linkCount} bağlantı`}
            >
              <Link2 className="size-3" aria-hidden />
              {linkCount}
            </span>
          ) : null}
          {card.attachments.length > 0 ? (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${chip}`}
              title={`${card.attachments.length} dosya`}
            >
              <Paperclip className="size-3" aria-hidden />
              {card.attachments.length}
            </span>
          ) : null}
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${PRIORITY_STYLE[card.priority]}`}
          >
            {PRIORITY_LABEL[card.priority]}
          </span>
          {(card.labels ?? []).map((label) => (
            <span
              key={label}
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${chip}`}
            >
              {label}
            </span>
          ))}
        </div>
        {card.assignees.length > 0 ? (
          <div className="flex shrink-0 -space-x-1.5">
            {card.assignees.slice(0, 4).map((u) => (
              <StaffAvatar
                key={u.id}
                user={u}
                className="h-7 w-7 text-[10px]"
                style={{ boxShadow: `0 0 0 2px ${bg}` }}
              />
            ))}
            {card.assignees.length > 4 ? (
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-300 text-[10px] font-bold text-zinc-700"
                style={{ boxShadow: `0 0 0 2px ${bg}` }}
              >
                +{card.assignees.length - 4}
              </span>
            ) : null}
          </div>
        ) : (
          <span className={`shrink-0 text-[11px] ${muted}`}>Atanmadı</span>
        )}
      </div>
    </article>
  );
}

function CardFilesField({
  files,
  uploading,
  readOnly,
  onAdd,
  onRemove,
}: {
  /** Yüklenmiş ekler (url'li) ya da yeni görevde bekleyen dosyalar. */
  files: Array<{ name: string; size: number; url?: string }>;
  uploading: boolean;
  readOnly: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  if (readOnly && files.length === 0) return null;

  return (
    <div
      onDragOver={(e) => {
        if (readOnly || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (readOnly) return;
        onAdd(Array.from(e.dataTransfer.files));
      }}
      className={[
        "rounded-lg border border-dashed p-3",
        dragOver ? "border-[#e91825] bg-rose-50/50" : "border-zinc-200",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-zinc-500">Dosyalar</span>
        {readOnly ? null : (
          <>
            <span className="hidden text-[10px] text-zinc-400 sm:inline">
              {BOARD_FILE_TYPES_LABEL} · en fazla {BOARD_FILE_MAX_BYTES / (1024 * 1024)} MB
            </span>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-zinc-200 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              <Paperclip className="size-3.5" aria-hidden />
              {uploading ? "Yükleniyor…" : "Dosya ekle"}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={BOARD_FILE_ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                onAdd(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>
      {files.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {files.map((f, i) => (
            <li
              key={f.url ?? `${f.name}-${i}`}
              className="flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-xs"
            >
              <FileText className="size-4 shrink-0 text-zinc-400" aria-hidden />
              {f.url ? (
                <a
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate font-medium text-zinc-800 hover:text-[#e91825] hover:underline"
                >
                  {f.name}
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate font-medium text-zinc-800">{f.name}</span>
              )}
              <span className="shrink-0 tabular-nums text-zinc-400">
                {f.url ? formatFileSize(f.size) : "Kaydedince yüklenir"}
              </span>
              {readOnly ? null : (
                <button
                  type="button"
                  title="Dosyayı kaldır"
                  aria-label={`${f.name} dosyasını kaldır`}
                  onClick={() => onRemove(i)}
                  className="shrink-0 rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-[11px] text-zinc-400">
          Sürükleyip bırakın veya “Dosya ekle”ye tıklayın.
        </p>
      )}
    </div>
  );
}

function CardImagesField({
  images,
  uploading,
  readOnly,
  onAdd,
  onRemove,
}: {
  images: string[];
  uploading: boolean;
  readOnly: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [clipError, setClipError] = useState<string | null>(null);

  if (readOnly && images.length === 0) return null;

  async function pasteFromClipboard() {
    setClipError(null);
    if (!navigator.clipboard?.read) {
      setClipError("Tarayıcı izin vermiyor — ⌘V / Ctrl+V ile yapıştırın.");
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        const ext = type.split("/")[1] || "png";
        files.push(new File([blob], `pano-${Date.now()}-${files.length}.${ext}`, { type }));
      }
      if (files.length === 0) {
        setClipError("Panoda görsel yok.");
        return;
      }
      onAdd(files);
    } catch {
      setClipError("Panoya erişilemedi — ⌘V / Ctrl+V ile yapıştırın.");
    }
  }

  return (
    <div
      onDragOver={(e) => {
        if (readOnly || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (readOnly) return;
        onAdd(Array.from(e.dataTransfer.files));
      }}
      className={[
        "rounded-lg border border-dashed p-3",
        dragOver ? "border-[#e91825] bg-rose-50/50" : "border-zinc-200",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-zinc-500">
          Referans görselleri
        </span>
        {readOnly ? null : (
          <>
            <span className="hidden text-[10px] text-zinc-400 sm:inline">
              İlk görsel kart kapağı olur · ⌘V ile yapıştırılabilir
            </span>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-zinc-200 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              <ImagePlus className="size-3.5" aria-hidden />
              {uploading ? "Yükleniyor…" : "Görsel ekle"}
            </button>
            <button
              type="button"
              onClick={() => void pasteFromClipboard()}
              disabled={uploading}
              title="Panodaki görseli ekle (pencerede ⌘V / Ctrl+V de çalışır)"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-zinc-200 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              <ClipboardPaste className="size-3.5" aria-hidden />
              Panodan yapıştır
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              hidden
              onChange={(e) => {
                onAdd(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>
      {clipError ? <p className="mt-1.5 text-[11px] text-rose-600">{clipError}</p> : null}
      {images.length > 0 ? (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {images.map((url, i) => (
            <li key={url} className="group relative">
              <a href={url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`Referans görseli ${i + 1}`}
                  className="aspect-video w-full rounded border border-zinc-200 object-cover"
                />
              </a>
              {i === 0 ? (
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] font-semibold text-white">
                  Kapak
                </span>
              ) : null}
              {readOnly ? null : (
                <button
                  type="button"
                  title="Görseli kaldır"
                  aria-label="Görseli kaldır"
                  onClick={() => onRemove(url)}
                  className="absolute right-1 top-1 rounded bg-black/60 p-0.5 text-white opacity-0 transition hover:bg-rose-600 focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 className="size-3" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-[11px] text-zinc-400">
          Sürükleyip bırakın, açıklamaya yapıştırın veya “Görsel ekle”ye tıklayın.
        </p>
      )}
    </div>
  );
}
