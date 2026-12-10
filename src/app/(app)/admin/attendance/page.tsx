import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { getAttendanceHistory, getClassAttendance, REASONS, STATUSES, unmarkedClasses } from "@/lib/services/attendance-office";
import { ServiceError } from "@/lib/services/common";
import { saveOfficeAttendanceAction } from "@/app/actions/office";
import { todayIST } from "@/lib/dates";
import { ActionForm } from "@/components/office/action-form";
import { fmtDateTime, OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Attendance" };
type SP = Promise<{ classId?: string; date?: string }>;

const STATUS_LABEL = { present: "Present", absent: "Absent", late: "Late", leave: "Leave" } as const;
const REASON_LABEL = { sick: "Sick leave", informed: "Informed", not_informed: "Not informed" } as const;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Attendance searchParams={searchParams} />
    </OfficePage>
  );
}

async function Attendance({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const sp = await searchParams;
  const today = todayIST();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") && sp.date! <= today ? sp.date! : today;
  const classes = await listClasses(me);
  const classId = classes.some((c) => c.id === sp.classId) ? sp.classId! : null;

  let view: Awaited<ReturnType<typeof getClassAttendance>> | null = null;
  let error: string | null = null;
  if (classId) {
    try {
      view = await getClassAttendance(me, classId, date);
    } catch (e) {
      if (!(e instanceof ServiceError)) throw e;
      error = e.message;
    }
  }
  const [history, pending] = await Promise.all([
    view?.session ? getAttendanceHistory(me, view.session.id) : Promise.resolve([]),
    classId ? Promise.resolve([]) : unmarkedClasses(me, date),
  ]);

  return (
    <>
      <h1>Attendance</h1>
      <form method="get" className="mb-3">
        <label>Class
          <select name="classId" defaultValue={classId ?? ""}>
            <option value="">— choose —</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Date<input type="date" name="date" defaultValue={date} max={today} /></label>
        <button className="btn">Open</button>
      </form>
      {error && <p role="alert" className="text-danger">{error}</p>}

      {!classId && (
        <>
          <h2>Not marked on {date}</h2>
          {pending.length === 0 ? <p className="text-success">Every class is marked.</p> : (
            <ul className="list-disc pl-6">
              {pending.map((c) => <li key={c.id}><Link href={`/admin/attendance?classId=${c.id}&date=${date}`}>{c.name}</Link></li>)}
            </ul>
          )}
        </>
      )}

      {view && (
        <>
          <h2>
            Class {view.cls.name} · {date}
            {view.isPast && <span className="text-danger"> · past day (note required)</span>}
          </h2>
          {view.closed ? (
            <p className="muted">{view.closed.kind === "sunday" ? "Sunday: no attendance." : `Holiday: ${view.closed.name}.`}</p>
          ) : (
            <>
              <p className="muted mb-2">
                {view.session
                  ? `Marked by ${view.session.markedByName} at ${fmtDateTime(view.session.markedAt)}; last change ${fmtDateTime(view.session.updatedAt)}.`
                  : "Not marked yet. Everyone defaults to Present; change only the absent students."}
              </p>
              <ActionForm action={saveOfficeAttendanceAction.bind(null, view.cls.id, date)} submit={view.session ? "Save corrections" : "Save attendance"}>
                <table>
                  <thead><tr><th>Roll</th><th>Student</th><th>Status</th><th>Reason</th><th>Last note</th></tr></thead>
                  <tbody>
                    {view.rows.map((r) => (
                      <tr key={r.studentId}>
                        <td>{r.rollNo}</td>
                        <td>{r.name}</td>
                        <td>
                          <select name={`status:${r.studentId}`} defaultValue={r.status ?? "present"}>
                            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                          </select>
                        </td>
                        <td>
                          <select name={`reason:${r.studentId}`} defaultValue={r.reason ?? ""}>
                            <option value="">—</option>
                            {REASONS.map((x) => <option key={x} value={x}>{REASON_LABEL[x]}</option>)}
                          </select>
                        </td>
                        <td className="muted">{r.note ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <label className="mt-2">Note {view.isPast ? "(required for a past day)" : "(optional)"}
                  <input name="note" size={60} required={view.isPast} placeholder="e.g. Copied from paper register; teacher on leave" />
                </label>
                <label className="inline"><input type="checkbox" name="notify" defaultChecked /> Notify parents of students whose status changes</label>
              </ActionForm>
            </>
          )}

          <h2>Change history</h2>
          {history.length === 0 ? <p className="muted">No changes after the first marking.</p> : (
            <table>
              <thead><tr><th>When</th><th>Who</th><th>Student</th><th>Change</th><th>Note</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>{fmtDateTime(h.changedAt)}</td>
                    <td>{h.changedBy}</td>
                    <td>{h.rollNo}. {h.firstName} {h.lastName}</td>
                    <td>
                      {h.oldStatus !== h.newStatus && `${STATUS_LABEL[h.oldStatus!]} → ${STATUS_LABEL[h.newStatus]}`}
                      {h.oldReason !== h.newReason && ` reason: ${h.oldReason ? REASON_LABEL[h.oldReason] : "—"} → ${h.newReason ? REASON_LABEL[h.newReason] : "—"}`}
                    </td>
                    <td>{h.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  );
}
