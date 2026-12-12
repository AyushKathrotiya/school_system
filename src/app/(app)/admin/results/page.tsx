import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listExams } from "@/lib/services/exams";
import { listClasses } from "@/lib/services/classes";
import { getSchoolSetup } from "@/lib/services/school";
import { fmtDateTime, OfficeHeader, OfficePage } from "@/components/office/office-page";
import { CreateExamForm } from "@/components/office/office-forms";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";
import { EXAM_STATUS as STATUS } from "@/components/office/exam-status";

export const metadata = { title: "Exams & results" };

export default function Page() {
  return (
    <OfficePage>
      <Results />
    </OfficePage>
  );
}

async function Results() {
  const me = await requireUser(["admin", "principal"]);
  const [exams, classes, setup] = await Promise.all([listExams(me), listClasses(me), getSchoolSetup(me)]);
  const grades = [...new Set(classes.map((c) => c.grade))];
  return (
    <>
      <OfficeHeader title="Exams & results" subtitle={`Academic year ${setup.year.name}. Parents see a result only after you publish it.`} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section className="min-w-0">
          {exams.length === 0 ? (
            <Empty>No exams yet. Create the first one with the form.</Empty>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
              {exams.map((e) => (
                <li key={e.id}>
                  <Link href={`/admin/results/${e.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-tint">
                    <span className="octagon flex h-10 w-10 shrink-0 items-center justify-center bg-soft text-sm font-bold text-primary">{e.grade}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">
                        Std {e.grade}: {e.name}
                        {e.isAnnual && <span className="ml-2 text-xs font-medium text-muted">Annual</span>}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {e.source === "upload" ? "Report card PDFs" : "Marks entered by teachers"}
                        {e.publishedAt ? `, published ${fmtDateTime(e.publishedAt)}` : ""}
                      </span>
                    </span>
                    <Pill tone={STATUS[e.status].tone}>{e.source === "upload" && e.status !== "published" ? "Collecting PDFs" : STATUS[e.status].label}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="h-fit rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
          <h2 className="!mt-0">New exam</h2>
          {grades.length ? <CreateExamForm grades={grades} subjects={setup.subjects} /> : <p className="text-muted">Add classes first.</p>}
        </aside>
      </div>
    </>
  );
}
