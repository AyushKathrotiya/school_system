"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setPreLoginLocale } from "@/app/actions/auth";
import { cn } from "@/components/ui/cn";

export function LanguageSwitch({
  current,
  labels,
}: {
  current: string;
  labels: Record<"en" | "hi" | "gu", string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div
      className="flex justify-center gap-1 rounded-full bg-white/10 p-1 ring-1 ring-white/15"
      aria-busy={pending}
    >
      {(Object.keys(labels) as (keyof typeof labels)[]).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={current === l}
          onClick={() =>
            start(async () => {
              await setPreLoginLocale(l);
              router.refresh();
            })
          }
          className={cn(
            "min-h-9 flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition",
            current === l ? "bg-white text-primary-dark" : "text-white/85 hover:bg-white/10",
          )}
        >
          {labels[l]}
        </button>
      ))}
    </div>
  );
}
