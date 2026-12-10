import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getTeacherDay } from "@/lib/attendance";
import { formatDate, getT } from "@/lib/i18n";
import { hourIST } from "@/lib/dates";
import { MobileShell, ScreenHeader } from "@/components/shell/mobile-shell";
import { Card, SectionTitle } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { IconCheck, IconMegaphone, IconUpload, IconUsers } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Teacher" };

export default function TeacherHomePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <TeacherHome />
    </Suspense>
  );
}

async function TeacherHome() {
  const user = await requireUser(["teacher"]);
  const day = await getTeacherDay(user);
  const t = getT(user.preferredLanguage, "teacher");
  const h = hourIST();
  const greeting = h < 12 ? t("greeting.morning") : h < 17 ? t("greeting.afternoon") : t("greeting.evening");
  const markedCount = day.classes.filter((c) => c.session).length;
  const next = day.classes.find((c) => !c.session);

  return (
    <MobileShell user={user}>
      <ScreenHeader>
        <p className="text-sm text-white/80">{greeting}</p>
        <h1 className="text-2xl font-bold">{user.name}</h1>
        <p className="mt-0.5 text-sm text-white/80">
          {day.classTeacherOf.length > 0 && <>{t("classTeacherOf", { name: day.classTeacherOf.join(", ") })} · </>}
          {formatDate(day.date, user.preferredLanguage)}
        </p>
      </ScreenHeader>

      <div className="-mt-12 px-4">
        <Card className="grid grid-cols-3 divide-x divide-line text-center">
          <Stat value={day.classes.length} label={t("periodsToday")} className="text-primary" />
          <Stat value={markedCount} label={t("marked")} className="text-success" />
          <Stat value={day.classes.length - markedCount} label={t("pending")} className="text-[#c99700]" />
        </Card>

        {day.closed && (
          <p className="mt-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-[#7a5d00]">
            {day.closed.kind === "holiday" ? t("holiday", { name: day.closed.name }) : t("sunday")}
          </p>
        )}

        <SectionTitle>{t("todaysClasses")}</SectionTitle>
        <Card className="divide-y divide-line p-0">
          {day.classes.length === 0 && <p className="p-4 text-sm text-muted">{t("noClasses")}</p>}
          {day.classes.map((c) => (
            <Link key={c.classId} href={`/teacher/attendance/${c.classId}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-soft">
              <span className="w-11 text-xs font-medium text-muted">{c.startsAt ?? "—"}</span>
              <span className="flex-1">
                <span className="block text-[15px] font-semibold">{getT(user.preferredLanguage, "common")("classLabel", { name: c.name })}</span>
                <span className="block text-xs text-muted">{c.subject ?? ""}</span>
              </span>
              {c.session ? <Pill tone="success">{t("done")}</Pill> : <Pill tone="warn">{t("markNow")}</Pill>}
            </Link>
          ))}
        </Card>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Quick href={next ? `/teacher/attendance/${next.classId}` : "/teacher/attendance"} icon={<IconCheck className="h-6 w-6" />} label={t("quick.markAttendance")} />
          <Quick href="/teacher/materials" icon={<IconUpload className="h-6 w-6" />} label={t("quick.uploadMaterial")} />
          <Quick href="/teacher/attendance" icon={<IconUsers className="h-6 w-6" />} label={t("quick.myStudents")} />
          <Quick href="/teacher/notices" icon={<IconMegaphone className="h-6 w-6" />} label={t("quick.sendNotice")} />
        </div>
      </div>
    </MobileShell>
  );
}

function Stat({ value, label, className }: { value: number; label: string; className?: string }) {
  return (
    <div className="px-1">
      <p className={`text-2xl font-bold ${className}`}>{value}</p>
      <p className="text-[11px] leading-tight text-muted">{label}</p>
    </div>
  );
}

function Quick({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link href={href} className="flex min-h-20 flex-col justify-between rounded-[var(--radius-card)] bg-white p-4 text-primary shadow-[var(--shadow-card)] active:scale-[0.98]">
      {icon}
      <span className="mt-2 text-sm font-semibold text-ink">{label}</span>
    </Link>
  );
}
