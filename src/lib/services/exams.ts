/**
 * Exams, marks and results (D-018).
 * Flow: office creates an exam for a standard (draft) → opens it for marks entry → teachers enter
 * marks for their classes and subjects → office locks it → computes results (totals, grades, rank,
 * report card PDFs) → publishes (parents notified, see their child's PDF).
 */
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import {
  academicYears,
  teacherAssignments,
  attendanceRecords,
  attendanceSessions,
  classes,
  examResults,
  exams,
  examSubjects,
  marks,
  schools,
  studentEnrollments,
  students,
  subjects,
  type ExamStatus,
  type MarkStatus,
  type SchoolSettings,
} from "@/db/schema";
import { withUser, type Tx, type UserContext } from "@/lib/db";
import { deleteFile, putFile } from "@/lib/storage";
import { renderReportCard } from "@/lib/pdf/report-card";
import { audit, clean, mapPgErrors, ServiceError, staffTx } from "./common";
import { computeOutcome, rankStudents, rules, type SubjectMark } from "./grading";
import { className, gradeSortKey } from "./classes";
import { currentYear } from "./school";

export type ExamSubjectInput = { subjectId: string; maxMarks: number };

function checkSubjects(list: ExamSubjectInput[]) {
  if (!list.length) throw new ServiceError("invalid", "Add at least one subject.");
  const seen = new Set<string>();
  for (const s of list) {
    if (seen.has(s.subjectId)) throw new ServiceError("invalid", "A subject is listed twice.");
    seen.add(s.subjectId);
    if (!Number.isInteger(s.maxMarks) || s.maxMarks < 1 || s.maxMarks > 1000) throw new ServiceError("invalid", "Maximum marks must be a whole number from 1 to 1000.");
  }
}

export async function createExam(user: UserContext, input: { grade: string; name: string; isAnnual?: boolean; subjects: ExamSubjectInput[] }) {
  const grade = clean(input.grade);
  const name = clean(input.name);
  if (!grade || !name) throw new ServiceError("invalid", "Standard and exam name are required.");
  checkSubjects(input.subjects);
  return staffTx(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    const [hasClass] = await tx.select({ id: classes.id }).from(classes).where(and(eq(classes.academicYearId, year.id), eq(classes.grade, grade))).limit(1);
    if (!hasClass) throw new ServiceError("invalid", `There is no Std ${grade} class this year.`);
    const [e] = await tx
      .insert(exams)
      .values({ schoolId: user.schoolId, academicYearId: year.id, grade, name, isAnnual: input.isAnnual ?? false, createdBy: user.id })
      .returning({ id: exams.id });
    await tx.insert(examSubjects).values(input.subjects.map((s, i) => ({ examId: e.id, subjectId: s.subjectId, maxMarks: s.maxMarks, sortOrder: i })));
    await audit(tx, user, "exam.create", "exam", e.id, { grade, name });
    return e.id;
  }).catch((e) => {
    if (e instanceof ServiceError && e.code === "conflict") throw new ServiceError("conflict", "This exam already exists for that standard.");
    throw e;
  });
}

/** Change subjects / max marks. Only before results are computed; removing a subject deletes its marks. */
export async function setExamSubjects(user: UserContext, examId: string, list: ExamSubjectInput[]) {
  checkSubjects(list);
  return staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    if (exam.status === "locked" || exam.status === "published") throw new ServiceError("invalid", "Reopen the exam before changing its subjects.");
    const existing = await tx.select().from(examSubjects).where(eq(examSubjects.examId, examId));
    const keep = new Set(list.map((s) => s.subjectId));
    const gone = existing.filter((e) => !keep.has(e.subjectId)).map((e) => e.id);
    if (gone.length) await tx.delete(examSubjects).where(inArray(examSubjects.id, gone));
    for (const [i, s] of list.entries()) {
      const old = existing.find((e) => e.subjectId === s.subjectId);
      if (old) {
        const [over] = await tx.select({ n: count() }).from(marks).where(and(eq(marks.examSubjectId, old.id), sql`${marks.marks} > ${s.maxMarks}`));
        if (over.n > 0) throw new ServiceError("invalid", `Some marks are above ${s.maxMarks}. Correct them first.`);
        await tx.update(examSubjects).set({ maxMarks: s.maxMarks, sortOrder: i }).where(eq(examSubjects.id, old.id));
      } else {
        await tx.insert(examSubjects).values({ examId, subjectId: s.subjectId, maxMarks: s.maxMarks, sortOrder: i });
      }
    }
    await audit(tx, user, "exam.subjects", "exam", examId, { subjects: list.length });
  });
}

