"use client";

import { Ellipsis } from "lucide-react";
import ActionMenu from "@/components/panel/ds/ActionMenu";

export default function BrandHeaderMenu({ slug, panelUrl }: { slug: string; panelUrl: string }) {
  const tenant = encodeURIComponent(slug);
  return (
    <ActionMenu
      label="Diğer işlemler"
      items={[
        { label: "Müşteri panelini aç", href: panelUrl, external: true },
        { label: "Meta kontrol", href: `/kontrol?brand=${tenant}` },
        { label: "Google kontrol", href: `/google-kontrol?brand=${tenant}` },
        { label: "Veri çekimi ekranı", href: "/brands/sync" },
        { label: "İşlem geçmişi", href: `/audit?tenant=${tenant}` },
      ]}
      className="inline-flex size-11 cursor-pointer items-center justify-center rounded-xl border border-panel-border bg-panel-surface text-panel-fg shadow-panel transition hover:border-panel-border-strong"
    >
      <Ellipsis className="size-5" aria-hidden />
    </ActionMenu>
  );
}
