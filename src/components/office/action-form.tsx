"use client";

import { useActionState, type ReactNode } from "react";
import type { ActionState } from "@/app/actions/office";

type Props = {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  submit: string;
  children?: ReactNode;
  /** ask before submitting (destructive actions) */
  confirm?: string;
  className?: string;
  danger?: boolean;
};

/**
 * Plain HTML form wired to a server action. Shows the result under the button. A temporary
 * password returned by the action is shown once and never stored in the page URL.
 */
export function ActionForm({ action, submit, children, confirm, className, danger }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className={className ?? "space-y-2"}
      onSubmit={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}
    >
      {children}
      <div>
        <button type="submit" disabled={pending} className={danger ? "btn btn-danger" : "btn"}>
          {pending ? "Working…" : submit}
        </button>
      </div>
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm text-success">{state.message}</p>}
      {state?.secret && (
        <p className="rounded border border-gold bg-warn-soft p-2 text-sm">
          Temporary password for <b>{state.secret.loginId}</b>: <code className="text-base font-bold">{state.secret.password}</code>
          <br />
          Shown only once. Give it to the user (or print a login slip); they must change it at first login.
        </p>
      )}
    </form>
  );
}
