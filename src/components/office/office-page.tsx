import { Suspense, type ReactNode } from "react";

/** Page frame for office screens; the content (which reads the session) streams in. */
export function OfficePage({ children }: { children: ReactNode }) {
  return (
    <div>
      <Suspense fallback={<OfficeSkeleton />}>{children}</Suspense>
    </div>
  );
}

export function fmtDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(d));
}

function OfficeSkeleton() {
  return (
    <div className="space-y-3" aria-busy>
      <div className="h-9 w-56 animate-pulse rounded-xl bg-soft" />
      <div className="h-24 animate-pulse rounded-[var(--radius-card)] bg-soft" />
      <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-soft" />
    </div>
  );
}

/** Page title row: heading, optional subtitle and actions on the right. */
export function OfficeHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="!mb-0">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
