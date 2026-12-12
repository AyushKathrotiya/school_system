"use client";

import type { InputHTMLAttributes } from "react";
import { useId, useState } from "react";

/** Password input with a Show/Hide button, so people on phones can check what they typed. */
export function PasswordField({
  label,
  hint,
  showLabel,
  hideLabel,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string; hint?: string; showLabel: string; hideLabel: string }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          className="h-12 w-full rounded-xl border border-line bg-white pl-3.5 pr-20 text-base outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
          {...props}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-controls={id}
          aria-pressed={shown}
          className="absolute inset-y-1 right-1 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-soft focus-visible:outline-2 focus-visible:outline-primary"
        >
          {shown ? hideLabel : showLabel}
        </button>
      </div>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
