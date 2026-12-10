"use client";

import { useActionState } from "react";
import { setReasonsAction, type ActionState } from "@/app/actions/office";
import type { AbsenceReason } from "@/db/schema";

type Labels = Record<"none" | AbsenceReason, string>;

/** Absence reason tag for one student; saves as soon as it is changed (no extra button). */
export function ReasonSelect({ sessionId, studentId, value, labels }: { sessionId: string; studentId: string; value: AbsenceReason | null; labels: Labels }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setReasonsAction.bind(null, sessionId), undefined);
  return (
    <form action={action} className="ml-auto flex items-center gap-1">
      <select
        name={`reason:${studentId}`}
        defaultValue={value ?? ""}
        aria-label={labels.none}
        disabled={pending}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-lg border border-line bg-white px-2 py-1 text-xs"
      >
        <option value="">{labels.none}</option>
        <option value="sick">{labels.sick}</option>
        <option value="informed">{labels.informed}</option>
        <option value="not_informed">{labels.not_informed}</option>
      </select>
      <span className="w-3 text-xs text-success" aria-live="polite">{state?.ok ? "✓" : state?.error ? "!" : ""}</span>
    </form>
  );
}
