/**
 * Mailcow posta sunucusu — Mailcow'un kendi REST API'sinden (salt okunur
 * anahtar) ölçüm + posta sağlığı. Sunucuya ajan kurulmaz.
 *
 * Kimlik: `X-API-Key`. Mailcow hatalı anahtar / izinsiz IP denemelerini
 * fail2ban'e bildirir (varsayılan 10 deneme → IP engeli); bu yüzden kimlik
 * hatasından sonra 10 dakika yeniden denenmez.
 */
import { promises as dns } from "node:dns";
import net from "node:net";
import { MAILBOX_QUOTA_WARN_PCT, mailcowInstances, serverKey, type MailcowInstance } from "./config";
import type { MailStatus, MetricSnapshot, ServerInfo } from "./types";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

const GIB = 1024 ** 3;
const AUTH_BACKOFF_MS = 10 * 60_000;
const BLACKLIST_CACHE_MS = 60 * 60_000;

const g = globalThis as typeof globalThis & {
  __593MailcowAuthBlock?: Map<string, { until: number; message: string }>;
  __593MailcowBlacklist?: Map<string, { at: number; data: MailStatus["blacklists"] }>;
};
const authBlock = (g.__593MailcowAuthBlock ??= new Map());
const blacklistCache = (g.__593MailcowBlacklist ??= new Map());

export function mailcowServers(): ServerInfo[] {
  return mailcowInstances().map((inst) => ({
    kind: "mailcow" as const,
    key: serverKey(inst.id, null),
    instanceId: inst.id,
    serverId: null,
    name: inst.label,
    ip: null,
    addedAt: null,
    dokployUrl: inst.url,
    dokployVersion: null,
    dockerCleanup: null,
    metrics: null,
  }));
}

export function mailcowInstanceOf(server: ServerInfo): MailcowInstance | null {
  return mailcowInstances().find((i) => i.id === server.instanceId) ?? null;
}

async function call(inst: MailcowInstance, path: string, timeoutMs = 15_000): Promise<unknown> {
  const blocked = authBlock.get(inst.id);
  if (blocked && blocked.until > Date.now()) throw new Error(blocked.message);

  let res: Response;
  try {
    res = await fetch(`${inst.url}/api/v1/get/${path}`, {
      headers: { "X-API-Key": inst.apiKey, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error(`Mailcow'a ulaşılamadı (${path}): ${err instanceof Error ? err.message : String(err)}`);
  }
  const text = (await res.text()).trim();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    throw new Error(`Mailcow ${path}: JSON olmayan yanıt (HTTP ${res.status})`);
  }
  const msg = str(obj(json).msg);
  // Anahtarsız / yetkisiz istek 200 + boş gövde de dönebilir.
  if (res.status === 401 || res.status === 403 || json === undefined) {
    const message =
      msg && /denied for ip/i.test(msg)
        ? `Mailcow API bu IP'ye izin vermiyor (${msg}). Mailcow → API ayarında panelin IP'sini izin listesine ekle.`
        : `Mailcow API anahtarı reddedildi${msg ? ` (${msg})` : ""}. Anahtarı ve IP izin listesini kontrol et.`;
    authBlock.set(inst.id, { until: Date.now() + AUTH_BACKOFF_MS, message: `${message} 10 dakika sonra yeniden denenecek.` });
    throw new Error(message);
  }
  if (!res.ok) throw new Error(`Mailcow ${path}: ${msg || `HTTP ${res.status}`}`);
  return json;
}

/** `df -H` biçimi ("65G", "1.1T", "512M"; 1000 tabanlı) → GB. */
function dfGb(v: unknown): number | null {
  const m = /^([\d.]+)\s*([KMGT])?B?$/i.exec(String(v ?? "").trim());
  if (!m) return null;
  const exp = { K: -2, M: -1, G: 0, T: 1 }[(m[2] ?? "G").toUpperCase() as "K" | "M" | "G" | "T"];
  return Number.parseFloat(m[1]) * 1000 ** exp;
}

const PORTS = [
  { port: 465, label: "SMTP gönderim (SSL)" },
  { port: 587, label: "SMTP gönderim (STARTTLS)" },
  { port: 993, label: "IMAP (SSL)" },
] as const;

function checkPort(host: string, port: number): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: 6_000 });
    const done = (error: string | null) => {
      socket.destroy();
      resolve(error);
    };
    socket.once("connect", () => done(null));
    socket.once("timeout", () => done("Zaman aşımı"));
    socket.once("error", (err: NodeJS.ErrnoException) => done(err.code ?? err.message));
  });
}

/** Kara listeler: 127.0.0.x = listede; 127.255.255.x = sorgu reddedildi (bilinmiyor). */
const BLACKLISTS = ["zen.spamhaus.org", "bl.spamcop.net", "psbl.surriel.com"];

