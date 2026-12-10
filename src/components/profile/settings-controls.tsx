"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setLanguageAction, setNotificationPrefsAction } from "@/app/actions/profile";
import { cn } from "@/components/ui/cn";

export function LanguagePicker({ current, labels }: { current: string; labels: Record<"en" | "hi" | "gu", string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(current);
  return (
    <div className="grid grid-cols-3 gap-2" aria-busy={pending}>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          onClick={() => {
            setValue(l);
            start(async () => {
              await setLanguageAction(l);
              router.refresh();
            });
          }}
          className={cn(
            "min-h-11 rounded-xl border text-sm font-semibold transition",
            value === l ? "border-primary bg-primary text-white" : "border-line bg-white text-ink",
          )}
        >
          {labels[l]}
        </button>
      ))}
    </div>
  );
}

export function PrefToggle({ name, label, initial }: { name: "notifyAttendance" | "notifyHomework" | "notifyNotices"; label: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [, start] = useTransition();
  return (
    <label className="flex items-center justify-between py-3">
      <span className="text-sm font-medium">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => {
          const next = !on;
          setOn(next);
          start(() => setNotificationPrefsAction({ [name]: next }));
        }}
        className={cn("relative h-7 w-12 rounded-full transition", on ? "bg-success" : "bg-[#cfd6e3]")}
      >
        <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
      </button>
    </label>
  );
}