async function loadExam(tx: Tx, examId: string) {
  const [e] = await tx.select().from(exams).where(eq(exams.id, examId));
  if (!e) throw new ServiceError("not_found", "Exam not found.");
  return e;
}

const TRANSITIONS: Record<ExamStatus, ExamStatus[]> = {
  draft: ["open"],
  open: ["locked", "draft"],
  locked: ["open"], // publish goes through publishExam()
  published: ["locked"], // "unpublish" (hides from parents again)
};

export async function setExamStatus(user: UserContext, examId: string, status: ExamStatus) {
  return staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    if (exam.source === "upload" && status === "open") throw new ServiceError("invalid", "This exam's results are uploaded as PDFs; there are no marks to enter.");
    if (!TRANSITIONS[exam.status].includes(status)) throw new ServiceError("invalid", `An exam that is ${exam.status} cannot be set to ${status}.`);
    if (status === "open" && exam.status === "locked") await tx.delete(examResults).where(eq(examResults.examId, examId)); // results are stale once marks can change
    await tx.update(exams).set({ status, publishedAt: status === "locked" ? null : exam.publishedAt }).where(eq(exams.id, examId));
    await audit(tx, user, `exam.${status}`, "exam", examId);
  });
}

export async function deleteExam(user: UserContext, examId: string) {
  return staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    if (exam.status === "published") throw new ServiceError("invalid", "Unpublish the exam before deleting it.");
    const files = await tx.select({ key: examResults.fileKey }).from(examResults).where(eq(examResults.examId, examId));
    await tx.delete(exams).where(eq(exams.id, examId));
    await audit(tx, user, "exam.delete", "exam", examId, { name: exam.name, grade: exam.grade });
    return files.map((f) => f.key).filter((k): k is string => !!k);
  }).then(async (keys) => {
    await Promise.all(keys.map((k) => deleteFile(k)));
  });
}

/** Exams visible to the user (office: all; teachers/parents: their school's, RLS-scoped). */
export async function listExams(user: UserContext, filter: { yearId?: string } = {}) {
  return withUser(user, async (tx) => {
    const yearId = filter.yearId ?? (await currentYear(tx, user.schoolId)).id;
    const rows = await tx
      .select({ id: exams.id, grade: exams.grade, name: exams.name, isAnnual: exams.isAnnual, source: exams.source, status: exams.status, publishedAt: exams.publishedAt, createdAt: exams.createdAt })
      .from(exams)
      .where(eq(exams.academicYearId, yearId))
      .orderBy(asc(exams.createdAt));
    return rows.sort((a, b) => gradeSortKey(a.grade) - gradeSortKey(b.grade));
  });
}

export async function getExam(user: UserContext, examId: string) {
  return withUser(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    const subs = await tx
      .select({ id: examSubjects.id, subjectId: examSubjects.subjectId, name: subjects.name, maxMarks: examSubjects.maxMarks })
      .from(examSubjects)
      .innerJoin(subjects, eq(subjects.id, examSubjects.subjectId))
      .where(eq(examSubjects.examId, examId))
      .orderBy(asc(examSubjects.sortOrder));
    const cls = await tx
      .select({ id: classes.id, grade: classes.grade, section: classes.section })
      .from(classes)
      .where(and(eq(classes.academicYearId, exam.academicYearId), eq(classes.grade, exam.grade)))
      .orderBy(asc(classes.section));
    return { ...exam, subjects: subs, classes: cls.map((c) => ({ ...c, name: className(c) })) };
  });
}

/** Students of a class (by enrolment in that class's year), active only, in roll order. */
async function classRoster(tx: Tx, classId: string) {
  return tx
    .select({ id: students.id, firstName: students.firstName, lastName: students.lastName, rollNo: studentEnrollments.rollNo, admissionNo: students.admissionNo, dob: students.dob })
    .from(studentEnrollments)
    .innerJoin(students, eq(students.id, studentEnrollments.studentId))
    .where(and(eq(studentEnrollments.classId, classId), eq(students.status, "active")))
    .orderBy(asc(studentEnrollments.rollNo), asc(students.firstName));
}

