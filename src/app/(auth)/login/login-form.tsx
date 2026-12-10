"use client";

import { useActionState } from "react";
import { loginAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function LoginForm({
  labels,
}: {
  labels: {
    identifier: string;
    identifierHint: string;
    password: string;
    submit: string;
    submitting: string;
  };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field
        label={labels.identifier}
        hint={labels.identifierHint}
        name="identifier"
        defaultValue={state?.values?.identifier}
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        required
      />
      <Field
        label={labels.password}
        name="password"
        type="password"
        autoComplete="current-password"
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
  );
}
