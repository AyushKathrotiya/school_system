/**
 * Results uploaded as ready-made PDFs (R6, D-027), for exams the school does not enter marks for.
 * Flow: office creates an "upload" exam for a standard → drops in one PDF per student, named by class
 * and roll number (7B_12.pdf, 7-B-12.pdf) or by admission number (PGV1012.pdf) → reviews the matches
 * and fixes any unmatched file by hand → saves → publishes (parents notified, see only their child's PDF).
 * A wrong PDF is replaced by uploading it again; one student's result can be withheld (setResultWithheld).
 */
import { and, asc, eq } from "drizzle-orm";
import { classes, examResults, exams, studentEnrollments, students } from "@/db/schema";
import type { Tx, UserContext } from "@/lib/db";
import { deleteFile, MB, putFile, sniff, type Upload } from "@/lib/storage";
import { audit, clean, ServiceError, staffTx } from "./common";
import { className } from "./classes";
import { currentYear } from "./school";

const MAX_FILES = 200;
const MAX_SIZE = 5 * MB;

/** "Sr. KG" / "sr kg" / "07" → comparable key. */
const gradeKey = (g: string) => g.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^0+(?=\d)/, "");
const admKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function createUploadExam(user: UserContext, input: { grade: string; name: string; isAnnual?: boolean }) {
  const grade = clean(input.grade);
  const name = clean(input.name);
  if (!grade || !name) throw new ServiceError("invalid", "Standard and exam name are required.");
  return staffTx(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    const [hasClass] = await tx.select({ id: classes.id }).from(classes).where(and(eq(classes.academicYearId, year.id), eq(classes.grade, grade))).limit(1);
    if (!hasClass) throw new ServiceError("invalid", `There is no Std ${grade} class this year.`);
    const [e] = await tx
      .insert(exams)
      .values({ schoolId: user.schoolId, academicYearId: year.id, grade, name, isAnnual: input.isAnnual ?? false, source: "upload", createdBy: user.id })
      .returning({ id: exams.id });
    await audit(tx, user, "exam.create", "exam", e.id, { grade, name, source: "upload" });
    return e.id;
  }).catch((e) => {
    if (e instanceof ServiceError && e.code === "conflict") throw new ServiceError("conflict", "This exam already exists for that standard.");
    throw e;
  });
}

type RosterRow = { studentId: string; name: string; classId: string; className: string; section: string; rollNo: number | null; admissionNo: string };

async function loadUploadExam(tx: Tx, examId: string) {
  const [exam] = await tx.select().from(exams).where(eq(exams.id, examId));
  if (!exam) throw new ServiceError("not_found", "Exam not found.");
  if (exam.source !== "upload") throw new ServiceError("invalid", "This exam's results are computed from marks; PDFs cannot be uploaded for it.");
  const roster: RosterRow[] = (
    await tx
      .select({
        studentId: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        admissionNo: students.admissionNo,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        rollNo: studentEnrollments.rollNo,
      })
      .from(studentEnrollments)
      .innerJoin(students, eq(students.id, studentEnrollments.studentId))
      .innerJoin(classes, eq(classes.id, studentEnrollments.classId))
      .where(and(eq(classes.academicYearId, exam.academicYearId), eq(classes.grade, exam.grade), eq(students.status, "active")))
      .orderBy(asc(classes.section), asc(studentEnrollments.rollNo))
  ).map((r) => ({ studentId: r.studentId, name: `${r.firstName} ${r.lastName}`, classId: r.classId, className: className(r), section: r.section, rollNo: r.rollNo, admissionNo: r.admissionNo }));
  return { exam, roster };
}

export type FileMatch =
  | { fileName: string; ok: true; studentId: string; name: string; className: string; rollNo: number | null; by: "roll" | "admission" | "manual" }
  | { fileName: string; ok: false; reason: string };