/** Mark sheet for one class and one subject (teachers: only their own; RLS decides). */
export async function getMarkSheet(user: UserContext, examSubjectId: string, classId: string) {
  return withUser(user, async (tx) => {
    const [es] = await tx
      .select({ id: examSubjects.id, examId: examSubjects.examId, maxMarks: examSubjects.maxMarks, subject: subjects.name, examName: exams.name, status: exams.status, grade: exams.grade, yearId: exams.academicYearId })
      .from(examSubjects)
      .innerJoin(exams, eq(exams.id, examSubjects.examId))
      .innerJoin(subjects, eq(subjects.id, examSubjects.subjectId))
      .where(eq(examSubjects.id, examSubjectId));
    if (!es) throw new ServiceError("not_found", "Exam subject not found.");
    const [cls] = await tx.select().from(classes).where(eq(classes.id, classId));
    if (!cls || cls.grade !== es.grade || cls.academicYearId !== es.yearId) throw new ServiceError("not_found", "That class does not take this exam.");
    const roster = await classRoster(tx, classId);
    const existing = roster.length
      ? await tx.select().from(marks).where(and(eq(marks.examSubjectId, examSubjectId), inArray(marks.studentId, roster.map((r) => r.id))))
      : [];
    const byStudent = new Map(existing.map((m) => [m.studentId, m]));
    if (user.role === "teacher" && roster.length === 0) throw new ServiceError("forbidden", "This is not one of your classes.");
    return {
      exam: { id: es.examId, name: es.examName, status: es.status },
      subject: es.subject,
      maxMarks: es.maxMarks,
      className: className(cls),
      editable: es.status === "open",
      rows: roster.map((r) => ({ ...r, marks: byStudent.get(r.id)?.marks ?? null, status: byStudent.get(r.id)?.status ?? null })),
    };
  });
}

export type MarkEntry = { studentId: string; marks: number | null; status: MarkStatus };

/** Parse a cell typed by a teacher: "45", "45.5", "AB" (absent), "EX" (exempt), "" (not entered). */
export function parseMarkCell(raw: string, maxMarks: number): { marks: number | null; status: MarkStatus } | null | "invalid" {
  const v = raw.trim().toUpperCase();
  if (!v) return null;
  if (v === "AB" || v === "A") return { marks: null, status: "absent" };
  if (v === "EX" || v === "E") return { marks: null, status: "exempt" };
  if (!/^\d{1,4}(\.5|\.0)?$/.test(v)) return "invalid";
  const n = Number(v);
  if (n < 0 || n > maxMarks) return "invalid";
  return { marks: n, status: "scored" };
}

/** Save marks for one subject + class. Teachers can only write while the exam is open (RLS). */
export async function saveMarks(user: UserContext, examSubjectId: string, classId: string, entries: MarkEntry[]) {
  if (user.role !== "teacher" && user.role !== "admin" && user.role !== "principal") throw new ServiceError("forbidden", "Only teachers and the office can enter marks.");
  return mapPgErrors(() =>
    withUser(user, async (tx) => {
      const sheet = await tx
        .select({ maxMarks: examSubjects.maxMarks, status: exams.status, examId: exams.id })
        .from(examSubjects)
        .innerJoin(exams, eq(exams.id, examSubjects.examId))
        .where(eq(examSubjects.id, examSubjectId));
      if (!sheet.length) throw new ServiceError("not_found", "Exam subject not found.");
      const { maxMarks, status, examId } = sheet[0];
      if (status !== "open") throw new ServiceError("invalid", status === "draft" ? "The office has not opened this exam for marks yet." : "Marks for this exam are locked.");
      const roster = new Set((await classRoster(tx, classId)).map((r) => r.id));
      if (!roster.size && user.role === "teacher") throw new ServiceError("forbidden", "This is not one of your classes.");
      for (const e of entries) {
        if (!roster.has(e.studentId)) throw new ServiceError("invalid", "A student is not in this class.");
        if (e.status === "scored" && (e.marks == null || e.marks < 0 || e.marks > maxMarks || (e.marks * 2) % 1 !== 0)) {
          throw new ServiceError("invalid", `Marks must be between 0 and ${maxMarks} (halves allowed).`);
        }
      }
      for (const e of entries) {
        await tx
          .insert(marks)
          .values({ examSubjectId, studentId: e.studentId, marks: e.status === "scored" ? e.marks : null, status: e.status, enteredBy: user.id })
          .onConflictDoUpdate({
            target: [marks.examSubjectId, marks.studentId],
            set: { marks: e.status === "scored" ? e.marks : null, status: e.status, enteredBy: user.id, updatedAt: new Date() },
          });
      }
      await audit(tx, user, "marks.save", "exam", examId, { examSubjectId, classId, count: entries.length });
      return entries.length;
    }),
  );
}

