import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getTeacherDay } from "@/lib/attendance";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { IconCheck, IconUsers } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Attendance" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const user = await requireUser(["teacher"]);
  const L = user.preferredLanguage;
  const t = getT(L, "teacher");
  const tc = getT(L, "common");
  const day = await getTeacherDay(user);
  return (
    <MobileShell user={user}>
      <SubHeader title={t("attendanceTitle")} subtitle={formatDate(day.date, L, { weekday: "long", day: "numeric", month: "long" })} />
      <ScreenBody>
        {day.closed && (
          <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn-ink">{day.closed.kind === "holiday" ? t("holiday", { name: day.closed.name }) : t("sunday")}</p>
        )}
        {day.classes.length === 0 ? (
          <Empty>{t("noClasses")}</Empty>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {day.classes.map((c) => (
              <li key={c.classId}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-head text-xl font-bold text-primary-dark">{tc("classLabel", { name: c.name })}</p>
                      <p className="text-xs text-muted">{[c.isClassTeacher ? t("classTeacher") : null, c.subject, c.startsAt].filter(Boolean).join(" · ")}</p>
                    </div>
                    {c.session ? <Pill tone="success">{t("done")}</Pill> : <Pill tone="warn">{t("markNow")}</Pill>}
                  </div>
                  {c.session && <p className="text-xs text-muted">{t("markedAt", { time: formatTime(c.session.markedAt, L) })}</p>}
                  <div className="mt-auto flex gap-2">
                    <Link
                      href={`/teacher/attendance/${c.classId}`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-btn)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark"
                    >
                      <IconCheck className="h-4 w-4" /> {c.session ? getT(L, "saved")("edit") : getT(L, "teacher")("quick.markAttendance")}
                    </Link>
                    <Link
                      href={`/teacher/students?class=${c.classId}`}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-btn)] bg-soft px-4 text-sm font-semibold text-primary hover:bg-line"
                    >
                      <IconUsers className="h-4 w-4" /> {t("viewStudents")}
                    </Link>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
