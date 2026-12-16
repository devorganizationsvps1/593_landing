"use client";

import { alertDialog, confirmDialog } from "@/components/panel/ds/confirm";
import { resolveBrandCover } from "@/lib/panel/brand-logos";
import type {
  PanelCampaignBrand,
  PanelCampaignRow,
  PanelCampaignStatus,
} from "@/lib/panel/panel-campaigns";
import { ChevronDown, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type Tab = "active" | "off" | "draft";

const TABS: { id: Tab; label: string }[] = [
  { id: "active", label: "Aktif Kampanyalar" },
  { id: "off", label: "Off Kampanyalar" },
  { id: "draft", label: "Taslak Kampanyalar" },
];

const TAB_TITLE: Record<Tab, string> = {
  active: "Aktif Kampanyalar",
  off: "Off Kampanyalar",
  draft: "Taslak Kampanyalar",
};

type Draft = {
  id: string | null;
  tenantId: string;
  headline: string;
  detail: string;
  status: PanelCampaignStatus;
};

function BrandMark({ brand }: { brand: PanelCampaignBrand }) {
  const media = resolveBrandCover({
    slug: brand.slug,
    name: brand.name,
    coverUrl: brand.coverUrl,
  });
  return (
    <span className="flex h-[4.5rem] w-[7.5rem] items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 px-2">
      {media ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={media.src}
          alt=""
          className={`max-h-12 max-w-full ${media.fit === "contain" ? "object-contain" : "object-cover"}`}
        />
      ) : (
        <span className="text-center text-[11px] font-semibold leading-tight text-zinc-500">
          {brand.name}
        </span>
      )}
    </span>
  );
}

