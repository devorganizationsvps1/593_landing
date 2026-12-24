import {
  Clock,
  Coins,
  Eye,
  FileText,
  Heart,
  ListOrdered,
  MessageCircle,
  MonitorSmartphone,
  MousePointer2,
  Percent,
  Radio,
  Repeat2,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
  Target,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { SocialIcon } from "@/components/panel/ds/social-icons";

type KpiTone = "accent" | "orange" | "gray";
const TILE: Record<KpiTone, string> = {
  accent: "bg-[var(--ads-soft)] text-[var(--ads-accent)]",
  orange: "bg-orange-50 text-orange-600",
  gray: "bg-zinc-100 text-zinc-700",
};

/** Metrik adına göre simge; yalnız süs, tanınmayan ad nötr simge alır. */
function kpiIcon(label: string): { icon: LucideIcon | "instagram"; tone: KpiTone } {
  const l = label.toLocaleLowerCase("tr");
  // Türkçe küçültme "Instagram"ı "ınstagram" yapar.
  if (/[ıi]nstagram/.test(l)) return { icon: "instagram", tone: "orange" };
  if (/^(harcama|maliyet)$/.test(l)) return { icon: Wallet, tone: "accent" };
  if (l.includes("tbm")) return { icon: Tag, tone: "accent" };
  if (/maliyet|cpa|cpm|ebm/.test(l)) return { icon: Coins, tone: "orange" };
  if (/roas|ciro/.test(l)) return { icon: TrendingUp, tone: "accent" };
  if (l.includes("form")) return { icon: FileText, tone: "gray" };
  if (l.includes("mesaj")) return { icon: MessageCircle, tone: "accent" };
  if (l.includes("satın alma")) return { icon: ShoppingCart, tone: "accent" };
  if (/oran|cvr|ulaşma/.test(l) && !l.includes("etkileşim")) return { icon: Percent, tone: "accent" };
  if (/ctr|tıklama/.test(l)) return { icon: MousePointer2, tone: "accent" };
  if (l.includes("etkileşim")) return { icon: Heart, tone: "orange" };
  if (l.includes("sıklık")) return { icon: Repeat2, tone: "gray" };
  if (/gösterim|ziyaret/.test(l)) return { icon: Eye, tone: "accent" };
  if (/dönüşüm|lead/.test(l)) return { icon: Target, tone: "accent" };
  if (/^toplam (harcama|gelir)$/.test(l)) return { icon: l.endsWith("gelir") ? TrendingUp : Wallet, tone: "accent" };
  if (/getiri/.test(l)) return { icon: TrendingUp, tone: "accent" };
  if (/satış|sipariş/.test(l)) return { icon: ShoppingCart, tone: "accent" };
  if (/kullanıcı/.test(l)) return { icon: Users, tone: "accent" };
  if (/süre/.test(l)) return { icon: Clock, tone: "orange" };
  if (/yapay zeka/.test(l)) return { icon: Sparkles, tone: "accent" };
  if (/oturum/.test(l)) return { icon: MonitorSmartphone, tone: "accent" };
  if (/konum/.test(l)) return { icon: ListOrdered, tone: "orange" };
  if (/sorgu/.test(l)) return { icon: Search, tone: "gray" };
  return { icon: Radio, tone: "gray" };
}

/** Metrik kutusundaki simge; `--ads-accent` / `--ads-soft` renklerini okur. */
export function KpiGlyph({
  label,
  highlight = false,
  className = "size-10",
}: {
  label: string;
  /** Vurgulu kutuda beyaz zemin. */
  highlight?: boolean;
  className?: string;
}) {
  const { icon: Icon, tone } = kpiIcon(label);
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-xl ${className} ${highlight ? "bg-white text-[var(--ads-accent)]" : TILE[tone]}`}
      aria-hidden
    >
      {Icon === "instagram" ? (
        <SocialIcon platform="instagram" className="size-5" />
      ) : (
        <Icon className="size-5" strokeWidth={1.9} />
      )}
    </span>
  );
}
