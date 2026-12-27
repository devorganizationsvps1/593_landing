import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-2 inline-flex items-center gap-1.5 text-sm text-panel-fg-secondary hover:text-panel-fg">
      <ArrowLeft className="size-4" aria-hidden /> {children}
    </Link>
  );
}