function StatusSwitch({
  on,
  disabled,
  onToggle,
}: {
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onToggle}
      className="inline-flex items-center gap-2 disabled:opacity-50"
    >
      <span
        className={`relative h-6 w-11 rounded-full transition ${on ? "bg-emerald-500" : "bg-zinc-300"}`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition ${on ? "left-5" : "left-0.5"}`}
        />
      </span>
      <span className={`text-sm font-medium ${on ? "text-emerald-600" : "text-zinc-500"}`}>
        {on ? "Aktif" : "Off"}
      </span>
    </button>
  );
}

export default function CampaignCatalog({
  campaigns,
  brands,
  canEdit,
}: {
  campaigns: PanelCampaignRow[];
  brands: PanelCampaignBrand[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("active");
  const [brandId, setBrandId] = useState("");
  const [pastOpen, setPastOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(
    () => campaigns.filter((c) => !brandId || c.brand.id === brandId),
    [campaigns, brandId],
  );
  const current = filtered.filter((c) => c.status === tab);
  const past = filtered.filter((c) => c.status === "past");

  async function request(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(payload?.error || "İşlem tamamlanamadı");
    }
    router.refresh();
  }

  async function setStatus(row: PanelCampaignRow, status: PanelCampaignStatus) {
    setBusyId(row.id);
    try {
      await request(`/api/panel/campaigns/${row.id}`, "PATCH", { status });
    } catch (err) {
      await alertDialog(err instanceof Error ? err.message : "Durum güncellenemedi");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: PanelCampaignRow) {
    const ok = await confirmDialog(`“${row.headline}” silinsin mi?`);
    if (!ok) return;
    setBusyId(row.id);
    try {
      await request(`/api/panel/campaigns/${row.id}`, "DELETE");
    } catch (err) {
      await alertDialog(err instanceof Error ? err.message : "Silinemedi");
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(row: PanelCampaignRow) {
    setBusyId(row.id);
    try {
      await request("/api/panel/campaigns", "POST", {
        tenantId: row.brand.id,
        headline: row.headline,
        detail: row.detail,
        status: "draft",
      });
      setTab("draft");
    } catch (err) {
      await alertDialog(err instanceof Error ? err.message : "Kopyalanamadı");
    } finally {
      setBusyId(null);
    }
  }

  function openCreate() {
    setDraft({
      id: null,
      tenantId: brandId || brands[0]?.id || "",
      headline: "",
      detail: "",
      status: tab === "active" || tab === "off" ? tab : "draft",
    });
  }

  async function saveDraft() {
    if (!draft) return;
    if (!draft.headline.trim()) {
      await alertDialog("Kampanya metni gerekli");
      return;
    }
    if (!draft.tenantId) {
      await alertDialog("Marka seçin");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenantId: draft.tenantId,
        headline: draft.headline,
        detail: draft.detail,
        status: draft.status,
      };
      if (draft.id) {
        await request(`/api/panel/campaigns/${draft.id}`, "PATCH", payload);
      } else {
        await request("/api/panel/campaigns", "POST", payload);
      }
      if (draft.status === "active" || draft.status === "off" || draft.status === "draft") {
        setTab(draft.status);
      }
      setDraft(null);
    } catch (err) {
      await alertDialog(err instanceof Error ? err.message : "Kaydedilemedi");
    } finally {
      setSaving(false);
    }
  }

  function rowsOf(list: PanelCampaignRow[], muted = false) {
    if (list.length === 0) {
      return (
        <p className="px-5 py-10 text-center text-sm text-zinc-500">
          {brandId ? "Bu markada kampanya yok." : "Bu listede kampanya yok."}
        </p>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left">
          <thead className="bg-zinc-50 text-xs font-medium text-zinc-500">
            <tr>
              <th className="px-5 py-3 font-medium">Marka</th>
              <th className="px-3 py-3 font-medium">Kampanya Metni</th>
              <th className="px-3 py-3 font-medium">Durum</th>
              <th className="px-5 py-3 text-right font-medium">İşlem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {list.map((row) => (
              <tr key={row.id} className={muted ? "opacity-70" : undefined}>
                <td className="px-5 py-4">
                  <BrandMark brand={row.brand} />
                </td>
                <td className="px-3 py-4">
                  <p className="text-sm font-semibold text-zinc-900">{row.headline}</p>
                  {row.detail ? (
                    <p className="mt-0.5 text-sm font-semibold text-zinc-900">{row.detail}</p>
                  ) : null}
                </td>
                <td className="px-3 py-4">
                  {row.status === "draft" || row.status === "past" ? (
                    <span className="text-sm font-medium text-zinc-500">
                      {row.status === "draft" ? "Taslak" : "Geçmiş"}
                    </span>
                  ) : (
                    <StatusSwitch
                      on={row.status === "active"}
                      disabled={!canEdit || busyId === row.id}
                      onToggle={() =>
                        void setStatus(row, row.status === "active" ? "off" : "active")
                      }
                    />
                  )}
                </td>
                <td className="px-5 py-4">
                  <div className="flex justify-end gap-1.5">
                    {row.status === "past" && canEdit ? (
                      <button
                        type="button"
                        onClick={() => void setStatus(row, "off")}
                        disabled={busyId === row.id}
                        className="rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
                      >
                        Geri al
                      </button>
                    ) : null}
                    <IconButton
                      label="Düzenle"
                      disabled={!canEdit || busyId === row.id}
                      onClick={() =>
                        setDraft({
                          id: row.id,
                          tenantId: row.brand.id,
                          headline: row.headline,
                          detail: row.detail,
                          status: row.status,
                        })
                      }
                    >
                      <Pencil className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Kopyala"
                      disabled={!canEdit || busyId === row.id}
                      onClick={() => void duplicate(row)}
                    >
                      <Copy className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Sil"
                      disabled={!canEdit || busyId === row.id}
                      onClick={() => void remove(row)}
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Kampanyalar</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Markalara ait kampanyaları ekleyebilir, durumlarını yönetebilirsiniz.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="block text-sm text-zinc-600">
          Marka Seç
          <select
            value={brandId}
            onChange={(e) => setBrandId(e.target.value)}
            className="mt-1 block min-w-56 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400"
          >
            <option value="">Tüm Markalar</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        {canEdit ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e91825] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#c9141f]"
          >
            <Plus className="size-4" aria-hidden />
            Yeni Kampanya Ekle
          </button>
        ) : null}
      </div>

      <div className="inline-flex flex-wrap rounded-2xl border border-zinc-200 bg-white p-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === item.id ? "bg-rose-50 text-rose-600" : "text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <h2 className="flex items-center gap-2 px-5 py-4 text-sm font-semibold text-zinc-900">
          <span
            className={`size-2 rounded-full ${
              tab === "active" ? "bg-emerald-500" : tab === "off" ? "bg-zinc-400" : "bg-amber-400"
            }`}
            aria-hidden
          />
          {TAB_TITLE[tab]} ({current.length})
        </h2>
        {rowsOf(current)}
      </section>

      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <button
          type="button"
          onClick={() => setPastOpen((open) => !open)}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
          aria-expanded={pastOpen}
        >
          <span className="text-sm font-medium text-zinc-700">
            Geçmiş Kampanyalar ({past.length})
          </span>
          <ChevronDown
            className={`size-4 text-zinc-400 transition ${pastOpen ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>
        {pastOpen ? <div className="border-t border-zinc-100">{rowsOf(past, true)}</div> : null}
      </section>

      {draft ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center">
          <form
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault();
              void saveDraft();
            }}
          >
            <h2 className="text-base font-semibold text-zinc-900">
              {draft.id ? "Kampanyayı düzenle" : "Yeni kampanya"}
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Bu kayıt reklam hesabını açmaz veya durdurmaz.
            </p>
            <label className="mt-4 block text-sm text-zinc-600">
              Marka
              <select
                value={draft.tenantId}
                onChange={(e) => setDraft({ ...draft, tenantId: e.target.value })}
                className="mt-1 block w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm text-zinc-900"
              >
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm text-zinc-600">
              Kampanya metni
              <input
                value={draft.headline}
                onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                maxLength={80}
                className="mt-1 block w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm text-zinc-900"
                placeholder="Erken Rezervasyon"
              />
            </label>
            <label className="mt-3 block text-sm text-zinc-600">
              İkinci satır
              <input
                value={draft.detail}
                onChange={(e) => setDraft({ ...draft, detail: e.target.value })}
                maxLength={80}
                className="mt-1 block w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm text-zinc-900"
                placeholder="%50 İndirim"
              />
            </label>
            <label className="mt-3 block text-sm text-zinc-600">
              Durum
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft({ ...draft, status: e.target.value as PanelCampaignStatus })
                }
                className="mt-1 block w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm text-zinc-900"
              >
                <option value="active">Aktif</option>
                <option value="off">Off</option>
                <option value="draft">Taslak</option>
                <option value="past">Geçmiş</option>
              </select>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#e91825] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Kaydet
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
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
      className="inline-flex size-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
