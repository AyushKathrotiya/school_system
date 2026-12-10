import type { InputHTMLAttributes } from "react";
import { useId } from "react";

export function Field({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        className="h-12 w-full rounded-xl border border-line bg-white px-3.5 text-base outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
        {...props}
      />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
