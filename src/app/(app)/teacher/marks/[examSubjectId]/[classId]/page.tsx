import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getMarkSheet } from "@/lib/services/exams";
import { ServiceError } from "@/lib/services/common";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Empty } from "@/components/ui/bits";
import { MarkSheet } from "@/components/marks/mark-sheet";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Marks" };
type P = Promise<{ examSubjectId: string; classId: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: P }) {
  const user = await requireUser(["teacher"]);
  const { examSubjectId, classId } = await params;
  const L = user.preferredLanguage;
  const t = getT(L, "marks");
  const tc = getT(L, "common");
  const sheet = isUuid(examSubjectId) && isUuid(classId) ? await getMarkSheet(user, examSubjectId, classId).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  return (
    <MobileShell user={user}>
      <SubHeader
        title={sheet ? `${sheet.subject} · ${sheet.className}` : t("title")}
        subtitle={sheet ? `${sheet.exam.name} · ${t("outOf", { max: sheet.maxMarks })}` : undefined}
        back={{ href: "/teacher/marks", label: t("title") }}
      />
      <ScreenBody>
        {!sheet ? (
          <Empty>{tc("notFound")}</Empty>
        ) : (
          <>
            {!sheet.editable && <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn-ink">{t("locked")}</p>}
            <MarkSheet
              examSubjectId={examSubjectId}
              classId={classId}
              maxMarks={sheet.maxMarks}
              rows={sheet.rows}
              editable={sheet.editable}
              labels={{ save: t("save"), saving: tc("saving"), outOf: t("outOf", { max: sheet.maxMarks }), unsaved: t("unsaved"), hint: t("hint") }}
            />
          </>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
