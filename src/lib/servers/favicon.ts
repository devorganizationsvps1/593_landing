import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Sitenin gerçek favicon'unu bulur. Tarayıcıdan doğrudan `/favicon.ico`
 * istemek çoğu sitede boşa düşer: ikon çoğunlukla sayfadaki
 * `<link rel="icon">` ile başka bir yoldan (Next `/icon.png`, WordPress
 * `wp-content/uploads/…`) verilir, bazı siteler de `www`'ye yönlendirir.
 * Burada sayfa okunur, ilan edilen ikonlar denenir, en sonda `/favicon.ico`.
 */

export type Favicon = { body: Buffer; type: string };

const UA = "Mozilla/5.0 (compatible; favicon-fetch/1.0)";
const HIT_MS = 24 * 60 * 60 * 1000;
const MISS_MS = 60 * 60 * 1000;
const MAX_HTML = 512 * 1024;
const MAX_ICON = 1024 * 1024;
const MAX_ENTRIES = 500;

const g = globalThis as unknown as {
  __593Favicons?: Map<string, { at: number; value: Favicon | null }>;
  __593FaviconLoading?: Map<string, Promise<Favicon | null>>;
};
const cache = (g.__593Favicons ??= new Map());
const loading = (g.__593FaviconLoading ??= new Map());

function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return s === "::" || s === "::1" || /^f[cd]/.test(s) || /^fe[89ab]/.test(s);
  }
  return true;
}

/** Yalnızca genel internete çıkan http(s) adresleri — iç ağa istek atılmaz. */
async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("protokol");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("iç adres");
}

async function get(start: URL, accept: string): Promise<{ res: Response; url: URL }> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual",
      cache: "no-store",
      headers: { "user-agent": UA, accept },
      signal: AbortSignal.timeout(8_000),
    });
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!loc) return { res, url };
    await res.body?.cancel().catch(() => undefined);
    url = new URL(loc, url);
  }
  throw new Error("çok fazla yönlendirme");
}

async function readCapped(res: Response, max: number): Promise<Buffer | null> {
  if (!res.body) return null;
  const chunks: Buffer[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      // HTML'de baş kısım yeter; ikon ise fazla büyükse kullanılmaz.
      return max === MAX_HTML ? Buffer.concat([...chunks, Buffer.from(value)]).subarray(0, max) : null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

/** İçerik gerçekten görsel mi — sunucunun başlığına değil baytlara bakılır. */
function sniff(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0 && buf[1] === 0 && (buf[2] === 1 || buf[2] === 2) && buf[3] === 0) return "image/x-icon";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (buf.subarray(4, 12).toString("latin1") === "ftypavif") return "image/avif";
  if (buf[0] === 0x42 && buf[1] === 0x4d) return "image/bmp";
  const head = buf.subarray(0, 2048).toString("utf8").replace(/^﻿/, "").trimStart().toLowerCase();
  if (head.startsWith("<svg") || ((head.startsWith("<?xml") || head.startsWith("<!--") || head.startsWith("<!doctype svg")) && head.includes("<svg"))) {
    return "image/svg+xml";
  }
  return null;
}

const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : null;
};

const decodeEntities = (s: string) =>
  s.replace(/&amp;/gi, "&").replace(/&#x2f;/gi, "/").replace(/&#47;/g, "/").replace(/&quot;/gi, '"').replace(/&#39;/g, "'");

/** Sayfadaki ikon bağlantıları, en uygun olan başta. */
function iconLinks(html: string, base: URL): string[] {
  const baseHref = attr(html.match(/<base\b[^>]*>/i)?.[0] ?? "", "href");
  let root = base;
  if (baseHref) {
    try {
      root = new URL(decodeEntities(baseHref), base);
    } catch {
      /* geçersiz <base> — sayfa adresi kullanılır */
    }
  }
  const found: Array<{ href: string; score: number }> = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = (attr(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const href = attr(tag, "href");
    if (!href) continue;
    const apple = rel.some((r) => r.startsWith("apple-touch-icon"));
    if (!rel.includes("icon") && !apple) continue;
    if (rel.includes("mask-icon")) continue;
    const px = Number((attr(tag, "sizes") ?? "").match(/(\d+)x\d+/i)?.[1] ?? 0);
    const type = (attr(tag, "type") ?? "").toLowerCase();
    // Küçük kutuda net dursun: SVG, sonra 32–256 px arası, sonra diğerleri.
    let score = apple ? 40 : 50;
    if (type.includes("svg") || /\.svg(\?|#|$)/i.test(href)) score += 30;
    else if (px >= 32 && px <= 256) score += 20 + Math.min(px, 192) / 20;
    else if (px > 256) score += 10;
    else if (px > 0) score += px / 8;
    try {
      found.push({ href: new URL(decodeEntities(href), root).toString(), score });
    } catch {
      /* bozuk href */
    }
  }
  return [...new Set(found.sort((a, b) => b.score - a.score).map((f) => f.href))];
}

async function fetchIcon(href: string): Promise<Favicon | null> {
  try {
    if (href.startsWith("data:")) {
      const m = href.match(/^data:[^;,]*(;base64)?,(.*)$/i);
      if (!m) return null;
      const body = m[1] ? Buffer.from(m[2], "base64") : Buffer.from(decodeURIComponent(m[2]), "utf8");
      const type = body.length <= MAX_ICON ? sniff(body) : null;
      return type ? { body, type } : null;
    }
    const { res } = await get(new URL(href), "image/*,*/*;q=0.5");
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const body = await readCapped(res, MAX_ICON);
    const type = body ? sniff(body) : null;
    return body && type ? { body, type } : null;
  } catch {
    return null;
  }
}

async function resolve(host: string): Promise<Favicon | null> {
  const candidates: string[] = [];
  let origin = `https://${host}`;
  for (const scheme of ["https", "http"]) {
    try {
      const { res, url } = await get(new URL(`${scheme}://${host}/`), "text/html,*/*;q=0.5");
      origin = url.origin;
      const html = res.ok || res.status === 404 || res.status === 403 ? await readCapped(res, MAX_HTML) : null;
      if (!html) await res.body?.cancel().catch(() => undefined);
      else candidates.push(...iconLinks(html.toString("utf8"), url));
      break;
    } catch {
      /* https olmadıysa http denenir */
    }
  }
  candidates.push(`${origin}/favicon.ico`);
  if (origin !== `https://${host}`) candidates.push(`https://${host}/favicon.ico`);

  for (const href of [...new Set(candidates)].slice(0, 6)) {
    const icon = await fetchIcon(href);
    if (icon) return icon;
  }
  return null;
}

export function siteFavicon(host: string): Promise<Favicon | null> {
  const key = host.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.value ? HIT_MS : MISS_MS)) return Promise.resolve(hit.value);
  let p = loading.get(key);
  if (!p) {
    p = resolve(key)
      .catch(() => null)
      .then((value) => {
        if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
        cache.set(key, { at: Date.now(), value });
        return value;
      })
      .finally(() => loading.delete(key));
    loading.set(key, p);
  }
  return p;
}
