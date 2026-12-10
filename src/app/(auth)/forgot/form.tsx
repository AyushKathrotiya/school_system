"use client";

import { useActionState } from "react";
import { forgotPasswordAction, type FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function ForgotForm({ labels }: { labels: { identifier: string; submit: string } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    forgotPasswordAction,
    undefined,
  );
  if (state?.ok)
    return (
      <p role="status" className="rounded-xl bg-success/10 px-3 py-3 text-sm text-ink">
        {state.message}
      </p>
    );
  return (
    <form action={action} className="space-y-4">
      <Field
        label={labels.identifier}
        name="identifier"
        autoComplete="username"
        inputMode="tel"
        autoCapitalize="none"
        required
      />
      <Button type="submit" disabled={pending} className="w-full">
        {labels.submit}
      </Button>
    </form>
  );
}
