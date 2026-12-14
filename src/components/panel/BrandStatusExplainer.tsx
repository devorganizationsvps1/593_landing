import type { AlertSeverity } from "@prisma/client";
import { CheckCircle2, Info } from "lucide-react";
import type {
  ChannelStatus,
  ReasonTone,
  StatusReason,
  TenantStatus,
} from "@/lib/panel/status-reasons";

type OpenAlert = {
  id: string;
  severity: AlertSeverity;
  type: string;
  message: string | null;
};

const TONE: Record<
  ReasonTone,
  { label: string; dot: string; text: string }
> = {
  critical: {
    label: "Bakılmalı",
    dot: "bg-panel-critical",
    text: "text-panel-critical",
  },
  warn: {
    label: "Göz atın",
    dot: "bg-panel-warn",
    text: "text-panel-warn",
  },
  unknown: {
    label: "Bağlantı eksik",
    dot: "bg-panel-fg-muted",
    text: "text-panel-fg-secondary",
  },
};

const ALERT_TONE: Record<AlertSeverity, ReasonTone | null> = {
  critical: "critical",
  warn: "warn",
  unknown: "unknown",
  ok: null,
};

/**
 * Marka detayı — yalnız aksiyon gerektiren konuları listeler.
 * “Sorun yok” satırları gösterilmez (gürültü).
 */
export default function BrandStatusExplainer({
  status,
  openAlerts,
}: {
  status: TenantStatus;
  openAlerts: OpenAlert[];
}) {
  const channels: Array<{ key: string; label: string; s: ChannelStatus }> = [
    { key: "google", label: "Google Ads", s: status.google },
    { key: "meta", label: "Meta", s: status.meta },
    { key: "budget", label: "Bütçe", s: status.budget },
    { key: "ga4", label: "Web sitesi", s: status.ga4 },
    { key: "gtm", label: "GTM", s: status.gtm },
  ];

  const known = new Set(channels.flatMap((c) => c.s.reasons.map((r) => r.text)));
  const alertReasons: StatusReason[] = openAlerts
    .filter((a) => ALERT_TONE[a.severity] && a.message && !known.has(a.message))
    .map((a) => ({
      tone: ALERT_TONE[a.severity]!,
      text: a.message!,
      fix: "Aşağıdaki Uyarılar bölümünden sorumlu atayın veya çözüldü olarak işaretleyin.",
    }));

  const issueChannels = channels
    .map((c) => ({
      ...c,
      reasons: c.s.reasons.filter((r) => r.tone !== "unknown"),
      unknowns: c.s.reasons.filter((r) => r.tone === "unknown"),
    }))
    .filter((c) => c.reasons.length > 0);

  const actionableAlerts = alertReasons.filter((r) => r.tone !== "unknown");
  const allActionable = [
    ...issueChannels.flatMap((c) => c.reasons),
    ...actionableAlerts,
  ];

  if (allActionable.length === 0) {
    return (
      <section className="flex items-start gap-3 rounded-panel-lg border border-panel-border bg-panel-surface px-4 py-3.5 shadow-panel sm:px-5">
        <CheckCircle2
          className="mt-0.5 size-5 shrink-0 text-panel-ok"
          aria-hidden
        />
        <div>
          <h3 className="text-sm font-semibold text-panel-fg">Durum</h3>
          <p className="mt-0.5 text-sm text-panel-fg-secondary">
            Dikkat gerektiren bir konu yok.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-panel-lg border border-panel-border bg-panel-surface p-4 shadow-panel sm:p-5">
      <div className="flex items-start gap-3">
        <Info className="mt-0.5 size-5 shrink-0 text-panel-fg-muted" aria-hidden />
        <div>
          <h3 className="text-sm font-semibold text-panel-fg">Dikkat gerekenler</h3>
          <p className="mt-0.5 text-sm text-panel-fg-secondary">
            {allActionable.length} konu · yalnız bakılması gerekenler listeleniyor
          </p>
        </div>
      </div>

      <ul className="divide-y divide-panel-border rounded-panel-md border border-panel-border">
        {issueChannels.map(({ key, label, reasons }) => (
          <li key={key} className="grid gap-2 px-3 py-3 sm:grid-cols-[7rem_1fr]">
            <p className="text-xs font-semibold text-panel-fg">{label}</p>
            <ReasonList reasons={reasons} />
          </li>
        ))}
        {actionableAlerts.length > 0 ? (
          <li className="grid gap-2 px-3 py-3 sm:grid-cols-[7rem_1fr]">
            <p className="text-xs font-semibold text-panel-fg">
              <a href="#uyarilar" className="hover:underline">
                Açık uyarılar
              </a>
            </p>
            <ReasonList reasons={actionableAlerts} />
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function ReasonList({ reasons }: { reasons: StatusReason[] }) {
  return (
    <ul className="space-y-2.5">
      {reasons.map((r) => {
        const t = TONE[r.tone];
        return (
          <li key={r.text} className="flex gap-2">
            <span
              className={`mt-1.5 size-1.5 shrink-0 rounded-full ${t.dot}`}
              aria-hidden
            />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm text-panel-fg">
                {r.text}{" "}
                <span className={`whitespace-nowrap text-xs font-medium ${t.text}`}>
                  · {t.label}
                </span>
              </p>
              {r.fix ? (
                <p className="text-xs text-panel-fg-secondary">
                  <span className="font-medium text-panel-fg">Ne yapmalı:</span>{" "}
                  {r.fix}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