async function checkBlacklists(ip: string): Promise<MailStatus["blacklists"]> {
  const cached = blacklistCache.get(ip);
  if (cached && Date.now() - cached.at < BLACKLIST_CACHE_MS) return cached.data;
  const rev = ip.split(".").reverse().join(".");
  const data = await Promise.all(
    BLACKLISTS.map(async (zone) => {
      try {
        const answers = await dns.resolve4(`${rev}.${zone}`);
        if (answers.some((a) => a.startsWith("127.255."))) return { zone, listed: null };
        return { zone, listed: answers.some((a) => a.startsWith("127.")) };
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        return { zone, listed: code === "ENOTFOUND" || code === "ENODATA" ? false : null };
      }
    }),
  );
  blacklistCache.set(ip, { at: Date.now(), data });
  return data;
}

/**
 * Tek tur ölçüm. İlk çağrı (container durumu) başarısızsa fırlatır → sunucu
 * "erişilemez" sayılır; diğer uçlar opsiyoneldir (eski sürümde olmayabilir).
 */
export async function fetchMailcow(server: ServerInfo): Promise<{ metric: MetricSnapshot; mail: MailStatus }> {
  const inst = mailcowInstanceOf(server);
  if (!inst) throw new Error("Mailcow kurulumu bulunamadı");
  const host = new URL(inst.url).hostname;

  const rawContainers = await call(inst, "status/containers");
  const soft = (p: Promise<unknown>) => p.catch(() => null);
  const [rawHost, rawVmail, rawVersion, rawQueue, rawBoxes, rawDomains, ports, ip] = await Promise.all([
    soft(call(inst, "status/host")),
    soft(call(inst, "status/vmail")),
    soft(call(inst, "status/version")),
    soft(call(inst, "mailq/all", 20_000)),
    soft(call(inst, "mailbox/all", 30_000)),
    soft(call(inst, "domain/all", 20_000)),
    Promise.all(PORTS.map(async (p) => ({ ...p, error: await checkPort(host, p.port) }))),
    dns.resolve4(host).then(
      (a) => a[0] ?? null,
      () => null,
    ),
  ]);

  const h = obj(rawHost);
  const cpu = obj(h.cpu);
  const mem = obj(h.memory);
  const vm = obj(rawVmail);
  const vmTotal = dfGb(vm.total);
  const vmUsed = dfGb(vm.used);
  const vmPct = num(String(vm.used_percent ?? "").replace("%", ""));
  // Başarısız df "0,0,0,…" döner.
  const vmail = vmTotal ? { usedGb: vmUsed, totalGb: vmTotal, pct: vmPct } : null;

  const now = Date.now() / 1000;
  const queueRows = Array.isArray(rawQueue) ? rawQueue.map(obj) : null;
  const arrivals = (queueRows ?? []).map((q) => num(q.arrival_time)).filter((t): t is number => t != null);

  const boxes = Array.isArray(rawBoxes) ? rawBoxes.map(obj) : null;
  const fullMailboxes = (boxes ?? [])
    .map((b) => ({
      user: str(b.username) ?? "?",
      pct: num(b.percent_in_use),
      usedGb: (num(b.quota_used) ?? 0) / GIB,
      quotaGb: (num(b.quota) ?? 0) / GIB,
    }))
    .filter((b): b is typeof b & { pct: number } => b.pct != null && b.quotaGb > 0 && b.pct >= MAILBOX_QUOTA_WARN_PCT)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 20);

  const memTotal = num(mem.total);
  return {
    metric: {
      cpuPct: num(cpu.usage),
      memPct: num(mem.usage),
      memTotalGb: memTotal != null ? memTotal / GIB : null,
      diskPct: vmail?.pct ?? null,
      diskTotalGb: vmail?.totalGb ?? null,
      netInMb: null,
      netOutMb: null,
      uptimeSec: num(h.uptime),
      os: null,
      kernel: null,
      arch: str(h.architecture),
      cpuModel: null,
      cpuCores: num(cpu.cores),
    },
    mail: {
      version: str(obj(rawVersion).version),
      ip,
      containers: Object.values(obj(rawContainers))
        .map(obj)
        .map((c) => ({
          name: (str(c.container) ?? "?").replace(/-mailcow$/, ""),
          state: str(c.state) ?? "unknown",
          startedAt: str(c.started_at),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      queue: queueRows
        ? {
            total: queueRows.length,
            deferred: queueRows.filter((q) => q.queue_name === "deferred").length,
            oldestSec: arrivals.length ? Math.max(0, Math.round(now - Math.min(...arrivals))) : null,
          }
        : null,
      vmail,
      mailboxes: boxes ? boxes.length : null,
      domains: Array.isArray(rawDomains)
        ? rawDomains
            .map(obj)
            .map((d) => ({
              name: str(d.domain_name) ?? "?",
              active: num(d.active) === 1,
              mailboxes: num(d.mboxes_in_domain) ?? 0,
              aliases: num(d.aliases_in_domain) ?? 0,
              usedGb: (num(d.bytes_total) ?? 0) / GIB,
            }))
            .sort((a, b) => a.name.localeCompare(b.name))
        : null,
      fullMailboxes,
      ports: ports.map((p) => ({ port: p.port, label: p.label, ok: p.error === null, error: p.error })),
      blacklists: ip ? await checkBlacklists(ip) : [],
    },
  };
}
