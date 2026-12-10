import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listAccounts, listHelpRequests } from "@/lib/services/accounts";
import { createAccountAction, dismissHelpAction, issueCodeAction } from "@/app/actions/office";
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
  const [rows, help] = await Promise.all([listAccounts(me, { role, q: sp.q, limit: 500 }), listHelpRequests(me)]);
  return (
    <>
      <h1>Accounts & logins</h1>
      <p className="mb-3"><Link className="btn" href="/admin/accounts/slips">Print login slips</Link></p>

      <h2>Password help requests ({help.length})</h2>
      {help.length === 0 ? (
        <p className="muted mb-3">Nobody is waiting. When someone taps &ldquo;Forgot password?&rdquo; on the login screen, they appear here.</p>
      ) : (
        <>
          <p className="muted mb-1">Call the person on their registered mobile to check it is really them, then give a setup code (or send it on WhatsApp to that number).</p>
          <table className="mb-3">
            <thead><tr><th>Asked at</th><th>Name</th><th>Login id</th><th></th></tr></thead>
            <tbody>
              {help.map((h) => (
                <tr key={h.id}>
                  <td>{fmtDateTime(h.createdAt)}</td>
                  <td><Link href={`/admin/accounts/${h.userId}`}>{h.name}</Link> <span className="muted">({ROLE_LABEL[h.role]})</span></td>
                  <td>{h.phone ?? h.email}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <ActionForm action={issueCodeAction.bind(null, h.userId)} submit="Give setup code" />
                      <ActionForm action={dismissHelpAction.bind(null, h.id)} submit="Dismiss" confirm="Dismiss this request without giving a code?" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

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
              <td>{!u.isActive ? "Deactivated" : !u.passwordSetAt ? "Not set up yet" : !u.lastLoginAt ? "Never logged in" : "Active"}</td>
              <td>{fmtDateTime(u.lastLoginAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