/** Office overview: per class and subject, how many marks are entered. */
export async function marksProgress(user: UserContext, examId: string) {
  return staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    const subs = await tx.select({ id: examSubjects.id, name: subjects.name }).from(examSubjects).innerJoin(subjects, eq(subjects.id, examSubjects.subjectId)).where(eq(examSubjects.examId, examId)).orderBy(asc(examSubjects.sortOrder));
    const cls = await tx.select().from(classes).where(and(eq(classes.academicYearId, exam.academicYearId), eq(classes.grade, exam.grade))).orderBy(asc(classes.section));
    const out = [];
    for (const c of cls) {
      const roster = (await classRoster(tx, c.id)).map((r) => r.id);
      const entered = roster.length && subs.length
        ? await tx
            .select({ examSubjectId: marks.examSubjectId, n: count() })
            .from(marks)
            .where(and(inArray(marks.examSubjectId, subs.map((s) => s.id)), inArray(marks.studentId, roster)))
            .groupBy(marks.examSubjectId)
        : [];
      const m = new Map(entered.map((e) => [e.examSubjectId, e.n]));
      out.push({ classId: c.id, className: className(c), students: roster.length, subjects: subs.map((s) => ({ examSubjectId: s.id, name: s.name, entered: m.get(s.id) ?? 0 })) });
    }
    return out;
  });
}

/**
 * Compute results for a locked exam and generate every report card PDF. Refuses if any mark is
 * missing (lists which). Safe to run again.
 */
