import { MAIL_QUEUE_CRITICAL, MAIL_QUEUE_WARN } from "@/lib/servers/config";
import type { MailStatus } from "@/lib/servers/types";
import { Status, fmtDateTime, pct, type Tone } from "./ui";

const STATE: Record<string, { tone: Tone; label: string }> = {
  running: { tone: "ok", label: "Çalışıyor" },
  restarting: { tone: "critical", label: "Yeniden başlıyor" },
  exited: { tone: "critical", label: "Durdu" },
  dead: { tone: "critical", label: "Durdu" },
  paused: { tone: "warn", label: "Duraklatıldı" },
};

const H3 = "text-[15px] font-semibold text-panel-fg";
const ROW = "flex items-center justify-between gap-4 px-5 py-2.5 text-[13px]";

function hours(sec: number | null): string {
  if (sec == null) return "";
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} dk`;
  return sec < 172_800 ? `${Math.round(sec / 3600)} saat` : `${Math.round(sec / 86_400)} gün`;
}

/** Posta sunucusu (Mailcow) sekmesi: kuyruk, portlar, kara liste, servisler, dolu kutular. */
export default function MailPanel({ mail }: { mail: MailStatus | null }) {
  if (!mail) {
    return (
      <p className="border-t border-panel-border px-5 py-8 text-[13px] text-panel-fg-secondary">
        Posta durumu okunamadı. Mailcow API anahtarını ve IP izin listesini kontrol edip &quot;Şimdi yenile&quot;ye bas.
      </p>
    );
  }
  const q = mail.queue;
  const queueTone: Tone = !q ? "unknown" : q.total >= MAIL_QUEUE_CRITICAL ? "critical" : q.total >= MAIL_QUEUE_WARN ? "warn" : "ok";
  const stopped = mail.containers.filter((c) => c.state !== "running");

  return (
    <div className="border-t border-panel-border">
      <dl className="grid grid-cols-2 divide-panel-border border-b border-panel-border lg:grid-cols-4 lg:divide-x">
        <div className="px-5 py-3">
          <dt className="text-[13px] text-panel-fg-secondary">Posta kuyruğu</dt>
          <dd className="mt-0.5">
            <Status tone={queueTone}>{q ? `${q.total} ileti` : "Okunamadı"}</Status>
          </dd>
          {q && q.total > 0 ? (
            <dd className="text-[12px] text-panel-fg-secondary">
              {q.deferred} ertelenmiş{q.oldestSec != null ? `, en eskisi ${hours(q.oldestSec)}` : ""}
            </dd>
          ) : null}
        </div>
        <div className="px-5 py-3">
          <dt className="text-[13px] text-panel-fg-secondary">Posta kutuları</dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums text-panel-fg">{mail.mailboxes ?? "—"}</dd>
          {mail.domains ? <dd className="text-[12px] text-panel-fg-secondary">{mail.domains.length} alan adı</dd> : null}
        </div>
        <div className="px-5 py-3">
          <dt className="text-[13px] text-panel-fg-secondary">Posta diski</dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums text-panel-fg">{pct(mail.vmail?.pct)}</dd>
          {mail.vmail ? (
            <dd className="text-[12px] tabular-nums text-panel-fg-secondary">
              {mail.vmail.usedGb != null ? `${mail.vmail.usedGb.toFixed(0)} / ` : ""}
              {mail.vmail.totalGb.toFixed(0)} GB
            </dd>
          ) : null}
        </div>
        <div className="px-5 py-3">
          <dt className="text-[13px] text-panel-fg-secondary">Servisler</dt>
          <dd className="mt-0.5">
            <Status tone={stopped.length ? "critical" : mail.containers.length ? "ok" : "unknown"}>
              {stopped.length ? `${stopped.length} servis çalışmıyor` : `${mail.containers.length} servis çalışıyor`}
            </Status>
          </dd>
        </div>
      </dl>

      <div className="grid lg:grid-cols-2 lg:divide-x lg:divide-panel-border">
        <section>
          <h3 className={`${H3} px-5 pt-4 pb-2`}>Posta portları</h3>
          <ul className="divide-y divide-panel-border">
            {mail.ports.map((p) => (
              <li key={p.port} className={ROW}>
                <span className="text-panel-fg">
                  <span className="font-semibold tabular-nums">{p.port}</span>
                  <span className="text-panel-fg-secondary">, {p.label}</span>
                </span>
                <Status tone={p.ok ? "ok" : "critical"}>{p.ok ? "Açık" : `Yanıt yok${p.error ? ` (${p.error})` : ""}`}</Status>
              </li>
            ))}
          </ul>
          <p className="px-5 py-2 text-[12px] text-panel-fg-secondary">
            Panelin sunucusundan denenir. 25 numaralı port çoğu sağlayıcıda dışa kapalı olduğu için kontrol edilmez.
          </p>
        </section>
        <section className="border-t border-panel-border lg:border-t-0">
          <h3 className={`${H3} px-5 pt-4 pb-2`}>Kara listeler{mail.ip ? <span className="ml-2 text-[13px] font-normal tabular-nums text-panel-fg-secondary">{mail.ip}</span> : null}</h3>
          {mail.blacklists.length === 0 ? (
            <p className="px-5 py-2.5 text-[13px] text-panel-fg-secondary">Sunucu IP&apos;si çözülemediği için kontrol edilemedi.</p>
          ) : (
            <ul className="divide-y divide-panel-border">
              {mail.blacklists.map((b) => (
                <li key={b.zone} className={ROW}>
                  <span className="text-panel-fg">{b.zone}</span>
                  <Status tone={b.listed === true ? "critical" : b.listed === false ? "ok" : "unknown"}>
                    {b.listed === true ? "Listede" : b.listed === false ? "Temiz" : "Yanıt vermedi"}
                  </Status>
                </li>
              ))}
            </ul>
          )}
          <p className="px-5 py-2 text-[12px] text-panel-fg-secondary">Saatte bir sorgulanır.</p>
        </section>
      </div>

      <section className="border-t border-panel-border">
        <h3 className={`${H3} px-5 pt-4 pb-2`}>Alan adları</h3>
        {!mail.domains ? (
          <p className="px-5 pb-4 text-[13px] text-panel-fg-secondary">Alan adları okunamadı.</p>
        ) : mail.domains.length === 0 ? (
          <p className="px-5 pb-4 text-[13px] text-panel-fg-secondary">Mailcow&apos;da tanımlı alan adı yok.</p>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-y border-panel-border text-left text-[12px] text-panel-fg-secondary">
                <th className="py-2 pl-5 pr-4 font-medium">Alan adı</th>
                <th className="py-2 pr-4 text-right font-medium">Posta kutusu</th>
                <th className="py-2 pr-4 text-right font-medium">Takma ad</th>
                <th className="py-2 pr-4 text-right font-medium">Kullanılan alan</th>
                <th className="w-28 py-2 pr-5 text-right font-medium">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-panel-border">
              {mail.domains.map((d) => (
                <tr key={d.name}>
                  <td className="py-2.5 pl-5 pr-4 font-semibold text-panel-fg">{d.name}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums text-panel-fg">{d.mailboxes}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums text-panel-fg-secondary">{d.aliases}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums text-panel-fg-secondary">
                    {d.usedGb >= 0.1 ? `${d.usedGb.toFixed(1)} GB` : `${Math.round(d.usedGb * 1024)} MB`}
                  </td>
                  <td className="py-2.5 pr-5 text-right">
                    <Status tone={d.active ? "ok" : "unknown"}>{d.active ? "Etkin" : "Kapalı"}</Status>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="border-t border-panel-border">
        <h3 className={`${H3} px-5 pt-4 pb-2`}>Servisler</h3>
        <ul className="grid gap-x-6 px-5 pb-4 sm:grid-cols-2 xl:grid-cols-3">
          {mail.containers.map((c) => {
            const s = STATE[c.state] ?? { tone: "unknown" as Tone, label: c.state };
            return (
              <li key={c.name} className="flex items-center justify-between gap-3 border-b border-panel-border py-2 text-[13px]">
                <span className="truncate text-panel-fg" title={c.startedAt ? `Başladı: ${fmtDateTime(c.startedAt)}` : undefined}>
                  {c.name}
                </span>
                <Status tone={s.tone}>{s.label}</Status>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border-t border-panel-border">
        <h3 className={`${H3} px-5 pt-4 pb-2`}>Kotası dolmak üzere olan kutular</h3>
        {mail.fullMailboxes.length === 0 ? (
          <p className="px-5 pb-4 text-[13px] text-panel-fg-secondary">Kotasının %90&apos;ını aşan posta kutusu yok.</p>
        ) : (
          <table className="w-full text-[13px]">
            <tbody className="divide-y divide-panel-border border-t border-panel-border">
              {mail.fullMailboxes.map((b) => (
                <tr key={b.user}>
                  <td className="py-2.5 pl-5 pr-4 text-panel-fg">{b.user}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums text-panel-fg-secondary">
                    {b.usedGb.toFixed(1)} / {b.quotaGb.toFixed(1)} GB
                  </td>
                  <td className="w-24 py-2.5 pr-5 text-right">
                    <Status tone={b.pct >= 98 ? "critical" : "warn"}>{pct(b.pct)}</Status>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
