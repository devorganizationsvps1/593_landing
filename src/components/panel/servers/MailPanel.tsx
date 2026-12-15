import { ChevronRight } from "lucide-react";
import { MAIL_QUEUE_CRITICAL, MAIL_QUEUE_WARN } from "@/lib/servers/config";
import type { MailStatus } from "@/lib/servers/types";
import { Status, TONE_DOT, pct, type Tone } from "./ui";

const STATE_LABEL: Record<string, string> = {
  running: "Çalışıyor",
  restarting: "Yeniden başlıyor",
  exited: "Durdu",
  dead: "Durdu",
  paused: "Duraklatıldı",
};

/** Disk göstergesiyle aynı renk: çubuklar da disk kullanımını anlatır. */
const DISK_COLOR = "#0F766E";

function ago(sec: number | null): string {
  if (sec == null) return "";
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} dk`;
  return sec < 172_800 ? `${Math.round(sec / 3600)} saat` : `${Math.round(sec / 86_400)} gün`;
}

const nf = (v: number, d: number) => v.toLocaleString("tr-TR", { maximumFractionDigits: d });
const size = (gb: number) => (gb >= 1 ? `${nf(gb, 1)} GB` : `${nf(gb * 1024, 0)} MB`);

type Problem = { key: string; tone: "warn" | "critical"; title: string; detail: string };

/**
 * Posta sunucusu (Mailcow) sekmesi. Üstte tek satırlık durum: her şey
 * yolundaysa bir cümle, değilse yalnızca sorunlu kalemler. Satıra tıklanınca
 * tek tek kontroller açılır. Asıl içerik alan adlarıdır; çubuk, alan adının
 * en çok yer kaplayana göre disk payını gösterir.
 */
export default function MailPanel({ mail }: { mail: MailStatus | null }) {
  if (!mail) {
    return (
      <p className="border-t border-panel-border px-5 py-8 text-[13px] text-panel-fg-secondary">
        Posta durumu okunamadı. Mailcow API anahtarını ve IP izin listesini kontrol edip &quot;Şimdi yenile&quot;ye bas.
      </p>
    );
  }

  const q = mail.queue;
  const closedPorts = mail.ports.filter((p) => !p.ok);
  const listed = mail.blacklists.filter((b) => b.listed === true);
  const stopped = mail.containers.filter((c) => c.state !== "running");

  const problems: Problem[] = [
    ...(q && q.total >= MAIL_QUEUE_WARN
      ? [
          {
            key: "queue",
            tone: q.total >= MAIL_QUEUE_CRITICAL ? ("critical" as const) : ("warn" as const),
            title: `Kuyrukta ${q.total} ileti bekliyor`,
            detail: `${q.deferred} ertelenmiş${q.oldestSec != null ? `, en eskisi ${ago(q.oldestSec)} önce geldi` : ""}`,
          },
        ]
      : []),
    ...closedPorts.map((p) => ({
      key: `p${p.port}`,
      tone: "critical" as const,
      title: `${p.port} portu yanıt vermiyor`,
      detail: `${p.label}${p.error ? `, ${p.error}` : ""}`,
    })),
    ...listed.map((b) => ({
      key: `b${b.zone}`,
      tone: "critical" as const,
      title: `Sunucu kara listede: ${b.zone}`,
      detail: "Giden postalar reddedilebilir veya spam klasörüne düşebilir.",
    })),
    ...stopped.map((c) => ({
      key: `c${c.name}`,
      tone: "critical" as const,
      title: `${c.name} servisi çalışmıyor`,
      detail: STATE_LABEL[c.state] ?? c.state,
    })),
  ];
  const tone: Tone = problems.some((p) => p.tone === "critical") ? "critical" : problems.length ? "warn" : "ok";

  const okParts = [
    q ? (q.total === 0 ? "kuyruk boş" : `kuyrukta ${q.total} ileti`) : null,
    `${mail.ports.length} port açık`,
    mail.blacklists.some((b) => b.listed === false) ? "kara listelerde yok" : null,
    `${mail.containers.length} servis çalışıyor`,
  ].filter(Boolean);
  const okLine = okParts.join(", ");

  const domains = mail.domains ? [...mail.domains].sort((a, b) => b.usedGb - a.usedGb) : null;
  const maxUsed = Math.max(0, ...(domains ?? []).map((d) => d.usedGb));

  return (
    <div className="border-t border-panel-border">
      {/* Durum: tek satır; tıklanınca tek tek kontroller */}
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-panel-fg">
              {problems.length === 0
                ? "Posta sistemi sorunsuz çalışıyor"
                : problems.length === 1
                  ? problems[0].title
                  : `Posta sisteminde ${problems.length} sorun var`}
            </span>
            {problems.length <= 1 ? (
              <span className="block text-[13px] text-panel-fg-secondary">
                {problems.length === 1 ? problems[0].detail : `${okLine.charAt(0).toLocaleUpperCase("tr-TR")}${okLine.slice(1)}.`}
              </span>
            ) : (
              <span className="mt-1.5 block space-y-1 text-[13px]">
                {problems.map((p) => (
                  <span key={p.key} className="block">
                    <span className="font-semibold text-panel-fg">{p.title}</span>
                    <span className="ml-2 text-panel-fg-secondary">{p.detail}</span>
                  </span>
                ))}
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1 pt-0.5 text-[13px] font-semibold text-panel-fg-secondary group-hover:text-panel-fg">
            Kontroller
            <ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          </span>
        </summary>

        <div className="grid gap-x-10 gap-y-5 border-t border-panel-border bg-panel-surface-muted px-5 py-4 text-[13px] md:grid-cols-3">
          <div>
            <h4 className="font-semibold text-panel-fg">Portlar</h4>
            <ul className="mt-1">
              {mail.ports.map((p) => (
                <li key={p.port} className="flex items-center justify-between gap-3 py-1">
                  <span className="truncate text-panel-fg-secondary">
                    <span className="tabular-nums text-panel-fg">{p.port}</span> {p.label}
                  </span>
                  <Status tone={p.ok ? "ok" : "critical"}>{p.ok ? "Açık" : "Kapalı"}</Status>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[12px] text-panel-fg-secondary">25 numaralı port kontrol edilmez.</p>
          </div>
          <div>
            <h4 className="font-semibold text-panel-fg">
              Kara listeler
              {mail.ip ? <span className="ml-2 font-normal tabular-nums text-panel-fg-secondary">{mail.ip}</span> : null}
            </h4>
            <ul className="mt-1">
              {mail.blacklists.map((b) => (
                <li key={b.zone} className="flex items-center justify-between gap-3 py-1">
                  <span className="truncate text-panel-fg-secondary">{b.zone}</span>
                  <Status tone={b.listed === true ? "critical" : b.listed === false ? "ok" : "unknown"}>
                    {b.listed === true ? "Listede" : b.listed === false ? "Temiz" : "Yanıt vermedi"}
                  </Status>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[12px] text-panel-fg-secondary">Saatte bir sorgulanır.</p>
          </div>
          <div>
            <h4 className="font-semibold text-panel-fg">Servisler</h4>
            <p className="mt-1 leading-6 text-panel-fg-secondary">
              {mail.containers.map((c, i) => (
                <span key={c.name} className={c.state === "running" ? "" : "font-semibold text-panel-critical"}>
                  {c.name}
                  {c.state === "running" ? "" : ` (${STATE_LABEL[c.state] ?? c.state})`}
                  {i < mail.containers.length - 1 ? ", " : ""}
                </span>
              ))}
            </p>
          </div>
        </div>
      </details>

      {/* Alan adları */}
      <section className="border-t border-panel-border">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-3">
          <h3 className="text-[15px] font-semibold text-panel-fg">Alan adları</h3>
          {domains?.length ? (
            <p className="text-[13px] tabular-nums text-panel-fg-secondary">
              {domains.length} alan adı{mail.mailboxes != null ? `, ${mail.mailboxes} posta kutusu` : ""}
              {mail.vmail?.usedGb != null ? `, toplam ${size(mail.vmail.usedGb)}` : ""}
            </p>
          ) : null}
        </div>
        {!domains ? (
          <p className="px-5 pb-5 text-[13px] text-panel-fg-secondary">Alan adları okunamadı. &quot;Şimdi yenile&quot;ye bas.</p>
        ) : domains.length === 0 ? (
          <p className="px-5 pb-5 text-[13px] text-panel-fg-secondary">Mailcow&apos;da henüz alan adı yok. Eklediğinde burada görünür.</p>
        ) : (
          <ul className="pb-2">
            {domains.map((d) => (
              <li
                key={d.name}
                className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 px-5 py-2.5 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(8rem,18rem)_5rem] ${
                  d.active ? "" : "opacity-55"
                }`}
              >
                <span className="truncate text-[14px] font-semibold text-panel-fg">
                  {d.name}
                  {d.active ? null : <span className="ml-2 text-[12px] font-normal text-panel-fg-secondary">kapalı</span>}
                </span>
                <span className="text-right text-[13px] tabular-nums text-panel-fg-secondary">
                  {d.mailboxes} kutu<span className="sm:hidden">, {size(d.usedGb)}</span>
                </span>
                <span
                  className="col-span-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 sm:col-span-1"
                  aria-hidden
                >
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${maxUsed > 0 ? Math.max(1, (d.usedGb / maxUsed) * 100) : 0}%`, backgroundColor: DISK_COLOR }}
                  />
                </span>
                <span className="hidden text-right text-[13px] tabular-nums text-panel-fg sm:block">
                  {size(d.usedGb)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Yalnızca dolmak üzere kutu varsa */}
      {mail.fullMailboxes.length ? (
        <section className="border-t border-panel-border">
          <h3 className="px-5 pt-5 pb-3 text-[15px] font-semibold text-panel-fg">Kotası dolmak üzere olan kutular</h3>
          <ul className="pb-2">
            {mail.fullMailboxes.map((b) => (
              <li key={b.user} className="flex items-center justify-between gap-4 px-5 py-2 text-[13px]">
                <span className="truncate text-panel-fg">{b.user}</span>
                <span className="flex shrink-0 items-center gap-4">
                  <span className="tabular-nums text-panel-fg-secondary">
                    {size(b.usedGb)} / {size(b.quotaGb)}
                  </span>
                  <Status tone={b.pct >= 98 ? "critical" : "warn"}>{pct(b.pct)}</Status>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
