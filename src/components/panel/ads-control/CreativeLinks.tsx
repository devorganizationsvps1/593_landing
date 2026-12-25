import { ExternalLink } from "lucide-react";

/** Kreatif kartı bağlantıları: yayınlanan gönderi ve Ads Manager'daki reklam. */
export function CreativeLinks({
  permalinkUrl,
  adsManagerUrl,
}: {
  permalinkUrl?: string | null;
  adsManagerUrl?: string | null;
}) {
  const links = [
    { href: permalinkUrl, label: "Gönderiyi aç" },
    { href: adsManagerUrl, label: "Ads Manager" },
  ].filter((l): l is { href: string; label: string } => Boolean(l.href));
  if (links.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
      {links.map((l) => (
        <a
          key={l.label}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-[var(--ads-accent)] hover:underline"
        >
          {l.label}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      ))}
    </p>
  );
}