export async function computeResults(user: UserContext, examId: string) {
  const prepared = await staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    if (exam.source === "upload") throw new ServiceError("invalid", "This exam's results are uploaded as PDFs, not computed from marks.");
    if (exam.status !== "locked") throw new ServiceError("invalid", "Lock the exam (stop marks entry) before computing results.");
    const [school] = await tx.select().from(schools).where(eq(schools.id, user.schoolId));
    const [year] = await tx.select().from(academicYears).where(eq(academicYears.id, exam.academicYearId));
    const r = rules(school.settings as SchoolSettings);
    const subs = await tx
      .select({ id: examSubjects.id, subjectId: examSubjects.subjectId, name: subjects.name, maxMarks: examSubjects.maxMarks })
      .from(examSubjects)
      .innerJoin(subjects, eq(subjects.id, examSubjects.subjectId))
      .where(eq(examSubjects.examId, examId))
      .orderBy(asc(examSubjects.sortOrder));
    const cls = await tx.select().from(classes).where(and(eq(classes.academicYearId, exam.academicYearId), eq(classes.grade, exam.grade))).orderBy(asc(classes.section));

    const missing: string[] = [];
    const results: (typeof examResults.$inferInsert)[] = [];
    const cards: { key: string; input: Parameters<typeof renderReportCard>[0] }[] = [];
    for (const c of cls) {
      const roster = await classRoster(tx, c.id);
      if (!roster.length) continue;
      const all = await tx.select().from(marks).where(and(inArray(marks.examSubjectId, subs.map((s) => s.id)), inArray(marks.studentId, roster.map((s) => s.id))));
      const key = (s: string, es: string) => `${s}:${es}`;
      const byKey = new Map(all.map((m) => [key(m.studentId, m.examSubjectId), m]));
      const attendance = await tx
        .select({
          studentId: attendanceRecords.studentId,
          total: count(),
          present: sql<number>`count(*) filter (where ${attendanceRecords.status} in ('present','late'))`.mapWith(Number),
        })
        .from(attendanceRecords)
        .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
        .where(and(inArray(attendanceRecords.studentId, roster.map((s) => s.id)), sql`${attendanceSessions.date} between ${year.startDate} and ${year.endDate}`))
        .groupBy(attendanceRecords.studentId);
      const att = new Map(attendance.map((a) => [a.studentId, a]));

      const outcomes = roster.map((st) => {
        const sm: SubjectMark[] = subs.map((s) => {
          const m = byKey.get(key(st.id, s.id));
          if (!m) missing.push(`${className(c)} roll ${st.rollNo ?? "-"} ${st.firstName} ${st.lastName}: ${s.name}`);
          return { subjectId: s.subjectId, maxMarks: s.maxMarks, marks: m?.marks ?? null, status: m?.status ?? "scored" };
        });
        return { st, outcome: computeOutcome(sm, r) };
      });
      const ranks = rankStudents(outcomes.map((o) => ({ studentId: o.st.id, percentage: o.outcome.percentage, passed: o.outcome.passed })));
      for (const { st, outcome } of outcomes) {
        const fileKey = `results/${examId}/${st.id}.pdf`;
        results.push({
          examId,
          studentId: st.id,
          classId: c.id,
          total: outcome.total,
          maxTotal: outcome.maxTotal,
          percentage: outcome.percentage,
          grade: outcome.grade,
          passed: outcome.passed,
          rank: ranks.get(st.id) ?? null,
          fileKey,
        });
        const a = att.get(st.id);
        cards.push({
          key: fileKey,
          input: {
            school: { name: school.name, trustName: school.trustName, address: school.address, phone: school.phone, email: school.email, motto: school.motto },
            examName: exam.name,
            yearName: year.name,
            student: { name: `${st.firstName} ${st.lastName}`, className: className(c), rollNo: st.rollNo, admissionNo: st.admissionNo, dob: st.dob },
            subjects: subs.map((s) => ({ name: s.name, maxMarks: s.maxMarks })),
            outcome,
            rank: ranks.get(st.id) ?? null,
            classSize: roster.length,
            attendance: a ? { present: a.present, total: a.total } : null,
            passPercent: r.passPercent,
          },
        });
      }
    }
    if (missing.length) {
      throw new ServiceError("invalid", `${missing.length} mark(s) are missing, e.g. ${missing.slice(0, 5).join("; ")}. Reopen the exam so teachers can complete them, or enter AB / EX.`);
    }
    await tx.delete(examResults).where(eq(examResults.examId, examId));
    if (results.length) await tx.insert(examResults).values(results);
    await audit(tx, user, "exam.compute", "exam", examId, { students: results.length });
    return { cards, results };
  });
  // Files are written after the transaction commits (storage is not transactional).
  for (const c of prepared.cards) await putFile(c.key, await renderReportCard(c.input));
  const passed = prepared.results.filter((x) => x.passed).length;
  return { students: prepared.results.length, passed, failed: prepared.results.length - passed };
}

/** Publish: parents can now see the result. The caller queues the parent alerts. */
export async function publishExam(user: UserContext, examId: string) {
  return staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    const ready = exam.source === "upload" ? exam.status === "draft" || exam.status === "locked" : exam.status === "locked";
    if (!ready) throw new ServiceError("invalid", exam.source === "upload" ? "This exam is already published." : "Lock the exam and compute results before publishing.");
    const [n] = await tx.select({ n: count() }).from(examResults).where(eq(examResults.examId, examId));
    if (!n.n) throw new ServiceError("invalid", exam.source === "upload" ? "Upload the result PDFs before publishing." : "Compute the results before publishing.");
    await tx.update(exams).set({ status: "published", publishedAt: new Date() }).where(eq(exams.id, examId));
    await audit(tx, user, "exam.publish", "exam", examId, { students: n.n });
    return n.n;
  });
}

