import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { AttendanceError, getClassForMarking } from "@/lib/attendance";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { MobileShell } from "@/components/shell/mobile-shell";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { MarkAttendance } from "./mark-attendance";

export const metadata: Metadata = { title: "Mark attendance" };

export default function MarkAttendancePage({ params }: PageProps<"/teacher/attendance/[classId]">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const user = await requireUser(["teacher", "admin", "principal"]);
  if (!/^[0-9a-f-]{36}$/.test(classId)) notFound();

  let data;
  try {
    data = await getClassForMarking(user, classId);
  } catch (e) {
    if (e instanceof AttendanceError) notFound();
    throw e;
  }
  const L = user.preferredLanguage;
  const t = getT(L, "attendance");
  const tc = getT(L, "common");
  const tt = getT(L, "teacher");

  return (
    <MobileShell user={user} hideTabs>
      <MarkAttendance
        classId={data.cls.id}
        students={data.students}
        closedMessage={
          data.closed
            ? t("notAllowedDay", { reason: data.closed.kind === "holiday" ? data.closed.name : tt("sunday") })
            : null
        }
        alreadyMarked={data.session ? t("alreadyMarked", { name: data.session.markedByName, time: formatTime(data.session.markedAt, L) }) : null}
        labels={{
          back: tc("back"),
          title: t("title", { name: data.cls.name }),
          subtitle: `${formatDate(data.date, L)} · ${t("dayWise")}`,
          present: t("present"),
          absent: t("absent"),
          total: t("total"),
          hint: t("hint"),
          save: data.session ? t("update") : t("save"),
          saving: t("saving"),
          statusPresent: tc("status.present"),
          statusAbsent: tc("status.absent"),
          houses: { red: tc("houses.red"), blue: tc("houses.blue"), green: tc("houses.green"), yellow: tc("houses.yellow") },
          houseSuffix: tc("house", { house: "{house}" }),
        }}
      />
    </MobileShell>
  );
}
