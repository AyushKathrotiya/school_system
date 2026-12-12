"use client";

import { useActionState, type ReactNode } from "react";
import type { ActionState } from "@/app/actions/office";
import type { CodeSecret } from "@/lib/auth/setup-message";

type Props = {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  submit: string;
  children?: ReactNode;
  /** ask before submitting (destructive actions) */
  confirm?: string;
  className?: string;
  danger?: boolean;
  /** replaces the default button look */
  buttonClassName?: string;
};

/**
 * Plain HTML form wired to a server action. Shows the result under the button. A setup code
 * returned by the action is shown once and never stored in the page URL.
 */
export function ActionForm({ action, submit, children, confirm, className, danger, buttonClassName }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className={className ?? "space-y-2"}
      onSubmit={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}
    >
      {children}
      <div>
        <button type="submit" disabled={pending} className={buttonClassName ?? (danger ? "btn btn-danger" : "btn")}>
          {pending ? "Working…" : submit}
        </button>
      </div>
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm text-success">{state.message}</p>}
      {state?.secret && <SetupCodeNotice secret={state.secret} />}
    </form>
  );
}

/** A one-time setup code, shown once, with a link that opens WhatsApp with the message ready. */
export function SetupCodeNotice({ secret }: { secret: CodeSecret }) {
  const until = new Date(secret.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <div className="rounded border border-gold bg-warn-soft p-2 text-sm" data-testid="setup-code">
      Setup code for <b>{secret.loginId}</b>: <code className="text-lg font-bold tracking-wider">{secret.code}</code>
      <br />
      Works once, valid until {until}. Shown only once: give it to the person, send it on WhatsApp, or print a login slip.
      They open the app, tap <i>Set up your account</i>, and choose their own password.
      {secret.whatsapp && (
        <div className="mt-1">
          <a href={secret.whatsapp} target="_blank" rel="noopener noreferrer" className="btn">
            Send on WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}