/** Results table for the office (or a teacher's own classes, by RLS). */
export async function listResults(user: UserContext, examId: string, classId?: string) {
  return withUser(user, async (tx) =>
    tx
      .select({
        studentId: examResults.studentId,
        firstName: students.firstName,
        lastName: students.lastName,
        rollNo: studentEnrollments.rollNo,
        classId: examResults.classId,
        grade: classes.grade,
        section: classes.section,
        total: examResults.total,
        maxTotal: examResults.maxTotal,
        percentage: examResults.percentage,
        resultGrade: examResults.grade,
        passed: examResults.passed,
        rank: examResults.rank,
        withheld: examResults.withheld,
        hasFile: sql<boolean>`${examResults.fileKey} is not null`,
      })
      .from(examResults)
      .innerJoin(students, eq(students.id, examResults.studentId))
      .innerJoin(classes, eq(classes.id, examResults.classId))
      .leftJoin(studentEnrollments, and(eq(studentEnrollments.studentId, examResults.studentId), eq(studentEnrollments.classId, examResults.classId)))
      .where(classId ? and(eq(examResults.examId, examId), eq(examResults.classId, classId)) : eq(examResults.examId, examId))
      .orderBy(asc(classes.section), asc(studentEnrollments.rollNo)),
  );
}

/** A parent's published results for their children (RLS limits to own children + published). */
export async function myResults(user: UserContext) {
  return withUser(user, async (tx) =>
    tx
      .select({
        examId: exams.id,
        examName: exams.name,
        publishedAt: exams.publishedAt,
        yearName: academicYears.name,
        studentId: students.id,
        firstName: students.firstName,
        percentage: examResults.percentage,
        grade: examResults.grade,
        passed: examResults.passed,
        rank: examResults.rank,
        /** "upload": a ready-made PDF, no marks or grade */
        source: exams.source,
        hasFile: sql<boolean>`${examResults.fileKey} is not null`,
      })
      .from(examResults)
      .innerJoin(exams, eq(exams.id, examResults.examId))
      .innerJoin(academicYears, eq(academicYears.id, exams.academicYearId))
      .innerJoin(students, eq(students.id, examResults.studentId))
      .orderBy(sql`${exams.publishedAt} desc nulls last`),
  );
}

/** For a teacher: every (exam, subject, class) they can fill in now, with progress. */
export async function myMarkSheets(user: UserContext) {
  return withUser(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    const open = await tx
      .select({ examId: exams.id, examName: exams.name, grade: exams.grade, examSubjectId: examSubjects.id, subjectId: examSubjects.subjectId, subject: subjects.name, maxMarks: examSubjects.maxMarks })
      .from(exams)
      .innerJoin(examSubjects, eq(examSubjects.examId, exams.id))
      .innerJoin(subjects, eq(subjects.id, examSubjects.subjectId))
      .where(and(eq(exams.academicYearId, year.id), eq(exams.status, "open"), eq(exams.source, "marks")))
      .orderBy(asc(exams.createdAt), asc(examSubjects.sortOrder));
    if (!open.length) return [];
    const myClasses = await tx.select().from(classes).where(and(eq(classes.academicYearId, year.id), inArray(classes.grade, [...new Set(open.map((o) => o.grade))])));
    const assigns = await tx.select().from(teacherAssignments).where(eq(teacherAssignments.teacherId, user.id));
    const out = [];
    for (const o of open) {
      for (const c of myClasses.filter((c) => c.grade === o.grade)) {
        const mine = c.classTeacherId === user.id || assigns.some((a) => a.classId === c.id && (a.subjectId === o.subjectId || a.subjectId === null));
        if (!mine) continue;
        const roster = (await classRoster(tx, c.id)).map((r) => r.id);
        const [n] = roster.length
          ? await tx.select({ n: count() }).from(marks).where(and(eq(marks.examSubjectId, o.examSubjectId), inArray(marks.studentId, roster)))
          : [{ n: 0 }];
        out.push({ ...o, classId: c.id, className: className(c), students: roster.length, entered: n.n });
      }
    }
    return out;
  });
}

/**
 * Withhold or release one student's result (RES-09). A withheld result stays hidden from parents
 * (RLS) even when the exam is published. Returns true when a published result became visible again,
 * so the caller can queue the parent alert.
 */
export async function setResultWithheld(user: UserContext, examId: string, studentId: string, withheld: boolean) {
  return staffTx(user, async (tx) => {
    const exam = await loadExam(tx, examId);
    const r = await tx
      .update(examResults)
      .set({ withheld })
      .where(and(eq(examResults.examId, examId), eq(examResults.studentId, studentId)))
      .returning({ studentId: examResults.studentId });
    if (!r.length) throw new ServiceError("not_found", "No result for this student in this exam.");
    await audit(tx, user, withheld ? "result.withhold" : "result.release", "exam", examId, { studentId });
    return !withheld && exam.status === "published";
  });
}
