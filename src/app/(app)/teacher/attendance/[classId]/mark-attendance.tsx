"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { saveAttendanceAction } from "@/app/actions/attendance";
import type { MarkingStudent } from "@/lib/attendance";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { asHouse } from "@/components/ui/house";
import { IconChevronLeft } from "@/components/ui/icons";

type Labels = {
  back: string;
  title: string;
  subtitle: string;
  present: string;
  absent: string;
  total: string;
  hint: string;
  save: string;
  saving: string;
  statusPresent: string;
  statusAbsent: string;
  houses: Record<"red" | "blue" | "green" | "yellow", string>;
  houseSuffix: string;
};

/**
 * Everyone starts Present; the teacher taps only absent students, then saves.
 * The time from opening the screen to saving is recorded ("took 28 seconds").
 */
export function MarkAttendance({
  classId,
  students,
  labels,
  alreadyMarked,
  closedMessage,
}: {
  classId: string;
  students: MarkingStudent[];
  labels: Labels;
  alreadyMarked: string | null;
  closedMessage: string | null;
}) {
  const startedAt = useRef(0);
  // Start the "took N seconds" timer when the screen becomes visible.
  useEffect(() => {
    startedAt.current = performance.now();
  }, []);
  const [absent, setAbsent] = useState<Set<string>>(
    () => new Set(students.filter((s) => s.status === "absent" || s.status === "leave").map((s) => s.id)),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const counts = useMemo(() => ({ absent: absent.size, present: students.length - absent.size }), [absent, students.length]);

  function toggle(id: string) {
    setAbsent((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save() {
    setError(null);
    const durationSeconds = (performance.now() - startedAt.current) / 1000;
    start(async () => {
      const res = await saveAttendanceAction({ classId, absentIds: [...absent], durationSeconds });
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-4 pb-3 pt-3 md:px-6 md:pt-6 backdrop-blur">
        <Link href="/teacher" className="inline-flex items-center text-sm font-medium text-accent">
          <IconChevronLeft className="h-4 w-4" /> {labels.back}
        </Link>
        <h1 className="mt-0.5 font-head text-xl font-bold text-primary-dark">{labels.title}</h1>
        <p className="text-xs text-muted">{labels.subtitle}</p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Counter value={counts.present} label={labels.present} className="bg-success-soft text-success" />
          <Counter value={counts.absent} label={labels.absent} className="bg-danger-soft text-danger" />
          <Counter value={students.length} label={labels.total} className="bg-soft text-primary" />
        </div>
      </header>

      <div className="flex-1 px-3 pb-28 pt-2 md:px-6">
        {closedMessage ? (
          <p className="m-2 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn-ink">{closedMessage}</p>
        ) : (
          <p className="px-2 py-1.5 text-xs text-muted">{alreadyMarked ?? labels.hint}</p>
        )}
        <ul className="space-y-1.5 md:grid md:grid-cols-2 md:gap-2 md:space-y-0">
          {students.map((s) => {
            const isAbsent = absent.has(s.id);
            const house = asHouse(s.house);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={!!closedMessage}
                  onClick={() => toggle(s.id)}
                  aria-pressed={isAbsent}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl border bg-white px-3 py-2.5 text-left transition active:scale-[0.99]",
                    isAbsent ? "border-danger bg-danger-soft/40" : "border-transparent",
                  )}
                >
                  <span className="w-6 text-right text-sm font-medium text-muted">{s.rollNo}</span>
                  <Avatar name={s.name} house={house} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                    {house && (
                      <span className="block text-xs text-muted">{labels.houseSuffix.replace("{house}", labels.houses[house])}</span>
                    )}
                  </span>
                  <span
                    aria-label={isAbsent ? labels.statusAbsent : labels.statusPresent}
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold",
                      isAbsent ? "bg-danger text-white" : "bg-success-soft text-success",
                    )}
                  >
                    {isAbsent ? labels.statusAbsent[0] : labels.statusPresent[0]}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-0 md:left-60 lg:left-68 z-20 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-3xl md:px-6 p-3">
          {error && <p role="alert" className="mb-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <Button onClick={save} disabled={pending || !!closedMessage} className="w-full text-base">
            {pending ? labels.saving : labels.save}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Counter({ value, label, className }: { value: number; label: string; className: string }) {
  return (
    <div className={cn("rounded-xl py-1.5", className)}>
      <p className="text-xl font-bold leading-tight">{value}</p>
      <p className="text-[11px] font-medium">{label}</p>
    </div>
  );
}
