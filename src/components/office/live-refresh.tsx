"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Listens to the live attendance feed (SSE) and refreshes the dashboard when a class is saved. */
export function LiveRefresh() {
  const router = useRouter();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const es = new EventSource("/api/live/attendance");
    let t: ReturnType<typeof setTimeout> | undefined;
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.addEventListener("attendance", () => {
      clearTimeout(t);
      t = setTimeout(() => router.refresh(), 400);
    });
    return () => {
      clearTimeout(t);
      es.close();
    };
  }, [router]);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-muted shadow-[var(--shadow-card)]" title="Updates by itself when a teacher saves attendance">
      <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-success" : "bg-muted/40"}`} />
      {live ? "Live" : "Connecting…"}
    </span>
  );
}
