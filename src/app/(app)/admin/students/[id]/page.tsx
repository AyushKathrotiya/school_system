import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getStudent } from "@/lib/services/students";
import { listClasses } from "@/lib/services/classes";
import { getSchoolSetup } from "@/lib/services/school";
import { listAuditLog } from "@/lib/services/audit";
import {
  linkGuardianAction,
  setPrimaryGuardianAction,
  setStudentStatusAction,
  unlinkGuardianAction,
  updateStudentAction,
} from "@/app/actions/office";
import { ActionForm } from "@/components/office/action-form";
import { fmtDateTime, OfficePage } from "@/components/office/office-page";
import { StudentFields } from "@/components/office/student-fields";

export const metadata = { title: "Student" };

type P = Promise<{ id: string }>;
type SP = Promise<{ created?: string }>;

export default function Page({ params, searchParams }: { params: P; searchParams: SP }) {
  return (
    <OfficePage>
      <Student params={params} searchParams={searchParams} />
    </OfficePage>
  );
}

async function Student({ params, searchParams }: { params: P; searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  const { created } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [s, classes, setup, history] = await Promise.all([getStudent(me, id), listClasses(me), getSchoolSetup(me), listAuditLog(me, { entityId: id, limit: 30 })]);
  if (!s) notFound();

  return (
    <>
      <p><Link href={`/admin/students?classId=${s.classId}`}>← {s.className} students</Link></p>
      <h1>{s.name} <span className="muted text-base">· {s.className} · Roll {s.rollNo}{s.status === "left" ? " · LEFT" : ""}</span></h1>
      {created && <p role="status" className="mb-2 text-success">Student added. New parent logins need a login slip (Accounts → Login slips).</p>}

      <ActionForm action={updateStudentAction.bind(null, s.id)} submit="Save changes">
        <StudentFields classes={classes} houses={setup.houses} d={s} />
      </ActionForm>

      <h2>Parents / guardians</h2>
      <table>
        <thead><tr><th>Name</th><th>Relation</th><th>Mobile (login)</th><th>Logged in</th><th>Primary</th><th></th></tr></thead>
        <tbody>
          {s.guardians.map((g) => (
            <tr key={g.userId}>
              <td><Link href={`/admin/accounts/${g.userId}`}>{g.name}</Link>{!g.isActive && " (deactivated)"}</td>
              <td>{g.relation}</td>
              <td>{g.phone}</td>
              <td>{g.lastLoginAt ? fmtDateTime(g.lastLoginAt) : "Never"}</td>
              <td>
                {g.isPrimary ? "Yes" : (
                  <ActionForm action={setPrimaryGuardianAction.bind(null, s.id, g.userId)} submit="Make primary" className="inline" />
                )}
              </td>
              <td>
                <ActionForm action={unlinkGuardianAction.bind(null, s.id, g.userId)} submit="Unlink" danger confirm={`Unlink ${g.name} from ${s.name}? They will stop getting alerts for this child.`} className="inline" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ActionForm action={linkGuardianAction.bind(null, s.id)} submit="Add / link parent" className="mt-2">
        <label>Relation
          <select name="relation" defaultValue="mother">
            <option value="father">Father</option>
            <option value="mother">Mother</option>
            <option value="guardian">Guardian</option>
          </select>
        </label>
        <label>Name<input name="name" required /></label>
        <label>Mobile<input name="phone" required inputMode="tel" /></label>
        <label>Language
          <select name="language" defaultValue="en">
            <option value="en">English</option><option value="hi">हिंदी</option><option value="gu">ગુજરાતી</option>
          </select>
        </label>
      </ActionForm>

      <h2>Status</h2>
      {s.status === "active" ? (
        <ActionForm action={setStudentStatusAction.bind(null, s.id, "left")} submit="Mark as left school" danger confirm={`Mark ${s.name} as having left? Attendance history is kept.`} />
      ) : (
        <ActionForm action={setStudentStatusAction.bind(null, s.id, "active")} submit="Re-admit" />
      )}

      <h2>Change log</h2>
      <table>
        <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
        <tbody>
          {history.map((h) => (
            <tr key={h.id}><td>{fmtDateTime(h.createdAt)}</td><td>{h.actor ?? "System"}</td><td>{h.action}{h.data ? ` ${JSON.stringify(h.data)}` : ""}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
