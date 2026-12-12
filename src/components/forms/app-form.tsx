"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, useRef } from "react";
import type { ContentState } from "@/app/actions/content";
import { cn } from "@/components/ui/cn";

type Action = (s: ContentState, f: FormData) => Promise<ContentState>;

/**
 * Form wired to a server action. Shows the error or message the action returns and, when it returns
 * `redirectTo`, navigates there. `confirm` asks before submitting (for deletes).
 */
export function AppForm({
  action,
  children,
  className,
  confirm,
  onResult,
}: {
  action: Action;
  children: (s: { pending: boolean; state: ContentState }) => React.ReactNode;
  className?: string;
  confirm?: string;
  onResult?: (s: ContentState) => void;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const router = useRouter();
  const seen = useRef<ContentState>(undefined);
  useEffect(() => {
    if (!state || seen.current === state) return;
    seen.current = state;
    onResult?.(state);
    if (state.ok && state.redirectTo) router.push(state.redirectTo);
  }, [state, router, onResult]);
  return (
    <form
      className={className ?? "space-y-4"}
      // Submitted by hand rather than with `action=`: React resets a form after an action, which would
      // wipe what a teacher typed whenever the server answers with an error.
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(data));
      }}
    >
      {children({ pending, state })}
      {state?.error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && state.message && (
        <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success">
          {state.message}
        </p>
      )}
    </form>
  );
}

const control =
  "w-full rounded-xl border border-line bg-white px-3.5 text-base outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-tint disabled:text-muted";

function Label({ htmlFor, label, optional }: { htmlFor: string; label: string; optional?: string }) {
  return (
    <label htmlFor={htmlFor} className="plain mb-1.5 block text-sm font-medium text-ink">
      {label}
      {optional && <span className="font-normal text-muted"> ({optional})</span>}
    </label>
  );
}

export function TextArea({ label, hint, optional, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; optional?: string }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} optional={optional} />
      <textarea id={id} rows={4} className={cn(control, "py-3 leading-relaxed")} {...p} />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Input({ label, hint, optional, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; optional?: string }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} optional={optional} />
      <input id={id} className={cn(control, "h-12")} {...p} />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Select({
  label,
  options,
  hint,
  ...p
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} />
      <select id={id} className={cn(control, "h-12 appearance-none bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10")} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235f6880' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...p}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function FileInput({ label, hint, optional, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; optional?: string }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} optional={optional} />
      <input
        id={id}
        type="file"
        className="block w-full rounded-xl border border-dashed border-line bg-white p-2.5 text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-soft file:px-4 file:py-2 file:font-semibold file:text-primary hover:border-primary/40"
        {...p}
      />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Check({ label, hint, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 rounded accent-primary" {...p} />
      <label htmlFor={id} className="plain text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </label>
    </div>
  );
}

/** Choice chips backed by real radio/checkbox inputs (so they post with the form). */
export function ChoiceChips({
  name,
  legend,
  options,
  defaultValue,
  multiple,
  onChange,
}: {
  name: string;
  legend: string;
  options: { value: string; label: string; icon?: React.ReactNode }[];
  defaultValue?: string | string[];
  multiple?: boolean;
  onChange?: (v: string) => void;
}) {
  const def = Array.isArray(defaultValue) ? defaultValue : defaultValue ? [defaultValue] : [];
  return (
    <fieldset className="plain">
      <legend className="mb-1.5 float-none text-sm font-medium text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="plain relative">
            <input
              type={multiple ? "checkbox" : "radio"}
              name={name}
              value={o.value}
              defaultChecked={def.includes(o.value)}
              onChange={(e) => e.target.checked && onChange?.(o.value)}
              className="peer sr-only"
            />
            <span className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-white px-4 text-sm font-medium transition peer-checked:border-primary-dark peer-checked:bg-primary-dark peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40">
              {o.icon}
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SubmitRow({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2 pt-1 [&>*]:flex-1 sm:[&>*]:flex-none">{children}</div>;
}
