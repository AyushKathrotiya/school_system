"use client";

import { useState } from "react";
import { saveMarksAction } from "@/app/actions/content";
import { AppForm } from "@/components/forms/app-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

type Row = { id: string; rollNo: number | null; firstName: string; lastName: string; marks: string | number | null; status: string | null };

function cellValue(r: Row) {
  if (r.status === "absent") return "AB";
  if (r.status === "exempt") return "EX";
  return r.marks === null || r.marks === undefined ? "" : String(Number(r.marks));
}

/** Phone-friendly mark sheet: one row per student, numeric keypad, Enter moves to the next box. */
export function MarkSheet({
  examSubjectId,
  classId,
  maxMarks,
  rows,
  editable,
  labels,
}: {
  examSubjectId: string;
  classId: string;
  maxMarks: number;
  rows: Row[];
  editable: boolean;
  labels: { save: string; saving: string; outOf: string; unsaved: string; hint: string };
}) {
  const [dirty, setDirty] = useState(false);
  const [bad, setBad] = useState<string[]>([]);
  return (
    <AppForm action={saveMarksAction} onResult={(s) => { setBad(s?.bad ?? []); if (s?.ok) setDirty(false); }} className="space-y-3">
      {({ pending }) => (
        <>
          <input type="hidden" name="examSubjectId" value={examSubjectId} />
          <input type="hidden" name="classId" value={classId} />
          <input type="hidden" name="maxMarks" value={maxMarks} />
          <p className="px-1 text-xs text-muted">{labels.hint}</p>
          <ol className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)] md:grid md:grid-cols-2 md:gap-px md:divide-y-0 md:bg-line">
            {rows.map((r, i) => (
              <li key={r.id} className="flex items-center gap-3 bg-white px-4 py-2">
                <span className="w-7 text-right text-sm tabular-nums text-muted">{r.rollNo}</span>
                <label htmlFor={`m-${r.id}`} className="min-w-0 flex-1 truncate text-[15px] font-medium">
                  {r.firstName} {r.lastName}
                </label>
                <input
                  id={`m-${r.id}`}
                  name={`m:${r.id}`}
                  defaultValue={cellValue(r)}
                  disabled={!editable}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={5}
                  aria-invalid={bad.includes(r.id) || undefined}
                  onChange={() => setDirty(true)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    (document.getElementById(`m-${rows[i + 1]?.id}`) as HTMLInputElement | null)?.focus();
                  }}
                  className={cn(
                    "h-11 w-20 rounded-xl border bg-white text-center text-lg font-semibold uppercase tabular-nums outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-tint",
                    bad.includes(r.id) ? "border-danger bg-danger-soft" : "border-line",
                  )}
                />
                <span className="w-8 text-xs text-muted">/{maxMarks}</span>
              </li>
            ))}
          </ol>
          {editable && (
            <div className="sticky bottom-20 z-10 flex items-center gap-3 rounded-[var(--radius-card)] bg-white/95 p-3 shadow-[var(--shadow-card)] backdrop-blur md:bottom-4">
              <span className="flex-1 text-sm text-muted">{dirty ? labels.unsaved : labels.outOf}</span>
              <Button type="submit" disabled={pending}>
                {pending ? labels.saving : labels.save}
              </Button>
            </div>
          )}
        </>
      )}
    </AppForm>
  );
}
