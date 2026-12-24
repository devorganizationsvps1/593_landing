import Link from "next/link";
import { GoogleAdsMark } from "@/components/panel/ds/BrandMarks";
import { MetaLogo } from "@/components/panel/ds/platform-icons";
import { StatusPill } from "@/components/panel/brands/brand-parts";
import type { BrandCampaignRow } from "@/lib/panel/brand-overview";
import { CAMPAIGN_STATE_LABEL, type AdProvider, type CampaignState } from "@/lib/panel/campaign-status";
import { formatConv, formatRate, formatTry } from "@/lib/panel/format";

export const PROVIDER_LABEL = { meta: "Meta Ads", google: "Google Ads" } as const;

export const controlHref = (provider: AdProvider, slug: string) =>
  `${provider === "meta" ? "/kontrol" : "/google-kontrol"}?brand=${encodeURIComponent(slug)}`;

export function ProviderMark({ provider, className }: { provider: AdProvider; className: string }) {
  return (
    <span role="img" aria-label={PROVIDER_LABEL[provider]} title={PROVIDER_LABEL[provider]} className="inline-flex shrink-0">
      {provider === "meta" ? (
        <MetaLogo className={`${className} text-[#0866ff]`} />
      ) : (
        <GoogleAdsMark className={className} />
      )}
    </span>
  );
}

const STATE_TONE: Record<CampaignState, "ok" | "warn" | "muted"> = {
  active: "ok",
  issue: "warn",
  pending: "warn",
  stopped: "muted",
  unknown: "muted",
};
const STATE_TITLE: Record<CampaignState, string> = {
  active: "Reklam platformunda açık",
  issue: "Kampanya açık ama platform sorun bildiriyor",
  pending: "İncelemede veya başlangıç tarihi gelmedi",
  stopped: "Platformda durdurulmuş, bitmiş veya kaldırılmış",
  unknown: "Platform durumu okunamadı; aktif sayılmaz",
};

const cell = "px-3 py-3 align-middle";

/** Reklam kampanyaları; satırdaki bağlantı ilgili kontrol ekranını açar. */
export default function BrandCampaignTable({
  rows,
  slug,
  currency,
  emptyText,
}: {
  rows: BrandCampaignRow[];
  slug: string;
  currency: string;
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <p className="px-1 py-6 text-center text-sm text-panel-fg-secondary">{emptyText}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] text-sm">
        <thead>
          <tr className="bg-panel-surface-muted text-left text-xs font-medium text-panel-fg-secondary">
            <th scope="col" className="rounded-l-lg px-3 py-2.5 font-medium">Kampanya</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Kanal</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Harcama</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Dönüşüm</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">CTR</th>
            <th scope="col" className="rounded-r-lg px-3 py-2.5 font-medium">Durum</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-panel-border">
          {rows.map((c) => (
            <tr key={`${c.provider}-${c.id}`}>
              <td className={cell}>
                <div className="flex items-center gap-3">
                  {c.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="size-11 shrink-0 rounded-lg border border-panel-border bg-panel-surface-muted object-cover"
                    />
                  ) : (
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-panel-border bg-panel-surface-muted" aria-hidden>
                      {c.provider === "meta" ? <MetaLogo className="size-5 text-[#0866ff]" /> : <GoogleAdsMark className="size-5" />}
                    </span>
                  )}
                  <Link
                    href={controlHref(c.provider, slug)}
                    title={`${c.name} · ${PROVIDER_LABEL[c.provider]} kontrolünde aç`}
                    className="line-clamp-2 min-w-40 break-words font-semibold text-panel-fg hover:underline"
                  >
                    {c.name}
                  </Link>
                </div>
              </td>
              <td className={cell}><ProviderMark provider={c.provider} className="size-6" /></td>
              <td className={`${cell} whitespace-nowrap text-right font-semibold tabular-nums`}>
                {c.spend == null ? "—" : formatTry(c.spend, currency)}
              </td>
              <td className={`${cell} text-right tabular-nums`}>
                {c.conv == null ? "—" : formatConv(c.conv)}
                {c.convNote ? <span className="block whitespace-nowrap text-xs text-panel-fg-secondary">{c.convNote}</span> : null}
              </td>
              <td className={`${cell} text-right tabular-nums`}>{c.ctr == null ? "—" : formatRate(c.ctr)}</td>
              <td className={cell}>
                <StatusPill tone={STATE_TONE[c.state]} title={STATE_TITLE[c.state]}>{CAMPAIGN_STATE_LABEL[c.state]}</StatusPill>
                {c.state === "active" ? (
                  <span className="mt-1 block whitespace-nowrap text-xs text-panel-fg-secondary" title="Dün veya bugün gösterim aldı mı">
                    {c.delivering == null ? "Teslimat bilinmiyor" : c.delivering ? "Gösterim alıyor" : "Gösterim almıyor"}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
