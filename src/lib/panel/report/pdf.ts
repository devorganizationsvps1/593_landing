/** Müşteri raporunun çizimi (pdf-lib). İçerik `model.ts`ten hazır gelir. */
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFString, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { formatNumber } from "@/lib/panel/format";
import type { ReportAd, ReportData, ReportGroup } from "./model";

const hex = (h: string): RGB =>
  rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
const NAVY = hex("14233A");
const INK = hex("14233A");
const GRAY = hex("5B6880");
const LINE = hex("DDE3EB");
const SOFT = hex("F0F4FA");
const TRACK = hex("E6EBF2");
const WHITE = rgb(1, 1, 1);
const COLOR = { meta: hex("2F66D8"), google: hex("008C80") };

const W = 595.28;
const H = 841.89;
const M = 32;
const CW = W - M * 2;
const HEADER = 112;
const BOTTOM = H - 48;

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const ymdTr = (y: string) => `${y.slice(8, 10)}.${y.slice(5, 7)}.${y.slice(0, 4)}`;
const upper = (s: string) => s.toLocaleUpperCase("tr");
function periodTitle(from: string, to: string): string {
  const name = (y: string) => `${MONTHS[Number(y.slice(5, 7)) - 1]} ${y.slice(0, 4)}`;
  return from.slice(0, 7) === to.slice(0, 7) ? name(from) : `${name(from)} – ${name(to)}`;
}

type TextOpts = { size?: number; bold?: boolean; color?: RGB; max?: number; align?: "left" | "right" | "center" };

/** Yukarıdan aşağı koordinatla çizen sayfa; taşınca aynı başlıkla devam eder. */
class Sheet {
  page!: PDFPage;
  y = 0;
  private header = { title: "", sub: "", section: "" };
  private known: Set<number>;
  constructor(
    private doc: PDFDocument,
    private regular: PDFFont,
    private bold: PDFFont,
    private period: string,
  ) {
    const b = new Set(bold.getCharacterSet());
    this.known = new Set(regular.getCharacterSet().filter((c) => b.has(c)));
  }

  /** Yazı tipinde olmayan karakterler (emoji gibi) kutu olarak çıkmasın. */
  clean(s: string): string {
    return [...s.normalize("NFC")].filter((c) => /\s/.test(c) || this.known.has(c.codePointAt(0)!)).join("").replace(/\s+/g, " ").trim();
  }

  open(title: string, sub: string, section: string) {
    this.header = { title, sub, section };
    this.start(title);
  }
  private start(title: string) {
    this.page = this.doc.addPage([W, H]);
    this.rect(0, 0, W, HEADER, NAVY);
    this.text("593 / E-MARKETING", M, 20, { size: 11, bold: true, color: WHITE });
    this.text(upper(this.period), W - M, 21, { size: 9.5, color: WHITE, align: "right" });
    this.text(title, M, 43, { size: 25, bold: true, color: WHITE, max: CW });
    this.text(this.header.sub, M, 81, { size: 10, color: hex("C5D0E0"), max: CW });
    this.text(this.header.section, M, HEADER + 16, { size: 9.5, bold: true, color: COLOR.meta });
    this.y = HEADER + 38;
  }
  /** Yer yoksa yeni sayfa açar. */
  need(h: number): boolean {
    if (this.y + h <= BOTTOM) return false;
    this.start(`${this.header.title} (devam)`);
    return true;
  }

