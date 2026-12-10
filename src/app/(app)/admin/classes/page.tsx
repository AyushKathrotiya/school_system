import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listAssignments, listClasses } from "@/lib/services/classes";
import { listAccounts } from "@/lib/services/accounts";
import { getSchoolSetup } from "@/lib/services/school";
import {
  addAssignmentAction,
  createClassAction,
  deleteClassAction,
  removeAssignmentAction,
  updateClassAction,
} from "@/app/actions/office";
import { ActionForm } from "@/components/office/action-form";
import { OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Classes & teachers" };

export default function Page() {
  return (
    <OfficePage>
      <Classes />
    </OfficePage>
  );
}

async function Classes() {
  const me = await requireUser(["admin", "principal"]);
  const [classes, teachers, assignments, setup] = await Promise.all([
    listClasses(me),
    listAccounts(me, { role: "teacher" }),
    listAssignments(me),
    getSchoolSetup(me),
  ]);
  const activeTeachers = teachers.filter((t) => t.isActive);
  const teacherSelect = (name: string, value?: string | null, required = false) => (
    <select name={name} defaultValue={value ?? ""} required={required}>
      <option value="">{required ? "Choose teacher" : "— none —"}</option>
      {activeTeachers.map((t) => <option key={t.id} value={t.id}>{t.name}{t.title ? ` (${t.title})` : ""}</option>)}
    </select>
  );

  return (
    <>
      <h1>Classes & teachers <span className="muted text-base">· {setup.year.name}</span></h1>
      <table>
        <thead><tr><th>Class</th><th>Students</th><th>Class teacher / edit</th><th></th></tr></thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.id}>
              <td><Link href={`/admin/students?classId=${c.id}`}>{c.name}</Link></td>
              <td>{c.students}</td>
              <td>
                <ActionForm action={updateClassAction.bind(null, c.id)} submit="Save" className="flex flex-wrap items-end gap-1">
                  <input name="grade" defaultValue={c.grade} className="w-20" aria-label="Grade" />
                  <input name="section" defaultValue={c.section} className="w-12" aria-label="Division" />
                  {teacherSelect("classTeacherId", c.classTeacherId)}
                </ActionForm>
              </td>
              <td>
                {c.students === 0 && <ActionForm action={deleteClassAction.bind(null, c.id)} submit="Delete" danger confirm={`Delete class ${c.name}?`} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Add a class</h2>
      <ActionForm action={createClassAction} submit="Add class" className="flex flex-wrap items-end gap-2">
        <label>Grade / Std (e.g. Nursery, Jr. KG, 7)<input name="grade" required /></label>
        <label>Division<input name="section" required className="w-16" /></label>
        <label>Class teacher{teacherSelect("classTeacherId")}</label>
      </ActionForm>

      <h2>Subject teachers</h2>
      <p className="muted mb-1">Teachers can mark attendance for every class they are assigned to (or are class teacher of).</p>
      <table>
        <thead><tr><th>Class</th><th>Teacher</th><th>Subject</th><th>Starts at</th><th></th></tr></thead>
        <tbody>
          {assignments.map((a) => (
            <tr key={a.id}>
              <td>{a.className}</td><td>{a.teacherName}</td><td>{a.subject ?? "—"}</td><td>{a.startsAt ?? "—"}</td>
              <td><ActionForm action={removeAssignmentAction.bind(null, a.id)} submit="Remove" danger confirm={`Remove ${a.teacherName} from ${a.className}?`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ActionForm action={addAssignmentAction} submit="Assign" className="mt-2 flex flex-wrap items-end gap-2">
        <label>Teacher{teacherSelect("teacherId", null, true)}</label>
        <label>Class
          <select name="classId" required defaultValue="">
            <option value="" disabled>Choose</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Subject
          <select name="subjectId" defaultValue="">
            <option value="">—</option>
            {setup.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Starts at (optional)<input name="startsAt" type="time" /></label>
      </ActionForm>
    </>
  );
}
