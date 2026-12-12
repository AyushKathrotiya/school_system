"use client";

import type { ContentState } from "@/app/actions/content";
import { AppForm } from "./app-form";
import { IconTrash } from "@/components/ui/icons";

/** A small form that posts `fields` to `action` after a confirm prompt. */
export function ConfirmAction({
  action,
  fields,
  confirm,
  label,
  pendingLabel,
  tone = "danger",
  icon = true,
}: {
  action: (s: ContentState, f: FormData) => Promise<ContentState>;
  fields: Record<string, string>;
  confirm?: string;
  label: string;
  pendingLabel: string;
  tone?: "danger" | "primary" | "secondary";
  icon?: boolean;
}) {
  const cls =
    tone === "danger"
      ? "bg-danger-soft text-danger hover:brightness-95"
      : tone === "primary"
        ? "bg-primary text-white hover:bg-primary-dark"
        : "bg-soft text-primary hover:bg-line";
  return (
    <AppForm action={action} confirm={confirm} className="contents">
      {({ pending }) => (
        <>
          {Object.entries(fields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <button type="submit" disabled={pending} className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-btn)] px-4 text-sm font-semibold disabled:opacity-60 ${cls}`}>
            {icon && tone === "danger" && <IconTrash className="h-4 w-4" />}
            {pending ? pendingLabel : label}
          </button>
        </>
      )}
    </AppForm>
  );
}
