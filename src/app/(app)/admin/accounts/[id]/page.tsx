import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/services/accounts";
import { ServiceError } from "@/lib/services/common";
import { forceLogoutAction, issueCodeAction, setActiveAction, updateAccountAction } from "@/app/actions/office";
import { ActionForm } from "@/components/office/action-form";
import { fmtDateTime, OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Account" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <OfficePage>
      <Account params={params} />
    </OfficePage>
  );
}

async function Account({ params }: { params: P }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const u = await getAccount(me, id).catch((e) => {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  });
  const loginId = u.phone ?? u.email ?? "";
  return (
    <>
      <p><Link href="/admin/accounts">← Accounts</Link></p>
      <h1>{u.name} <span className="muted text-base">· {u.role}{u.isActive ? "" : " · DEACTIVATED"}</span></h1>
      <p className="mb-3">
        Login id: <b>{loginId}</b> · Last login: {u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : "never"} ·{" "}
        {u.passwordSetAt
          ? `Chose own password on ${fmtDateTime(u.passwordSetAt)}`
          : u.setupCodeExpiresAt && u.setupCodeExpiresAt > new Date()
            ? `Has not set a password yet (setup code valid until ${fmtDateTime(u.setupCodeExpiresAt)})`
            : "Has not set a password yet (no valid setup code)"}{" "}
        · Language: {u.preferredLanguage}
      </p>

      {u.children.length > 0 && (
        <>
          <h2>Children</h2>
          <ul className="mb-2 list-disc pl-6">
            {u.children.map((c) => (
              <li key={c.id}><Link href={`/admin/students/${c.id}`}>{c.firstName} {c.lastName}</Link> ({c.grade}-{c.section}, {c.relation})</li>
            ))}
          </ul>
        </>
      )}

      <h2>Details</h2>
      <ActionForm action={updateAccountAction.bind(null, u.id)} submit="Save" className="flex flex-wrap items-end gap-2">
        <label>Name<input name="name" defaultValue={u.name} required /></label>
        <label>Mobile<input name="phone" defaultValue={u.phone ?? ""} /></label>
        <label>Email<input name="email" defaultValue={u.email ?? ""} /></label>
        <label>Subject / title<input name="title" defaultValue={u.title ?? ""} /></label>
      </ActionForm>

      <h2>Login</h2>
      <div className="flex flex-wrap gap-6">
        {u.isActive && (
          <ActionForm action={issueCodeAction.bind(null, u.id)} submit="Give setup code (first login / forgot password)" confirm={`Give ${u.name} a new setup code? Any earlier code stops working. Their current password keeps working until they use the new code.`} />
        )}
        <ActionForm action={forceLogoutAction.bind(null, u.id)} submit="Log out on all devices" />
        {u.id !== me.id &&
          (u.isActive ? (
            <ActionForm action={setActiveAction.bind(null, u.id, false)} submit="Deactivate" danger confirm={`Deactivate ${u.name}? They will not be able to log in or receive alerts.`} />
          ) : (
            <ActionForm action={setActiveAction.bind(null, u.id, true)} submit="Activate" />
          ))}
      </div>
      <p className="muted mt-2 text-xs">For a printed slip with a setup code, use <Link href={`/admin/accounts/slips?userId=${u.id}`}>Login slips</Link>.</p>
    </>
  );
}
