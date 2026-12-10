"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { changePasswordAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function ChangePasswordForm({
  labels,
}: {
  labels: { current: string; new: string; confirm: string; rules: string; submit: string };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    changePasswordAction,
    undefined,
  );
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.redirectTo) router.replace(state.redirectTo);
  }, [state, router]);
  return (
    <form action={action} className="space-y-4">
      <Field
        label={labels.current}
        name="current"
        type="password"
        autoComplete="current-password"
        required
      />
      <Field
        label={labels.new}
        name="new"
        type="password"
        autoComplete="new-password"
        hint={labels.rules}
        required
        minLength={6}
      />
      <Field
        label={labels.confirm}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        minLength={6}
      />
      {state?.error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending || state?.ok} className="w-full">
        {labels.submit}
      </Button>
    </form>
  );
}
