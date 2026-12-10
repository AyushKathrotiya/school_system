"use client";

import { useActionState } from "react";
import { loginSlipsAction, type ActionState } from "@/app/actions/office";
import type { LoginSlip } from "@/lib/services/accounts";

type Data = { school: { name: string; phone: string | null }; slips: LoginSlip[] };

/** Generates slips on a button press (never on page load: printing again issues new setup codes). */
export function LoginSlips({ classes, userId, appUrl }: { classes: { id: string; name: string }[]; userId?: string; appUrl: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(loginSlipsAction, undefined);
  const data = state?.data as Data | undefined;
  return (
    <>
      <form action={action} className="no-print mb-4 flex flex-wrap items-end gap-2">
        {userId ? (
          <input type="hidden" name="userId" value={userId} />
        ) : (
          <label>Parents of class
            <select name="classId" required defaultValue="">
              <option value="" disabled>Choose</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <button className="btn" disabled={pending}>{pending ? "Preparing…" : "Generate slips"}</button>
        {data && data.slips.length > 0 && <button type="button" className="btn btn-light" onClick={() => window.print()}>Print</button>}
      </form>
      {state?.error && <p role="alert" className="no-print text-danger">{state.error}</p>}
      {state?.message && <p role="status" className="no-print mb-3 text-success">{state.message}</p>}
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
          {data.slips.map((s) => (
            <div key={s.userId} className="break-inside-avoid rounded border border-dashed border-ink bg-white p-3 text-sm">
              <p className="font-bold text-primary">{data.school.name}</p>
              <p className="mb-1 text-xs muted">School app login</p>
              <p><b>{s.name}</b>{s.children.length ? ` · Parent of ${s.children.join(", ")}` : ` · ${s.role}`}</p>
              <p>Website: <b>{appUrl.replace(/^https?:\/\//, "")}</b></p>
              <p>Login (mobile): <b className="text-base">{s.loginId}</b></p>
              {s.setupCode ? (
                <>
                  <p>Setup code: <b className="font-mono text-lg tracking-wider">{s.setupCode.slice(0, 3)} {s.setupCode.slice(3)}</b></p>
                  <p className="mt-1 text-xs">
                    Open <b>{appUrl.replace(/^https?:\/\//, "")}/setup</b>, enter your mobile number and this code, then choose your own password.
                    The code works once and is valid until {s.expiresAt ? new Date(s.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "-"}. Keep this slip private.
                  </p>
                </>
              ) : (
                <p className="muted">Already using the app: log in with your own password. Forgot it? Tap &ldquo;Forgot password?&rdquo; on the login screen.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
