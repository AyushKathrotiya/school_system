import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listStudents } from "@/lib/services/students";
import { listClasses } from "@/lib/services/classes";
import { getSchoolSetup } from "@/lib/services/school";
import { OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Students" };

type SP = Promise<{ classId?: string; houseId?: string; q?: string; status?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Students searchParams={searchParams} />
    </OfficePage>
  );
}

async function Students({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const sp = await searchParams;
  const status = sp.status === "left" || sp.status === "all" ? sp.status : "active";
  const [rows, classes, setup] = await Promise.all([
    listStudents(me, { classId: sp.classId || undefined, houseId: sp.houseId || undefined, q: sp.q, status }),
    listClasses(me),
    getSchoolSetup(me),
  ]);
  return (
    <>
      <h1>Students</h1>
      <p className="mb-3">
        <Link className="btn" href="/admin/students/new">+ Add student</Link>{" "}
        <Link className="btn btn-light" href="/admin/import">Import from Excel / CSV</Link>
      </p>
      <form className="mb-3" method="get">
        <label>
          Class
          <select name="classId" defaultValue={sp.classId ?? ""}>
            <option value="">All classes</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          House
          <select name="houseId" defaultValue={sp.houseId ?? ""}>
            <option value="">All houses</option>
            {setup.houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={status}>
            <option value="active">Studying</option>
            <option value="left">Left</option>
            <option value="all">All</option>
          </select>
        </label>
        <label>
          Search (name, roll, admission no.)
          <input name="q" defaultValue={sp.q ?? ""} />
        </label>
        <button className="btn">Filter</button>
      </form>
      <p className="muted mb-1">{rows.length} student(s){rows.length === 1000 ? " (first 1000 shown)" : ""}</p>
      <table>
        <thead>
          <tr><th>Class</th><th>Roll</th><th>Name</th><th>Admission no.</th><th>House</th><th>Status</th></tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <td>{s.className}</td>
              <td>{s.rollNo}</td>
              <td><Link href={`/admin/students/${s.id}`}>{s.name}</Link></td>
              <td>{s.admissionNo}</td>
              <td>{s.house ?? "—"}</td>
              <td>{s.status === "left" ? "Left" : "Studying"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