  width(s: string, size: number, bold = false) {
    return (bold ? this.bold : this.regular).widthOfTextAtSize(s, size);
  }
  fit(s: string, size: number, bold: boolean, max: number): string {
    if (this.width(s, size, bold) <= max) return s;
    let out = s;
    while (out && this.width(`${out}…`, size, bold) > max) out = out.slice(0, -1);
    return `${out.trimEnd()}…`;
  }
  text(raw: string, x: number, top: number, o: TextOpts = {}) {
    const { size = 10, bold = false, color = INK, max, align = "left" } = o;
    let s = this.clean(raw);
    if (max) s = this.fit(s, size, bold, max);
    if (!s) return;
    const w = this.width(s, size, bold);
    const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    this.page.drawText(s, { x: left, y: H - top - size, size, font: bold ? this.bold : this.regular, color });
  }
  wrap(raw: string, size: number, bold: boolean, max: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (const word of this.clean(raw).split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && this.width(next, size, bold) > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines.map((l) => this.fit(l, size, bold, max));
  }
  rect(x: number, top: number, w: number, h: number, color: RGB) {
    this.page.drawRectangle({ x, y: H - top - h, width: w, height: h, color });
  }
  round(x: number, top: number, w: number, h: number, color: RGB, radius = 7) {
    if (w <= 0 || h <= 0) return;
    const r = Math.min(radius, w / 2, h / 2);
    const path = `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
    this.page.drawSvgPath(path, { x, y: H - top, color, borderWidth: 0 });
  }
  bar(x: number, top: number, w: number, h: number, ratio: number, color: RGB) {
    this.round(x, top, w, h, TRACK, h / 2);
    const r = Math.max(0, Math.min(1, ratio));
    if (r > 0) this.round(x, top, Math.max(h, w * r), h, color, h / 2);
  }
  line(x1: number, y1: number, x2: number, y2: number, color = LINE, thickness = 0.7) {
    this.page.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, color, thickness });
  }
  heading(s: string) {
    this.text(s, M, this.y, { size: 14.5, bold: true });
    this.y += 25;
  }
  link(url: string, x: number, top: number, w: number, h: number) {
    const ref = this.doc.context.register(
      this.doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [x, H - top - h, x + w, H - top],
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(new URL(url).href) },
      }),
    );
    this.page.node.addAnnot(ref);
  }
}

function kpis(s: Sheet, d: ReportData) {
  const w = (CW - 13) / 2;
  const h = 74;
  d.kpis.forEach((k, i) => {
    const x = M + (i % 2) * (w + 13);
    const top = s.y + Math.floor(i / 2) * (h + 10);
    s.round(x, top, w, h, SOFT);
    s.text(k.label, x + 14, top + 10, { size: 9.5, color: GRAY });
    s.text(k.value, x + 14, top + 24, { size: 23, bold: true, max: w - 28 });
    s.text(k.note, x + 14, top + 54, { size: 8.5, color: GRAY, max: w - 28 });
  });
  s.y += 2 * h + 10 + 20;
}

function spendDonut(s: Sheet, d: ReportData) {
  const slices = d.channels.filter((c) => c.known && c.spend > 0);
  const total = slices.reduce((t, c) => t + c.spend, 0);
  s.heading("Bütçenin kanallara dağılımı");
  if (total <= 0) {
    s.text(d.channels.some((c) => !c.known) ? "Bu dönemin harcama verisi alınamadı." : "Bu dönemde reklam harcaması yok.", M, s.y, { color: GRAY });
    s.y += 26;
    return;
  }
  const R = 54;
  const cx = M + 82;
  const cy = s.y + R;
  if (slices.length === 1) s.page.drawCircle({ x: cx, y: H - cy, size: R, color: COLOR[slices[0]!.id] });
  else {
    let a = -Math.PI / 2;
    for (const c of slices) {
      const b = a + (c.spend / total) * Math.PI * 2;
      const at = (t: number) => `${(Math.cos(t) * R).toFixed(3)} ${(Math.sin(t) * R).toFixed(3)}`;
      s.page.drawSvgPath(`M 0 0 L ${at(a)} A ${R} ${R} 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)} Z`, {
        x: cx, y: H - cy, color: COLOR[c.id], borderWidth: 0,
      });
      a = b;
    }
  }
  s.page.drawCircle({ x: cx, y: H - cy, size: R * 0.68, color: WHITE });
  s.text(d.totalSpendText, cx, cy - 7, { size: 11.5, bold: true, align: "center", max: R * 1.25 });
  d.channels.forEach((c, i) => {
    const top = s.y + 8 + i * 48;
    s.round(M + 200, top + 1, 10, 10, COLOR[c.id], 3);
    s.text(c.name, M + 218, top, { size: 11, bold: true });
    s.text(c.known ? c.cells[0]! : "Bu dönemin verisi alınamadı", M + 218, top + 16, c.known ? { size: 16, bold: true } : { size: 10, color: GRAY });
    if (c.known)
      s.text(`%${formatNumber((c.spend / total) * 100, 1)}`, W - M - 20, top + 12, { size: 13, bold: true, color: COLOR[c.id], align: "right" });
  });
  s.y += R * 2 + 22;
}

function dailyChart(s: Sheet, d: ReportData) {
  const points = d.daily;
  const max = Math.max(0, ...points.map((p) => Math.max(p.current, p.previous ?? 0)));
  if (points.length < 2 || max <= 0) return;
  const h = 92;
  s.need(h + 60);
  const hasPrev = points.some((p) => (p.previous ?? 0) > 0);
  const label = d.resultLabel.toLocaleLowerCase("tr");
  s.text(`Dönem boyunca ${label}`, M, s.y, { size: 14.5, bold: true });
  s.round(W - M - (hasPrev ? 158 : 62), s.y + 5, 9, 9, COLOR.meta, 2);
  s.text("Bu dönem", W - M - (hasPrev ? 145 : 49), s.y + 5, { size: 8.5, color: GRAY });
  if (hasPrev) {
    s.line(W - M - 86, s.y + 10, W - M - 72, s.y + 10, hex("8A96AA"), 1.6);
    s.text("Önceki dönem", W - M, s.y + 5, { size: 8.5, color: GRAY, align: "right" });
  }
  s.y += 28;
  const left = M + 26;
  const w = W - M - left;
  const base = s.y + h;
  // Adet ekseni: küçük değerlerde tekrar eden etiket çıkmasın.
  const step = Math.max(1, Math.ceil(max / 3));
  const top = step * Math.ceil(max / step);
  for (let v = 0; v <= top; v += step) {
    const y = base - (v / top) * h;
    s.line(left, y, W - M, y);
    s.text(formatNumber(v), left - 6, y - 5, { size: 7.5, color: GRAY, align: "right" });
  }
  const slot = w / points.length;
  const bw = Math.min(26, slot * 0.62);
  points.forEach((p, i) => {
    const bh = (p.current / top) * h;
    if (bh > 0) s.round(left + slot * i + (slot - bw) / 2, base - bh, bw, bh, COLOR.meta, 2);
  });
  if (hasPrev) {
    const at = (i: number) => ({ x: left + slot * (i + 0.5), y: base - ((points[i]!.previous ?? 0) / top) * h });
    for (let i = 1; i < points.length; i++) {
      if (points[i]!.previous == null || points[i - 1]!.previous == null) continue;
      s.line(at(i - 1).x, at(i - 1).y, at(i).x, at(i).y, hex("8A96AA"), 1.4);
    }
  }
  const every = Math.ceil(points.length / 8);
  points.forEach((p, i) => {
    if (i % every === 0) s.text(p.label.replace(" haftası", ""), left + slot * (i + 0.5), base + 5, { size: 7.5, color: GRAY, align: "center" });
  });
  s.y = base + 22;
  if (d.dailyNote) {
    s.text(d.dailyNote, M, s.y, { size: 8, color: GRAY, max: CW });
    s.y += 14;
  }
  s.y += 6;
}

function highlights(s: Sheet, d: ReportData) {
  if (d.highlights.length) {
    const rows = d.highlights.map((x) => ({ ...x, lines: s.wrap(x.text, 10.5, true, CW - 170) }));
    const h = 34 + rows.reduce((t, r) => t + r.lines.length * 13 + 7, 0);
    s.need(h + 8);
    s.round(M, s.y, CW, h, SOFT);
    s.text("Öne çıkan sonuçlar", M + 15, s.y + 11, { size: 11, bold: true, color: COLOR.meta });
    let y = s.y + 31;
    for (const r of rows) {
      r.lines.forEach((l, i) => s.text(l, M + 15, y + i * 13, { size: 10.5, bold: true }));
      s.text(r.detail, W - M - 15, y, { size: 9.5, color: GRAY, align: "right", max: 135 });
      y += r.lines.length * 13 + 7;
    }
    s.y += h + 10;
  }
  if (!d.lead && d.channels.some((c) => c.known)) {
    s.need(14);
    s.text("Satış sayıları Meta ve Google'ın bildirdiği rakamlardır; aynı siparişi ikisi de sayabilir.", M, s.y, { size: 8, color: GRAY, max: CW });
    s.y += 14;
  }
}

function channelTable(s: Sheet, d: ReportData) {
  if (!d.channels.length) {
    s.text("Bu markaya bağlı reklam hesabı yok.", M, s.y, { color: GRAY });
    s.y += 26;
    return;
  }
  s.heading("Kanal karşılaştırması");
  const xs = [150, 235, 325, 415, CW].map((v) => M + v);
  s.text("Kanal", M, s.y, { size: 8.5, bold: true, color: GRAY });
  d.channelColumns.forEach((c, i) => s.text(c, xs[i]!, s.y, { size: 8.5, bold: true, color: GRAY, align: "right" }));
  s.y += 18;
  for (const c of d.channels) {
    s.round(M, s.y + 5, 9, 9, COLOR[c.id], 2.5);
    s.text(c.name, M + 15, s.y + 3, { size: 11, bold: true });
    if (c.known) c.cells.forEach((v, i) => s.text(v, xs[i]!, s.y + 3, { size: 10.5, align: "right" }));
    else s.text("Bu dönemin verisi alınamadı", xs[0]! - 40, s.y + 3, { size: 10, color: GRAY });
    s.line(M, s.y + 23, W - M, s.y + 23);
    s.y += 27;
  }
  s.y += 8;
  const max = Math.max(0, ...d.channels.map((c) => c.results));
  if (max <= 0) return;
  for (const c of d.channels.filter((x) => x.known)) {
    s.text(`${c.name} ${d.resultLabel.toLocaleLowerCase("tr")}`, M, s.y, { size: 9.5 });
    s.bar(M + 90, s.y + 1, CW - 150, 10, c.results / max, COLOR[c.id]);
    s.text(c.cells[1]!, W - M, s.y - 1, { size: 11, bold: true, align: "right" });
    s.y += 21;
  }
  s.y += 12;
}

function campaignGroup(s: Sheet, g: ReportGroup, maxSpend: number) {
  const xs = [255, 345, 440, CW].map((v) => M + v);
  const head = () => {
    s.round(M, s.y, CW, 22, SOFT, 5);
    s.round(M + 8, s.y + 7, 8, 8, COLOR[g.channel], 2);
    s.text(g.title, M + 22, s.y + 5, { size: 10.5, bold: true, max: 260 });
    s.text(`Toplam ${g.spendText}`, W - M - 10, s.y + 6, { size: 9.5, bold: true, align: "right" });
    s.y += 26;
    s.text("Kampanya", M, s.y, { size: 8, bold: true, color: GRAY });
    ["Harcama", ...g.columns].forEach((c, i) => s.text(c, xs[i]!, s.y, { size: 8, bold: true, color: GRAY, align: "right" }));
    s.y += 13;
  };
  s.need(26 + 13 + 25);
  head();
  for (const r of g.rows) {
    if (s.need(25)) head();
    s.text(r.name, M, s.y, { size: 10, bold: true, max: 180 });
    s.bar(M, s.y + 15, 180, 5, r.spend / maxSpend, COLOR[g.channel]);
    [r.spendText, ...r.cells].forEach((v, i) => s.text(v, xs[i]!, s.y + 3, { size: 10, bold: i === 1, align: "right" }));
    s.y += 25;
  }
  s.y += 5;
}

function adCard(s: Sheet, ad: ReportAd, image: PDFImage | null, x: number, top: number, w: number, h: number) {
  const ih = 128;
  s.round(x, top, w, h, SOFT);
  s.rect(x + 8, top + 8, w - 16, ih, TRACK);
  if (image) {
    const k = Math.min((w - 16) / image.width, ih / image.height);
    const [iw, imh] = [image.width * k, image.height * k];
    s.page.drawImage(image, { x: x + (w - iw) / 2, y: H - (top + 8 + (ih + imh) / 2), width: iw, height: imh });
  } else s.text("Görsel arşivde yok", x + w / 2, top + ih / 2 + 3, { size: 9, color: GRAY, align: "center" });
  const tag = ad.isVideo ? `${ad.type} · Video` : ad.type;
  const tw = s.width(s.clean(tag), 7.5, true) + 12;
  s.round(x + 13, top + 13, tw, 15, NAVY, 4);
  s.text(tag, x + 19, top + 16, { size: 7.5, bold: true, color: WHITE });
  let y = top + ih + 16;
  s.text(ad.name, x + 10, y, { size: 9.5, bold: true, max: w - 20 });
  s.text(ad.campaign, x + 10, y + 13, { size: 8, color: GRAY, max: w - 20 });
  y += 29;
  ad.metrics.forEach((m, i) => {
    const mx = x + 10 + (i % 2) * ((w - 16) / 2);
    const my = y + Math.floor(i / 2) * 25;
    s.text(m.label, mx, my, { size: 7.5, color: GRAY, max: (w - 24) / 2 });
    s.text(m.value, mx, my + 9, { size: 10.5, bold: true, max: (w - 24) / 2 });
  });
  if (ad.link) {
    s.text("Reklamı gör", x + 10, y + 53, { size: 8.5, bold: true, color: COLOR.meta });
    s.link(ad.link, x + 8, top + 8, w - 16, h - 12);
  }
}

function ads(s: Sheet, list: ReportAd[], images: (PDFImage | null)[]) {
  const gap = 12;
  const w = (CW - gap * 2) / 3;
  const h = 244;
  s.text("Seçilen dönemde en çok sonuç getiren Meta reklamları", M, s.y, { size: 9.5, color: GRAY });
  s.y += 20;
  for (let i = 0; i < list.length; i += 3) {
    s.need(h);
    list.slice(i, i + 3).forEach((ad, j) => adCard(s, ad, images[i + j] ?? null, M + j * (w + gap), s.y, w, h));
    s.y += h + gap;
  }
  s.y += 4;
}

function comment(s: Sheet, text: string) {
  s.need(70);
  s.heading("Ajans yorumu ve gelecek dönem");
  for (const para of text.split(/\n+/)) {
    for (const l of s.wrap(para, 10.5, false, CW)) {
      s.need(16);
      s.text(l, M, s.y, { size: 10.5 });
      s.y += 16;
    }
    s.y += 6;
  }
}

export async function renderReport(
  d: ReportData,
  fonts: { regular: Uint8Array; bold: Uint8Array },
  /** `d.ads` ile aynı sırada JPEG; alınamayan görsel null. */
  adImages: (Uint8Array | null)[] = [],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });
  doc.setTitle(`${d.brand} — performans raporu ${d.from} – ${d.to}`);
  doc.setCreator("593 E-Marketing Panel");
  doc.setLanguage("tr");
  const s = new Sheet(doc, regular, bold, periodTitle(d.from, d.to));
  const range = `${ymdTr(d.from)} – ${ymdTr(d.to)}`;
  let no = 0;
  const section = (t: string) => `${String(++no).padStart(2, "0")} / ${t}`;

  s.open(`${d.brand} | Performans raporu`, `${d.typeLabel} • ${range}`, section("ÖZET"));
  kpis(s, d);
  spendDonut(s, d);
  dailyChart(s, d);
  highlights(s, d);

  s.open("Reklam performansı", "Kanallar ve türüne göre kampanyalar", section("KANALLAR VE KAMPANYALAR"));
  channelTable(s, d);
  if (d.groups.length) {
    s.need(100);
    s.heading("Türüne göre kampanyalar");
    const max = Math.max(...d.groups.flatMap((g) => g.rows.map((r) => r.spend)));
    for (const g of d.groups) campaignGroup(s, g, max);
  }

  if (d.ads.length) {
    const images = await Promise.all(
      d.ads.map(async (_, i) => {
        const bytes = adImages[i];
        return bytes ? doc.embedJpg(bytes).catch(() => null) : null;
      }),
    );
    s.open("Öne çıkan reklamlar", "Bu dönem yayınlanan reklamların kendisi", section("REKLAMLAR"));
    ads(s, d.ads, images);
    if (d.comment) comment(s, d.comment);
  } else if (d.comment) {
    s.open("Ajans yorumu", "Dönem değerlendirmesi", section("AJANS YORUMU"));
    comment(s, d.comment);
  }

  const pages = doc.getPages();
  pages.forEach((page, i) => {
    s.page = page;
    s.line(M, H - 34, W - M, H - 34);
    s.text(`${upper(d.brand)} / ${range}`, M, H - 25, { size: 8, color: GRAY, max: CW - 80 });
    s.text(`${String(i + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}`, W - M, H - 25, { size: 8, color: GRAY, align: "right" });
  });
  return doc.save();
}