/** Work out which student each file belongs to. Pure: nothing is saved. */
export function matchFiles(examGrade: string, roster: RosterRow[], files: Upload[], assign: Record<string, string> = {}): FileMatch[] {
  const out: FileMatch[] = [];
  const claimed = new Map<string, string>(); // studentId -> fileName
  for (const f of files) {
    const fileName = f.name;
    const base = fileName.replace(/\.[^.]+$/, "").trim();
    let row: RosterRow | undefined;
    let by: "roll" | "admission" | "manual" = "roll";
    let reason = "Name the file like 7B_12.pdf (class and roll number) or by admission number.";
    if (assign[fileName]) {
      row = roster.find((r) => r.studentId === assign[fileName]);
      by = "manual";
      if (!row) reason = "The chosen student is not in this standard.";
    } else {
      // <grade><section><roll>, separators optional: 7B_12, 7-B-12, Std 7 B 12, SrKG-A-3
      const m = base.match(/^(?:std\.?\s*)?(.+?)[\s_-]*([A-Za-z])[\s_-]*(?:roll\s*(?:no\.?)?\s*)?(\d{1,3})$/i);
      if (m && gradeKey(m[1]) === gradeKey(examGrade)) {
        const section = m[2].toUpperCase();
        const roll = Number(m[3]);
        row = roster.find((r) => r.section.toUpperCase() === section && r.rollNo === roll);
        if (!row) reason = `No student with roll number ${roll} in ${examGrade}-${section}.`;
      } else if (m && gradeKey(m[1]) !== gradeKey(examGrade) && /^\d+$|kg|nursery/i.test(m[1])) {
        reason = `This file is for Std ${m[1]}, but the exam is for Std ${examGrade}.`;
      }
      if (!row) {
        const byAdm = roster.find((r) => admKey(r.admissionNo) === admKey(base));
        if (byAdm) {
          row = byAdm;
          by = "admission";
        }
      }
    }
    if (!row) {
      out.push({ fileName, ok: false, reason });
      continue;
    }
    if (f.data.length > MAX_SIZE) {
      out.push({ fileName, ok: false, reason: "The file is larger than 5 MB." });
      continue;
    }
    if (sniff(f.data) !== "pdf") {
      out.push({ fileName, ok: false, reason: "This is not a PDF file." });
      continue;
    }
    const prev = claimed.get(row.studentId);
    if (prev) {
      out.push({ fileName, ok: false, reason: `${row.name} already has a file in this upload (${prev}).` });
      continue;
    }
    claimed.set(row.studentId, fileName);
    out.push({ fileName, ok: true, studentId: row.studentId, name: row.name, className: row.className, rollNo: row.rollNo, by });
  }
  return out;
}

function checkBatch(files: Upload[]) {
  if (!files.length) throw new ServiceError("invalid", "Choose the result PDFs to upload.");
  if (files.length > MAX_FILES) throw new ServiceError("invalid", `Upload at most ${MAX_FILES} files at a time.`);
  if (new Set(files.map((f) => f.name)).size !== files.length) throw new ServiceError("invalid", "Two files have the same name.");
}

/** Review step (RES-02): matched and unmatched files, students still without a result. */
export async function previewResultFiles(user: UserContext, examId: string, files: Upload[], assign: Record<string, string> = {}) {
  checkBatch(files);
  return staffTx(user, async (tx) => {
    const { exam, roster } = await loadUploadExam(tx, examId);
    const matches = matchFiles(exam.grade, roster, files, assign);
    const existing = new Set((await tx.select({ id: examResults.studentId }).from(examResults).where(eq(examResults.examId, examId))).map((r) => r.id));
    const covered = new Set([...existing, ...matches.flatMap((m) => (m.ok ? [m.studentId] : []))]);
    return {
      matches: matches.map((m) => (m.ok ? { ...m, replaces: existing.has(m.studentId) } : m)),
      missing: roster.filter((r) => !covered.has(r.studentId)).map((r) => ({ studentId: r.studentId, name: r.name, className: r.className, rollNo: r.rollNo })),
      students: roster.map((r) => ({ studentId: r.studentId, name: r.name, className: r.className, rollNo: r.rollNo })),
    };
  });
}

/**
 * Save the matched files. Unmatched files are skipped (listed in the result). Re-uploading a student's
 * file replaces it, also after publishing (RES-08): parents then see the corrected PDF.
 */
export async function saveResultFiles(user: UserContext, examId: string, files: Upload[], assign: Record<string, string> = {}) {
  checkBatch(files);
  const plan = await staffTx(user, async (tx) => {
    const { exam, roster } = await loadUploadExam(tx, examId);
    const matches = matchFiles(exam.grade, roster, files, assign);
    const ok = matches.filter((m): m is Extract<FileMatch, { ok: true }> => m.ok);
    for (const m of ok) {
      const row = roster.find((r) => r.studentId === m.studentId)!;
      const key = `results/${examId}/${m.studentId}.pdf`;
      await tx
        .insert(examResults)
        .values({ examId, studentId: m.studentId, classId: row.classId, fileKey: key })
        .onConflictDoUpdate({ target: [examResults.examId, examResults.studentId], set: { fileKey: key, classId: row.classId, computedAt: new Date() } });
    }
    await audit(tx, user, "result.upload", "exam", examId, { saved: ok.length, skipped: matches.length - ok.length, published: exam.status === "published" });
    return { ok, skipped: matches.filter((m) => !m.ok) };
  });
  // Storage is not transactional: write after the rows commit (same key, so a retry overwrites).
  const byName = new Map(files.map((f) => [f.name, f.data]));
  for (const m of plan.ok) await putFile(`results/${examId}/${m.studentId}.pdf`, byName.get(m.fileName)!, "application/pdf");
  return { saved: plan.ok.length, skipped: plan.skipped };
}

/** Remove one uploaded result (e.g. a file put against the wrong student). */
export async function removeResultFile(user: UserContext, examId: string, studentId: string) {
  const key = await staffTx(user, async (tx) => {
    await loadUploadExam(tx, examId);
    const r = await tx.delete(examResults).where(and(eq(examResults.examId, examId), eq(examResults.studentId, studentId))).returning({ key: examResults.fileKey });
    if (!r.length) throw new ServiceError("not_found", "No result for this student in this exam.");
    await audit(tx, user, "result.remove", "exam", examId, { studentId });
    return r[0].key;
  });
  if (key) await deleteFile(key);
}
