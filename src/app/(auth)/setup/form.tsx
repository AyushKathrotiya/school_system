"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { setupAccountAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function SetupForm({
  labels,
}: {
  labels: {
    identifier: string;
    code: string;
    codeHint: string;
    new: string;
    confirm: string;
    rules: string;
    submit: string;
    submitting: string;
  };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    setupAccountAction,
    undefined,
  );
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.redirectTo) router.replace(state.redirectTo);
  }, [state, router]);
  return (
    <form action={action} className="space-y-4">
      <Field
        label={labels.identifier}
        name="identifier"
        defaultValue={state?.values?.identifier}
        autoComplete="username"
        inputMode="tel"
        autoCapitalize="none"
        required
      />
      <Field
        label={labels.code}
        hint={labels.codeHint}
        name="code"
        defaultValue={state?.values?.code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        required
      />
      <Field
        label={labels.new}
        name="new"
        type="password"
        autoComplete="new-password"
        hint={labels.rules}
        minLength={6}
        required
      />
      <Field
        label={labels.confirm}
        name="confirm"
        type="password"
        autoComplete="new-password"
        minLength={6}
        required
      />
      {state?.error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending || state?.ok} className="w-full">
        {pending ? labels.submitting : labels.submit}
      </Button>
    </form>
  );
}
