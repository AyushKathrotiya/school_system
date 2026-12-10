import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/services/accounts";
import { createAccountAction } from "@/app/actions/office";
import { ActionForm } from "@/components/office/action-form";
import { fmtDateTime, OfficePage } from "@/components/office/office-page";
import type { Role } from "@/db/schema";

export const metadata = { title: "Accounts" };

type SP = Promise<{ role?: string; q?: string }>;
const ROLE_LABEL: Record<string, string> = { admin: "Office admin", principal: "Principal", teacher: "Teacher", parent: "Parent", student: "Student" };

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Accounts searchParams={searchParams} />
    </OfficePage>
  );
}

async function Accounts({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const sp = await searchParams;
  const role = (["admin", "principal", "teacher", "parent"] as const).find((r) => r === sp.role) as Role | undefined;
  const rows = await listAccounts(me, { role, q: sp.q, limit: 500 });
  return (
    <>
      <h1>Accounts & logins</h1>
      <p className="mb-3"><Link className="btn" href="/admin/accounts/slips">Print login slips</Link></p>

      <h2>Create a login</h2>
      <p className="muted mb-1">Parents are usually created when you add a student or import a class. Use this for teachers and office staff.</p>
      <ActionForm action={createAccountAction} submit="Create login" className="flex flex-wrap items-end gap-2">
        <label>Role
          <select name="role" defaultValue="teacher">
            <option value="teacher">Teacher</option>
            <option value="admin">Office admin</option>
            <option value="principal">Principal</option>
            <option value="parent">Parent</option>
          </select>
        </label>
        <label>Name<input name="name" required /></label>
        <label>Mobile (login)<input name="phone" inputMode="tel" /></label>
        <label>Email (optional)<input name="email" type="email" /></label>
        <label>Subject (teachers)<input name="title" /></label>
      </ActionForm>

      <h2>All logins</h2>
      <form method="get" className="mb-2">
        <label>Role
          <select name="role" defaultValue={role ?? ""}>
            <option value="">All</option>
            {Object.entries(ROLE_LABEL).filter(([k]) => k !== "student").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Search<input name="q" defaultValue={sp.q ?? ""} placeholder="name, mobile or email" /></label>
        <button className="btn">Filter</button>
      </form>
      <p className="muted mb-1">{rows.length} account(s)</p>
      <table>
        <thead><tr><th>Name</th><th>Role</th><th>Login id</th><th>Status</th><th>Last login</th></tr></thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id}>
              <td><Link href={`/admin/accounts/${u.id}`}>{u.name}</Link></td>
              <td>{ROLE_LABEL[u.role]}{u.title ? ` · ${u.title}` : ""}</td>
              <td>{u.phone ?? u.email}</td>
              <td>{!u.isActive ? "Deactivated" : !u.lastLoginAt ? "Never logged in" : u.mustChangePassword ? "Temporary password" : "Active"}</td>
              <td>{fmtDateTime(u.lastLoginAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
