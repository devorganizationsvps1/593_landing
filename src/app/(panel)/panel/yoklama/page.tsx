import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AttendanceDayNav, AttendanceParticipants } from "@/components/panel/attendance/AttendanceControls";
import { DataTable } from "@/components/panel/ds/DataTable";
import { EmptyState } from "@/components/panel/ds/EmptyState";
import { PersonAvatar } from "@/components/panel/ds/ListboxVisuals";
import { SectionCard } from "@/components/panel/ds/SectionCard";
import { getIstanbulTodayYmd } from "@/lib/date/now";
import { formatYmdTr, isValidYmd } from "@/lib/date/tr";
import { formatClock, formatElapsed } from "@/lib/panel/attendance/format";
import { ATTENDANCE, isAttendanceDay } from "@/lib/panel/attendance/plan";
import {
  loadAttendanceDay,
  loadAttendanceSummary,
  type AttendanceCell,
} from "@/lib/panel/attendance/report";
import { listAttendanceStaff } from "@/lib/panel/attendance/service";
import { isStaffRole } from "@/lib/panel/host";
import { normalizePhone } from "@/lib/panel/notify";
import { can } from "@/lib/panel/permissions";

export const dynamic = "force-dynamic";

const RANGES = [7, 30, 90];

/** Yoklama raporu — yalnızca admin. */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ gun?: string; aralik?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isStaffRole(session.user.role)) redirect("/");

  const h = await headers();
  if (h.get("x-panel-mode") !== "staff") {
    redirect("/login?error=AccessDenied");
  }
  if (!can(session.user.role, "attendance.manage")) redirect("/brands");

  const [sp, today] = await Promise.all([searchParams, getIstanbulTodayYmd()]);
  const day = sp.gun && isValidYmd(sp.gun) && sp.gun < today ? sp.gun : today;
  const days = RANGES.find((r) => String(r) === sp.aralik) ?? 30;

  const [report, summary, staff] = await Promise.all([
    loadAttendanceDay(day, today),
    loadAttendanceSummary(today, days),
    listAttendanceStaff(),
  ]);

  return (
    <>
      <SectionCard
        title={`Yoklama, ${formatYmdTr(day)}`}
        description={`Hafta içi ${ATTENDANCE.start}–${ATTENDANCE.end} arasında her kişiye kendi rastgele saatlerinde ${ATTENDANCE.count} kez açılır. Onay süresi ${ATTENDANCE.responseMin} dakikadır; ${ATTENDANCE.notifyAfterMin} dakikada onaylamayana WhatsApp gider.`}
        actions={
          <AttendanceDayNav
            day={day}
            today={today}
            days={days}
            showTest={process.env.NODE_ENV !== "production"}
          />
        }
      >
        {report.prompts.length === 0 || report.rows.length === 0 ? (
          <EmptyState
            title={report.prompts.length === 0 ? "Bu gün için yoklama yok" : "Yoklama listesi boş"}
            description={
              report.prompts.length > 0
                ? "Aşağıdaki yoklama listesinden en az bir kişi seçin."
                : isAttendanceDay(day)
                  ? "O günün saatleri sabah 08:30'da belirlenir."
                  : "Hafta sonu ve resmî tatillerde yoklama yapılmaz."
            }
          />
        ) : (
          <DataTable
            headers={[
              "Kişi",
              ...report.prompts.map((p) => ({ key: p.id, label: `${p.seq}. yoklama` })),
            ]}
          >
            {report.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <PersonName {...r} />
                </td>
                {r.cells.map((c, i) => (
                  <td key={report.prompts[i].id} className="whitespace-nowrap tabular-nums">
                    <Cell cell={c} />
                  </td>
                ))}
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>

      <SectionCard
        title="Kişi bazında özet"
        description="Ortalama süre yalnızca onaylanan yoklamalardan hesaplanır."
        actions={
          <nav aria-label="Özet aralığı" className="flex gap-1">
            {RANGES.map((r) => (
              <Link
                key={r}
                href={`/yoklama?gun=${day}&aralik=${r}`}
                scroll={false}
                aria-current={r === days ? "true" : undefined}
                className={`rounded-md px-3 py-2 text-sm font-medium ${
                  r === days ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                Son {r} gün
              </Link>
            ))}
          </nav>
        }
      >
        {summary.length === 0 ? (
          <EmptyState title="Henüz sonuçlanan yoklama yok" description="İlk yoklama tamamlanınca burada görünür." />
        ) : (
          <DataTable
            headers={["Kişi", "Yoklama", "Onayladı", "Kaçırdı", "Ortalama süre"]}
            numericCols={[1, 2, 3, 4]}
          >
            {summary.map((s) => (
              <tr key={s.id}>
                <td>
                  <PersonName {...s} />
                </td>
                <td className="num">{s.total}</td>
                <td className="num">{s.acked}</td>
                <td className="num">
                  <span className={s.missed > 0 ? "font-semibold text-panel-critical" : undefined}>{s.missed}</span>
                </td>
                <td className="num">{s.avgSeconds === null ? "—" : formatElapsed(s.avgSeconds)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>

      <SectionCard
        title="Yoklama listesi"
        description="İşaretli kişilere pencere ve WhatsApp bildirimi gider. Değişiklik bir sonraki yoklamada geçerli olur."
      >
        <AttendanceParticipants
          staff={staff.map((s) => ({
            id: s.id,
            name: s.name,
            avatarUrl: s.avatarUrl,
            included: s.included,
            hasPhone: normalizePhone(s.phone) !== null,
          }))}
        />
      </SectionCard>
    </>
  );
}

function PersonName({ id, name, avatarUrl }: { id: string; name: string; avatarUrl: string | null }) {
  return (
    <span className="flex items-center gap-3 whitespace-nowrap font-medium">
      <PersonAvatar id={id} name={name} avatarUrl={avatarUrl} />
      {name}
    </span>
  );
}

function Cell({ cell }: { cell: AttendanceCell }) {
  if (cell.state === "acked") {
    return (
      <>
        <span className="font-medium">{formatElapsed(cell.seconds)}</span>
        <span className="ml-2 text-xs text-panel-fg-secondary">
          {formatClock(cell.openedAt)} açıldı
        </span>
      </>
    );
  }
  if (cell.state === "missed" || cell.state === "pending") {
    return (
      <>
        {cell.state === "missed" ? (
          <span className="font-semibold text-panel-critical">Onaylamadı</span>
        ) : (
          <span className="text-panel-warn">Bekleniyor</span>
        )}
        <span className="ml-2 text-xs text-panel-fg-secondary">{formatClock(cell.openedAt)}</span>
      </>
    );
  }
  if (cell.state === "waiting") return <span className="text-panel-fg-muted">Sırada</span>;
  if (cell.state === "skipped") return <span className="text-panel-fg-muted">Açılmadı</span>;
  return <span className="text-panel-fg-muted">—</span>;
}
