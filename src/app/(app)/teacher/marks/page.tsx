import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { myMarkSheets } from "@/lib/services/exams";
import { getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card, SectionTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { IconChevronRight, IconClipboard } from "@/components/ui/icons";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Marks entry" };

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
  const t = getT(L, "marks");
  const tc = getT(L, "common");
  const sheets = await myMarkSheets(user);
  const exams = [...new Map(sheets.map((s) => [s.examId, s.examName])).entries()];
  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} />
      <ScreenBody>
        {sheets.length === 0 && <Empty icon={<IconClipboard className="h-8 w-8" />}>{t("empty")}</Empty>}
        {exams.map(([examId, examName]) => (
          <section key={examId}>
            <SectionTitle>{examName}</SectionTitle>
            <Card className="divide-y divide-line p-0">
              {sheets
                .filter((s) => s.examId === examId)
                .map((s) => {
                  const pct = s.students ? Math.round((s.entered / s.students) * 100) : 0;
                  return (
                    <Link key={`${s.examSubjectId}-${s.classId}`} href={`/teacher/marks/${s.examSubjectId}/${s.classId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">
                          {s.subject} · {tc("classLabel", { name: s.className })}
                        </span>
                        <span className="mt-1.5 flex items-center gap-2">
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-soft">
                            <span className={`block h-full ${pct === 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                          </span>
                          <span className="text-xs text-muted">{t("progress", { entered: s.entered, students: s.students })}</span>
                        </span>
                      </span>
                      <IconChevronRight className="h-4 w-4 text-muted" />
                    </Link>
                  );
                })}
            </Card>
          </section>
        ))}
      </ScreenBody>
    </MobileShell>
  );
}
