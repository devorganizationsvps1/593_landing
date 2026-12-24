"use client";

import { Settings } from "lucide-react";
import SyncButton from "@/components/panel/SyncButton";

export default function BrandDetailHeaderActions({
  tenantSlug,
  metaLastSynced,
  googleLastSynced,
  active = true,
}: {
  tenantSlug: string;
  metaLastSynced: string;
  googleLastSynced: string;
  active?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-end justify-end gap-2.5 sm:gap-3">
      {active ? (
        <>
          <SyncButton
            provider="meta"
            tenantSlug={tenantSlug}
            appearance="meta"
            caption={metaLastSynced}
          />
          <SyncButton
            provider="google"
            tenantSlug={tenantSlug}
            appearance="google"
            caption={googleLastSynced}
          />
        </>
      ) : (
        <p className="max-w-[14rem] text-right text-[11px] leading-snug text-zinc-500">
          Devre dışı — veri çekilmez.
        </p>
      )}
      <a
        href="#ayarlar"
        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-panel-accent px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#d01420]"
      >
        <Settings className="size-4" aria-hidden />
        Ayarlar
      </a>
    </div>
  );
}
