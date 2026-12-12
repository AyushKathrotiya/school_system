import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getExam, listResults, marksProgress } from "@/lib/services/exams";
import { ServiceError } from "@/lib/services/common";
import { isUuid } from "@/lib/ids";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { ExamStep, ResultRowAction, ResultUpload } from "@/components/office/office-forms";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";
import { EXAM_STATUS as STATUS } from "@/components/office/exam-status";

export const metadata = { title: "Exam" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <OfficePage>
      <Exam params={params} />
    </OfficePage>
  );
}

async function Exam({ params }: { params: P }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  const exam = isUuid(id) ? await getExam(me, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  if (!exam) return <Empty>Exam not found.</Empty>;
  const upload = exam.source === "upload";
  const [results, progress] = await Promise.all([listResults(me, exam.id), upload ? Promise.resolve([]) : marksProgress(me, exam.id)]);
  const st = exam.status;
  const steps = upload
    ? ["Upload PDFs", "Publish"]
    : ["Set up", "Teachers enter marks", "Lock and compute", "Publish"];
  const at = upload ? (st === "published" ? 1 : 0) : { draft: 0, open: 1, locked: 2, published: 3 }[st];

  return (
    <>
      <OfficeHeader
        title={`Std ${exam.grade}: ${exam.name}`}
        subtitle={<Link href="/admin/results" className="link">All exams</Link>}
        actions={<Pill tone={STATUS[st].tone}>{STATUS[st].label}</Pill>}
      />

      <ol className="mb-5 grid grid-cols-2 gap-2 md:flex md:gap-0" aria-label="Steps">
        {steps.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2 md:pr-3">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${i < at ? "bg-success text-white" : i === at ? "bg-primary text-white" : "bg-soft text-muted"}`}>
              {i < at ? "✓" : i + 1}
            </span>
            <span className={`text-sm ${i === at ? "font-semibold text-ink" : "text-muted"}`}>{s}</span>
            {i < steps.length - 1 && <span className="hidden h-px flex-1 bg-line md:block" />}
          </li>
        ))}
      </ol>

      <section className="mb-6 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
        <h2 className="!mt-0">Next step</h2>
        <NextStep exam={exam} hasResults={results.length > 0} />
      </section>

      {!upload && progress.length > 0 && (
        <section className="mb-6">
          <h2>Marks entered</h2>
          <div className="overflow-x-auto rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
            <table className="plain w-full min-w-[520px] text-sm">
              <thead className="bg-tint text-[12.5px] text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Class</th>
                  {exam.subjects.map((s) => <th key={s.id} className="px-3 py-2.5 text-center font-semibold">{s.name}<span className="block font-normal">/{s.maxMarks}</span></th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {progress.map((c) => (
                  <tr key={c.classId}>
                    <td className="px-4 py-2.5 font-semibold">{c.className}<span className="block text-xs font-normal text-muted">{c.students} students</span></td>
                    {c.subjects.map((s) => {
                      const done = c.students > 0 && s.entered >= c.students;
                      return (
                        <td key={s.examSubjectId} className="px-3 py-2.5 text-center">
                          <span className={`inline-flex min-w-14 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${done ? "bg-success-soft text-success" : s.entered ? "bg-warn-soft text-warn-ink" : "bg-soft text-muted"}`}>
                            {s.entered}/{c.students}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <h2>{upload ? "Report cards" : "Results"}</h2>
      {results.length === 0 ? (
        <Empty>{upload ? "No report cards uploaded yet." : "Results appear here once you compute them."}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
          <table className="plain w-full min-w-[640px] text-sm">
            <thead className="bg-tint text-[12.5px] text-muted">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Class</th>
                <th className="px-3 py-2.5 text-left font-semibold">Roll</th>
                <th className="px-3 py-2.5 text-left font-semibold">Student</th>
                {!upload && <th className="px-3 py-2.5 text-right font-semibold">Total</th>}
                {!upload && <th className="px-3 py-2.5 text-right font-semibold">%</th>}
                {!upload && <th className="px-3 py-2.5 text-center font-semibold">Grade</th>}
                {!upload && <th className="px-3 py-2.5 text-center font-semibold">Rank</th>}
                <th className="px-4 py-2.5 text-right font-semibold">Report card</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {results.map((r) => (
                <tr key={r.studentId} className={r.withheld ? "bg-warn-soft/50" : undefined}>
                  <td className="px-4 py-2">{r.grade}-{r.section}</td>
                  <td className="px-3 py-2">{r.rollNo ?? "—"}</td>
                  <td className="px-3 py-2 font-medium">
                    {r.firstName} {r.lastName}
                    {r.withheld && <Pill tone="warn" className="ml-2">Withheld</Pill>}
                    {!upload && r.passed === false && <Pill tone="danger" className="ml-2">Needs improvement</Pill>}
                  </td>
                  {!upload && <td className="px-3 py-2 text-right">{r.total ?? "—"}/{r.maxTotal ?? "—"}</td>}
                  {!upload && <td className="px-3 py-2 text-right">{r.percentage != null ? Number(r.percentage).toFixed(1) : "—"}</td>}
                  {!upload && <td className="px-3 py-2 text-center font-semibold">{r.resultGrade ?? "—"}</td>}
                  {!upload && <td className="px-3 py-2 text-center">{r.rank ?? "—"}</td>}
                  <td className="whitespace-nowrap px-4 py-1.5 text-right">
                    {r.hasFile && <a href={`/files/result/${exam.id}/${r.studentId}`} target="_blank" rel="noopener" className="mr-1 text-[13px] font-medium text-primary underline">PDF</a>}
                    <ResultRowAction examId={exam.id} studentId={r.studentId} op={r.withheld ? "release" : "withhold"} label={r.withheld ? "Release" : "Withhold"} confirm={r.withheld ? undefined : "Hide this result from the parents?"} />
                    {upload && <ResultRowAction examId={exam.id} studentId={r.studentId} op="removeFile" label="Remove" confirm="Remove this report card?" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

type ExamInfo = Awaited<ReturnType<typeof getExam>>;

function NextStep({ exam, hasResults }: { exam: ExamInfo; hasResults: boolean }) {
  const id = exam.id;
  const del = <ExamStep examId={id} op="delete" label="Delete exam" confirm="Delete this exam with all its marks and results?" tone="danger" />;
  if (exam.source === "upload") {
    return (
      <div className="space-y-4">
        <ResultUpload examId={id} grade={exam.grade} />
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {exam.status === "published" ? (
            <ExamStep examId={id} op="status" status="locked" label="Unpublish" confirm="Hide these results from parents again?" tone="light" />
          ) : (
            <ExamStep examId={id} op="publish" label="Publish to parents" confirm="Publish now? Parents will be notified." tone="gold" />
          )}
          {exam.status !== "published" && del}
        </div>
        {!hasResults && exam.status !== "published" && <p className="text-sm text-muted">Upload at least one report card before publishing.</p>}
      </div>
    );
  }
  switch (exam.status) {
    case "draft":
      return (
        <div className="space-y-3">
          <p className="text-muted">Subjects: {exam.subjects.map((s) => `${s.name} (${s.maxMarks})`).join(", ") || "none"}. Open the exam so subject teachers can enter marks in their app.</p>
          <div className="flex flex-wrap gap-2">
            <ExamStep examId={id} op="status" status="open" label="Open for marks" />
            {del}
          </div>
        </div>
      );
    case "open":
      return (
        <div className="space-y-3">
          <p className="text-muted">Teachers can enter marks now. When every class is complete, lock the exam so marks cannot change.</p>
          <div className="flex flex-wrap gap-2">
            <ExamStep examId={id} op="status" status="locked" label="Lock marks" confirm="Lock marks? Teachers will not be able to change them." />
            <ExamStep examId={id} op="status" status="draft" label="Close for now" tone="light" />
          </div>
        </div>
      );
    case "locked":
      return (
        <div className="space-y-3">
          <p className="text-muted">{hasResults ? "Results are ready. Check them below, then publish to parents." : "Compute the results and report cards from the marks."}</p>
          <div className="flex flex-wrap gap-2">
            <ExamStep examId={id} op="compute" label={hasResults ? "Compute again" : "Compute results"} tone={hasResults ? "light" : "primary"} />
            {hasResults && <ExamStep examId={id} op="publish" label="Publish to parents" confirm="Publish now? Parents will be notified." tone="gold" />}
            <ExamStep examId={id} op="status" status="open" label="Reopen marks" confirm="Reopen marks? Computed results will be cleared." tone="light" />
          </div>
        </div>
      );
    default:
      return (
        <div className="space-y-3">
          <p className="text-muted">Parents can see these results and download the report cards.</p>
          <ExamStep examId={id} op="status" status="locked" label="Unpublish" confirm="Hide these results from parents again?" tone="light" />
        </div>
      );
  }
}
