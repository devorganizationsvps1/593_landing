/** Aylık hesap özetinin PDF'i; marka raporuyla aynı sayfa yazıcısı. */
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { formatYmdTr, istanbulYmd } from "@/lib/date/tr";
import { formatNumber } from "@/lib/panel/format";
import { Writer, loadFont } from "@/lib/panel/brand-report";
import { FORMAT_LABEL, formatLift, scorePosts, type ScoredPost } from "./analyze";
import { monthLabel, monthReport } from "./reports";
import type { InsightAccount } from "./types";

const GRAY = rgb(0.4, 0.4, 0.45);

export async function buildMonthPdf(brand: string, account: InsightAccount, month: string, now: number): Promise<Uint8Array> {
  const yt = account.platform === "youtube";
  const r = monthReport(account, scorePosts(account.platform, account.posts, now), month, now);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await loadFont(), { subset: true });
  const known = new Set(font.getCharacterSet());
  // Yazı tipinde olmayan karakterler (emoji gibi) kutu olarak çıkmasın.
  const clean = (s: string) => [...s].filter((c) => known.has(c.codePointAt(0)!)).join("").replace(/\s+/g, " ").trim();
  doc.setTitle(`${clean(brand)} ${monthLabel(month)} hesap özeti`);
  doc.setCreator("593 E-Marketing Panel");
  const w = new Writer(doc, font);

  w.text("593 E-Marketing", 11, rgb(0.914, 0.094, 0.145));
  w.gap(8);
  w.text(`${clean(brand)} · ${monthLabel(month)}`, 20);
  w.text(`${yt ? "YouTube" : "Instagram"} · ${clean(`@${account.username}`)} · ${formatYmdTr(r.from)} - ${formatYmdTr(r.to)}`, 10, GRAY);

  const { current: c, previous: p } = r;
  const versus = (cur: number | null, prev: number | null | undefined) =>
    cur == null || prev == null || prev <= 0 ? "" : `  (önceki ay ${formatNumber(Math.round(prev))})`;
  w.heading("Özet");
  w.kv("Paylaşım", `${c.posts}${versus(c.posts, p?.posts)}`);
  w.kv(yt ? "Kazanılan abone" : "Kazanılan takipçi", c.followerGain == null ? "Kayıt yok" : `${formatNumber(c.followerGain)}${c.gainComplete ? (p?.gainComplete ? versus(c.followerGain, p.followerGain) : "") : "  (günlük kayıt eksik)"}`);
  if (c.views != null) w.kv("Görüntüleme", `${formatNumber(c.views)}${versus(c.views, p?.views)}`);
  w.kv(yt ? "Video başına görüntüleme" : "Gönderi başına etkileşim", c.medianScore == null ? "-" : `${formatNumber(Math.round(c.medianScore))}${versus(c.medianScore, p?.medianScore)}`);
  w.kv("Beğeni / yorum", `${formatNumber(c.likes)} / ${formatNumber(c.comments)}`);
  w.kv("Tutan içerik", `${c.winners} / ${c.posts}`);
  if (r.partial && p) {
    w.gap(4);
    w.text("Ay henüz bitmedi; önceki ayın aynı günleriyle kıyaslandı.", 9, GRAY);
  }

  const list = (title: string, posts: ScoredPost[]) => {
    if (!posts.length) return;
    w.heading(title);
    for (const x of posts) {
      w.text(clean(x.title) || "Açıklamasız gönderi", 10.5);
      const counts = [x.views != null ? `${formatNumber(x.views)} izlenme` : "", x.likes != null ? `${formatNumber(x.likes)} beğeni` : "", x.comments != null ? `${formatNumber(x.comments)} yorum` : ""].filter(Boolean);
      w.text([FORMAT_LABEL[x.format], formatYmdTr(istanbulYmd(new Date(x.publishedAt))), ...counts, `normalin ${formatLift(x.lift!)} katı`].join(" · "), 9, GRAY);
      if (x.url) w.text(x.url, 8, GRAY);
      w.gap(4);
    }
  };
  list("En iyi gönderiler", r.best);
  list("En az ilgi görenler", r.worst);
  w.gap(6);
  w.text("Normal, hesabın aynı türdeki gönderilerinin ortancasıdır. Son 3 günün paylaşımları henüz sıralamaya girmez.", 8, GRAY);
  return doc.save();
}
