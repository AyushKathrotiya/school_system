import { Suspense, type ReactNode } from "react";

/** Page frame for office screens; the content (which reads the session) streams in. */
export function OfficePage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-6xl p-6">
      <Suspense fallback={<p className="muted">Loading…</p>}>{children}</Suspense>
    </main>
  );
}

export function fmtDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(d));
}
