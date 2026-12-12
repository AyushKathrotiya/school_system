"use client";

import { nudgeAction } from "@/app/actions/office-content";
import { AppForm } from "@/components/forms/app-form";
import { IconBell } from "@/components/ui/icons";

/** "Remind teachers" for classes not marked yet: one tap sends a push to their teachers. */
export function NudgeForm({ classIds, label }: { classIds: string[]; label: string }) {
  if (!classIds.length) return null;
  return (
    <AppForm action={nudgeAction} className="flex flex-col items-end gap-2">
      {({ pending }) => (
        <>
          {classIds.map((c) => (
            <input key={c} type="hidden" name="classId" value={c} />
          ))}
          <button type="submit" disabled={pending} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gold px-3 text-sm font-semibold text-primary-dark hover:brightness-95 disabled:opacity-60">
            <IconBell className="h-4 w-4" /> {pending ? "Sending…" : label}
          </button>
        </>
      )}
    </AppForm>
  );
}
