"use client";

import { useActionState, useState } from "react";
import { loginAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordField } from "@/components/ui/password-field";

type Door = "parent" | "teacher";
type DoorText = { title: string; subtitle: string; identifier: string; hint: string };

export function LoginForm({
  labels,
}: {
  labels: {
    as: string;
    parentTab: string;
    teacherTab: string;
    parent: DoorText;
    teacher: DoorText;
    password: string;
    show: string;
    hide: string;
    submit: string;
    submitting: string;
  };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, undefined);
  const initial: Door = state?.values?.as === "teacher" ? "teacher" : "parent";
  const [door, setDoor] = useState<Door>(initial);
  const text = labels[door];

  return (
    <div>
      <div role="radiogroup" aria-label={labels.as} className="grid grid-cols-2 gap-1 rounded-2xl bg-soft p-1">
        {(["parent", "teacher"] as const).map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={door === d}
            onClick={() => setDoor(d)}
            className={
              "flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-[15px] font-semibold transition " +
              (door === d ? "bg-primary-dark text-white shadow" : "text-primary-dark hover:bg-white/70")
            }
          >
            <DoorIcon door={d} />
            {d === "parent" ? labels.parentTab : labels.teacherTab}
          </button>
        ))}
      </div>

      <h2 className="mt-6 font-head text-2xl font-bold text-primary-dark">{text.title}</h2>
      <p className="mt-1 text-sm text-muted">{text.subtitle}</p>

      <form action={action} className="mt-5 space-y-4">
        <input type="hidden" name="as" value={door} />
        <Field
          label={text.identifier}
          hint={text.hint}
          name="identifier"
          defaultValue={state?.values?.identifier}
          autoComplete="username"
          inputMode={door === "parent" ? "tel" : "email"}
          autoCapitalize="none"
          required
        />
        <PasswordField
          label={labels.password}
          name="password"
          autoComplete="current-password"
          showLabel={labels.show}
          hideLabel={labels.hide}
          required
        />
        {state?.error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {state.error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? labels.submitting : labels.submit}
        </Button>
      </form>
    </div>
  );
}

function DoorIcon({ door }: { door: Door }) {
  return door === "parent" ? (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="8" cy="7" r="3" />
      <circle cx="17" cy="9" r="2.3" />
      <path d="M2.5 20c.6-3.6 2.8-5.5 5.5-5.5s4.9 1.9 5.5 5.5M13.5 16.2c.9-1.2 2.1-1.8 3.5-1.8 2.3 0 3.9 1.6 4.5 4.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <rect x="3" y="4" width="18" height="12" rx="1.5" />
      <path d="M8 20h8M12 16v4M7 9h6M7 12h4" />
    </svg>
  );
}
