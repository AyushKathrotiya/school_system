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
      className="flex justify-center gap-1 rounded-full bg-white p-1 shadow-[var(--shadow-card)]"
      aria-busy={pending}
    >
      {(Object.keys(labels) as (keyof typeof labels)[]).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          onClick={() =>
            start(async () => {
              await setPreLoginLocale(l);
              router.refresh();
            })
          }
          className={cn(
            "flex-1 rounded-full px-3 py-1.5 text-sm font-medium",
            current === l ? "bg-primary text-white" : "text-muted",
          )}
        >
          {labels[l]}
        </button>
      ))}
    </div>
  );
}
