import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getTodayOverview } from "@/lib/admin";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { logoutAction } from "@/app/actions/auth";
import { Card } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { SchoolBadge } from "@/components/ui/school-badge";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Office" };

export default function AdminPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const user = await requireUser(["admin", "principal"]);
  const { date, rows } = await getTodayOverview(user);
  const L = user.preferredLanguage;
  const t = getT(L, "admin");
  const tc = getT(L, "common");
  const total = rows.reduce((a, r) => a + r.total, 0);
  const present = rows.reduce((a, r) => a + r.present, 0);
  const absent = rows.reduce((a, r) => a + r.absent, 0);
  const marked = rows.filter((r) => r.markedAt).length;

  return (
    <div lang={L} className="mx-auto max-w-5xl p-6">
      <header className="mb-6 flex items-center gap-3">
        <SchoolBadge size={44} />
        <div className="flex-1">
          <h1 className="text-xl font-bold text-primary">{t("title")}</h1>
          <p className="text-sm text-muted">
            {tc("schoolName")} ·{" "}
            {formatDate(date, L, { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>
        <form action={logoutAction}>
          <button className="text-sm font-medium text-danger">{tc("logout")}</button>
        </form>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-muted">{t("studentsPresent")}</p>
          <p className="text-3xl font-bold text-success">
            {present}
            <span className="text-base font-medium text-muted"> / {total}</span>
          </p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{t("absentToday")}</p>
          <p className="text-3xl font-bold text-danger">{absent}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{t("classesMarked")}</p>
          <p className="text-3xl font-bold text-primary">
            {marked}
            <span className="text-base font-medium text-muted"> / {rows.length}</span>
          </p>
        </Card>
      </div>

      <h2 className="mb-2 mt-6 font-semibold">{t("today")}</h2>
      <Card className="divide-y divide-line p-0">
        {rows.map((r) => {
          const pct = r.total ? Math.round((r.present / r.total) * 100) : 0;
          return (
            <div key={r.classId} className="flex items-center gap-4 px-4 py-3">
              <span className="w-24 shrink-0 whitespace-nowrap font-semibold">
                {tc("classLabel", { name: `${r.grade}-${r.section}` })}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e8edf5]">
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: r.markedAt ? `${pct}%` : "0%" }}
                />
              </div>
              <span className="w-16 shrink-0 text-right text-sm text-muted">
                {r.markedAt ? `${r.present}/${r.total}` : `—/${r.total}`}
              </span>
              <span className="flex w-36 shrink-0 justify-end">
                {r.markedAt ? (
                  <Pill tone="success">
                    {t("marked")} {formatTime(r.markedAt, L)}
                  </Pill>
                ) : (
                  <Pill tone="warn">{t("pending")}</Pill>
                )}
              </span>
            </div>
          );
        })}
      </Card>
      <p className="mt-4 text-sm text-muted">{t("comingNext")}</p>
    </div>
  );
}
