import { requireUser } from "@/lib/auth/session";
import { listAuditLog } from "@/lib/services/audit";
import { fmtDateTime, OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Audit log" };
type SP = Promise<{ action?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Audit searchParams={searchParams} />
    </OfficePage>
  );
}

async function Audit({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const { action } = await searchParams;
  const rows = await listAuditLog(me, { action, limit: 300 });
  return (
    <>
      <h1>Audit log</h1>
      <form method="get" className="mb-2">
        <label>Type
          <select name="action" defaultValue={action ?? ""}>
            <option value="">Everything</option>
            <option value="auth">Logins</option>
            <option value="account">Accounts</option>
            <option value="student">Students</option>
            <option value="guardian">Parents linked/unlinked</option>
            <option value="class">Classes</option>
            <option value="attendance">Attendance (office)</option>
            <option value="import">Imports</option>
            <option value="school">Settings</option>
          </select>
        </label>
        <button className="btn">Filter</button>
      </form>
      <p className="muted mb-1">Latest {rows.length} entries. Attendance edits by teachers are in each class-day&apos;s change history.</p>
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</td>
              <td>{r.actor ?? "System"}</td>
              <td>{r.action}</td>
              <td className="break-all text-xs">{r.data ? JSON.stringify(r.data) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
