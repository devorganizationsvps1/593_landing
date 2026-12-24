"use client";

import { useEffect, useRef, type ReactNode } from "react";
import DatePicker from "@/components/panel/ds/DatePicker";
import FilterListbox from "@/components/panel/ds/FilterListbox";
import { BrandLogo, PersonAvatar } from "@/components/panel/ds/ListboxVisuals";
import {
  PANEL_CAMPAIGN_STATUSES,
  PANEL_CAMPAIGN_TYPES,
  STAGE_LABEL,
  TYPE_LABEL,
  campaignStage,
  type PanelCampaignStatus,
  type PanelCampaignType,
} from "@/lib/panel/panel-campaign-rules";
import type {
  PanelCampaignBrand,
  PanelCampaignPerson,
} from "@/lib/panel/panel-campaigns";

export type CampaignDraft = {
  id: string | null;
  tenantId: string;
  headline: string;
  detail: string;
  status: PanelCampaignStatus;
  type: PanelCampaignType | "";
  startsOn: string;
  endsOn: string;
  assigneeId: string;
};

const field =
  "w-full min-h-11 rounded-xl border border-panel-border bg-panel-surface px-3 text-sm text-panel-fg";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[13px] font-medium text-panel-fg-secondary">{label}</p>
      {children}
    </div>
  );
}

export default function CampaignForm({
  draft,
  onChange,
  onSubmit,
  onClose,
  brands,
  staff,
  today,
  saving,
  error,
}: {
  draft: CampaignDraft;
  onChange: (draft: CampaignDraft) => void;
  onSubmit: () => void;
  onClose: () => void;
  brands: PanelCampaignBrand[];
  staff: PanelCampaignPerson[];
  today: string;
  saving: boolean;
  error: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const set = (patch: Partial<CampaignDraft>) => onChange({ ...draft, ...patch });
  const stage = campaignStage(
    { status: draft.status, startsOn: draft.startsOn || null, endsOn: draft.endsOn || null },
    today,
  );

  // `showModal` kullanılmaz: açılır listeler gövdeye çizilir, üst katmanın altında kalırdı.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector("input")?.focus();
    return () => opener?.focus?.();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
      <dialog
        ref={dialog}
        open
        aria-modal="true"
        aria-labelledby="campaign-form-title"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !saving) onClose();
        }}
        className="static m-0 max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto rounded-panel-lg bg-panel-surface p-5 text-panel-fg shadow-panel-md sm:p-6"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <h2 id="campaign-form-title" className="text-lg font-semibold">
            {draft.id ? "Kampanyayı düzenle" : "Yeni kampanya"}
          </h2>
          <p className="mt-1 text-[13px] text-panel-fg-secondary">
            Bu kayıt reklam hesabını açmaz veya durdurmaz.
          </p>

          <div className="mt-5 space-y-4">
            <Field label="Marka">
              <FilterListbox
                variant="field"
                label="Marka"
                emptyLabel={null}
                placeholder="Marka seçin"
                value={draft.tenantId}
                onChange={(tenantId) => set({ tenantId })}
                className={field}
                options={brands.map((b) => ({
                  value: b.id,
                  label: b.name,
                  leading: <BrandLogo name={b.name} slug={b.slug} coverUrl={b.coverUrl} />,
                }))}
              />
            </Field>
            <Field label="Kampanya">
              <input
                value={draft.headline}
                onChange={(e) => set({ headline: e.target.value })}
                maxLength={80}
                required
                aria-label="Kampanya"
                placeholder="Erken Rezervasyon"
                className={field}
              />
            </Field>
            <Field label="Açıklama">
              <input
                value={draft.detail}
                onChange={(e) => set({ detail: e.target.value })}
                maxLength={80}
                aria-label="Açıklama"
                placeholder="%30 indirim"
                className={field}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kampanya türü">
                <FilterListbox
                  variant="field"
                  label="Kampanya türü"
                  emptyLabel="Seçilmedi"
                  value={draft.type}
                  onChange={(v) => set({ type: v as CampaignDraft["type"] })}
                  className={field}
                  options={PANEL_CAMPAIGN_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
                />
              </Field>
              <Field label="Sorumlu">
                <FilterListbox
                  variant="field"
                  label="Sorumlu"
                  emptyLabel="Atanmadı"
                  value={draft.assigneeId}
                  onChange={(assigneeId) => set({ assigneeId })}
                  className={field}
                  options={staff.map((s) => ({
                    value: s.id,
                    label: s.label,
                    leading: <PersonAvatar id={s.id} name={s.label} avatarUrl={s.avatarUrl} />,
                  }))}
                />
              </Field>
              <Field label="Başlangıç">
                <DatePicker
                  value={draft.startsOn}
                  onChange={(startsOn) => set({ startsOn })}
                  aria-label="Başlangıç tarihi"
                  className={field}
                />
              </Field>
              <Field label="Bitiş">
                <DatePicker
                  value={draft.endsOn}
                  onChange={(endsOn) => set({ endsOn })}
                  min={draft.startsOn || undefined}
                  aria-label="Bitiş tarihi"
                  className={field}
                />
              </Field>
            </div>
            <Field label="Durum">
              <FilterListbox
                variant="field"
                label="Durum"
                emptyLabel={null}
                value={draft.status}
                onChange={(v) => set({ status: v as PanelCampaignStatus })}
                className={field}
                options={PANEL_CAMPAIGN_STATUSES.map((s) => ({ value: s, label: STAGE_LABEL[s] }))}
              />
              {stage !== draft.status ? (
                <p className="mt-1.5 text-xs text-panel-fg-secondary">
                  {stage === "planned"
                    ? "Başlangıç tarihi ileride olduğu için o güne kadar Planlanan altında görünür."
                    : "Bitiş tarihi geçtiği için Arşiv altında görünür."}
                </p>
              ) : null}
            </Field>
          </div>

          {error ? (
            <p role="alert" className="mt-4 rounded-lg bg-panel-critical-bg px-3 py-2 text-[13px] text-panel-critical">
              {error}
            </p>
          ) : null}
          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-10 rounded-xl px-4 text-sm font-medium text-panel-fg-secondary transition hover:bg-panel-surface-muted"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-10 rounded-xl bg-panel-accent px-5 text-sm font-semibold text-white transition hover:bg-[#c9141f] disabled:opacity-50"
            >
              {saving ? "Kaydediliyor…" : "Kaydet"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
