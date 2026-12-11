/**
 * Year-end promotion (D-017, D-018).
 *  1. prepareNextYear: create next academic year + copy this year's classes (next year's names),
 *     class teachers and subject teachers (office can edit them afterwards).
 *  2. Per class, the office reviews a plan: every child defaults to Promoted (or Detained when the
 *     Annual exam result says "not cleared"); exceptions: Detained, Left / TC, Passed out (Std 10).
 *     The plan is saved as enrolments in next year's classes.
 *  3. New admissions can be added straight into next year's classes.
 *  4. Roll numbers for next year: A–Z by surname (editable).
 *  5. startNewYear: switches the current year, moves every child to their new class and roll number,
 *     marks leavers, and deactivates parents with no child left in the school.
 * History stays in student_enrollments, so parents still see past attendance and results.
 */
import { and, asc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import {
  academicYears,
  classes,
  examResults,
  exams,
  studentEnrollments,
  studentGuardians,
  students,
  teacherAssignments,
  users,
  type EnrollmentOutcome,
} from "@/db/schema";
import type { Tx, UserContext } from "@/lib/db";
import { revokeSessions } from "@/lib/auth/revoke";
import { audit, ServiceError, staffTx } from "./common";
import { className, gradeSortKey } from "./classes";
import { currentYear } from "./school";

/** The standard after this one, or null after Std 10 (passed out). */
export function nextGrade(grade: string): string | null {
  const g = grade.trim();
  const pre: Record<string, string> = { nursery: "Jr. KG", playgroup: "Nursery", jrkg: "Sr. KG", lkg: "Sr. KG", srkg: "1", ukg: "1" };
  const k = g.toLowerCase().replace(/[.\s]/g, "");
  if (k in pre) return pre[k];
  const n = parseInt(g.replace(/^std\s*/i, ""), 10);
  if (!Number.isFinite(n)) throw new ServiceError("invalid", `Unknown standard "${grade}".`);
  return n >= 10 ? null : String(n + 1);
}

const isoPlusYear = (d: string) => `${Number(d.slice(0, 4)) + 1}${d.slice(4)}`;
const yearName = (start: string) => `${start.slice(0, 4)}-${String((Number(start.slice(0, 4)) + 1) % 100).padStart(2, "0")}`;

async function nextYearRow(tx: Tx, schoolId: string) {
  const cur = await currentYear(tx, schoolId);
  const [n] = await tx.select().from(academicYears).where(and(eq(academicYears.schoolId, schoolId), eq(academicYears.isCurrent, false), sql`${academicYears.startDate} > ${cur.endDate}`)).orderBy(asc(academicYears.startDate)).limit(1);
  return { cur, next: n ?? null };
}

/** Status of the year-end process for the office screen. */
export async function promotionOverview(user: UserContext) {
  return staffTx(user, async (tx) => {
    const { cur, next } = await nextYearRow(tx, user.schoolId);
    const cls = await tx.select().from(classes).where(eq(classes.academicYearId, cur.id));
    const rows = [];
    for (const c of cls.sort((a, b) => gradeSortKey(a.grade) - gradeSortKey(b.grade) || a.section.localeCompare(b.section))) {
      const [s] = await tx
        .select({ total: sql<number>`count(*)`.mapWith(Number), decided: sql<number>`count(${studentEnrollments.outcome})`.mapWith(Number) })
        .from(studentEnrollments)
        .innerJoin(students, eq(students.id, studentEnrollments.studentId))
        .where(and(eq(studentEnrollments.classId, c.id), eq(students.status, "active")));
      rows.push({ classId: c.id, className: className(c), students: s.total, decided: s.decided });
    }
    const nextClasses = next ? await tx.select().from(classes).where(eq(classes.academicYearId, next.id)) : [];
    return { current: cur, next, classes: rows, nextClasses: nextClasses.map((c) => ({ id: c.id, name: className(c), grade: c.grade, section: c.section })) };
  });
}

/** Create next year and copy classes + teachers. Safe to run again (adds only what is missing). */
export async function prepareNextYear(user: UserContext) {
  return staffTx(user, async (tx) => {
    const found = await nextYearRow(tx, user.schoolId);
    const cur = found.cur;
    let next = found.next;
    if (!next) {
      const start = isoPlusYear(cur.startDate);
      [next] = await tx.insert(academicYears).values({ schoolId: user.schoolId, name: yearName(start), startDate: start, endDate: isoPlusYear(cur.endDate), isCurrent: false }).returning();
    }
    const curClasses = await tx.select().from(classes).where(eq(classes.academicYearId, cur.id));
    const existing = await tx.select().from(classes).where(eq(classes.academicYearId, next.id));
    let created = 0;
    for (const c of curClasses) {
      let target = existing.find((e) => e.grade === c.grade && e.section === c.section);
      if (!target) {
        [target] = await tx.insert(classes).values({ schoolId: user.schoolId, academicYearId: next.id, grade: c.grade, section: c.section, classTeacherId: c.classTeacherId, sortOrder: c.sortOrder }).returning();
        created++;
        const ta = await tx.select().from(teacherAssignments).where(eq(teacherAssignments.classId, c.id));
        if (ta.length) await tx.insert(teacherAssignments).values(ta.map((a) => ({ teacherId: a.teacherId, classId: target!.id, subjectId: a.subjectId, startsAt: a.startsAt }))).onConflictDoNothing();
      }
    }
    await audit(tx, user, "year.prepare_next", "academic_year", next.id, { classesCreated: created });
    return { nextYearId: next.id, nextYearName: next.name, classesCreated: created };
  });
}

export type PlanRow = {
  studentId: string;
  name: string;
  rollNo: number | null;
  annual: { percentage: number | null; passed: boolean | null } | null; // nulls: uploaded PDF result (no marks)
  outcome: EnrollmentOutcome;
  targetClassId: string | null;
  saved: boolean;
};

/** Suggested (or saved) decisions for one current-year class. */
export async function getPromotionPlan(user: UserContext, classId: string) {
  return staffTx(user, async (tx) => {
    const { cur, next } = await nextYearRow(tx, user.schoolId);
    if (!next) throw new ServiceError("invalid", "Prepare next year first.");
    const [cls] = await tx.select().from(classes).where(and(eq(classes.id, classId), eq(classes.academicYearId, cur.id)));
    if (!cls) throw new ServiceError("not_found", "Pick a class of the current year.");
    const nextClasses = await tx.select().from(classes).where(eq(classes.academicYearId, next.id));
    const up = nextGrade(cls.grade);
    const pickTarget = (grade: string | null) => {
      if (!grade) return null;
      const same = nextClasses.find((c) => c.grade === grade && c.section === cls.section);
      return (same ?? nextClasses.filter((c) => c.grade === grade).sort((a, b) => a.section.localeCompare(b.section))[0])?.id ?? null;
    };
    const roster = await tx
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName, rollNo: studentEnrollments.rollNo, outcome: studentEnrollments.outcome })
      .from(studentEnrollments)
      .innerJoin(students, eq(students.id, studentEnrollments.studentId))
      .where(and(eq(studentEnrollments.classId, classId), eq(students.status, "active")))
      .orderBy(asc(studentEnrollments.rollNo));
    const ids = roster.map((r) => r.id);
    const nextEnr = ids.length ? await tx.select().from(studentEnrollments).where(and(inArray(studentEnrollments.studentId, ids), eq(studentEnrollments.academicYearId, next.id))) : [];
    // Annual exam result (computed or published) for this standard, if any.
    const [annual] = await tx.select({ id: exams.id }).from(exams).where(and(eq(exams.academicYearId, cur.id), eq(exams.grade, cls.grade), eq(exams.isAnnual, true), inArray(exams.status, ["locked", "published"])));
    const res = annual && ids.length ? await tx.select().from(examResults).where(and(eq(examResults.examId, annual.id), inArray(examResults.studentId, ids))) : [];
    const rows: PlanRow[] = roster.map((r) => {
      const result = res.find((x) => x.studentId === r.id);
      const ne_ = nextEnr.find((e) => e.studentId === r.id);
      if (r.outcome) {
        return { studentId: r.id, name: `${r.firstName} ${r.lastName}`, rollNo: r.rollNo, annual: result ? { percentage: result.percentage, passed: result.passed } : null, outcome: r.outcome, targetClassId: ne_?.classId ?? null, saved: true };
      }
      const outcome: EnrollmentOutcome = result?.passed === false ? "detained" : up ? "promoted" : "passed_out";
      return {
        studentId: r.id,
        name: `${r.firstName} ${r.lastName}`,
        rollNo: r.rollNo,
        annual: result ? { percentage: result.percentage, passed: result.passed } : null,
        outcome,
        targetClassId: outcome === "detained" ? pickTarget(cls.grade) : outcome === "promoted" ? pickTarget(up) : null,
        saved: false,
      };
    });
    return {
      class: { id: cls.id, name: className(cls), grade: cls.grade, nextGrade: up },
      nextClasses: nextClasses.map((c) => ({ id: c.id, name: className(c), grade: c.grade })),
      hasAnnualResult: !!annual,
      rows,
    };
  });
}

export type Decision = { studentId: string; outcome: EnrollmentOutcome; targetClassId?: string | null };

/** Save decisions for a class (all students of the class at once). */
export async function savePromotion(user: UserContext, classId: string, decisions: Decision[]) {
  return staffTx(user, async (tx) => {
    const { cur, next } = await nextYearRow(tx, user.schoolId);
    if (!next) throw new ServiceError("invalid", "Prepare next year first.");
    const [cls] = await tx.select().from(classes).where(and(eq(classes.id, classId), eq(classes.academicYearId, cur.id)));
    if (!cls) throw new ServiceError("not_found", "Pick a class of the current year.");
    const nextClasses = await tx.select().from(classes).where(eq(classes.academicYearId, next.id));
    const up = nextGrade(cls.grade);
    const roster = await tx.select({ studentId: studentEnrollments.studentId }).from(studentEnrollments).innerJoin(students, eq(students.id, studentEnrollments.studentId)).where(and(eq(studentEnrollments.classId, classId), eq(students.status, "active")));
    const inClass = new Set(roster.map((r) => r.studentId));
    if (decisions.length !== inClass.size || decisions.some((d) => !inClass.has(d.studentId))) throw new ServiceError("invalid", "Decide for every student of the class.");

    for (const d of decisions) {
      if (d.outcome === "passed_out" && up) throw new ServiceError("invalid", "Only Std 10 students can pass out.");
      if (d.outcome === "promoted" && !up) throw new ServiceError("invalid", "Std 10 students pass out; they cannot be promoted.");
      if (d.outcome === "promoted" || d.outcome === "detained") {
        const want = d.outcome === "promoted" ? up : cls.grade;
        const t = nextClasses.find((c) => c.id === d.targetClassId);
        if (!t) throw new ServiceError("invalid", "Choose next year's class for every promoted or detained student.");
        if (t.grade !== want) throw new ServiceError("invalid", `${d.outcome === "promoted" ? "Promoted" : "Detained"} students go to Std ${want}, not ${className(t)}.`);
      }
    }
    for (const d of decisions) {
      await tx.update(studentEnrollments).set({ outcome: d.outcome }).where(and(eq(studentEnrollments.studentId, d.studentId), eq(studentEnrollments.academicYearId, cur.id)));
      if (d.outcome === "promoted" || d.outcome === "detained") {
        await tx
          .insert(studentEnrollments)
          .values({ schoolId: user.schoolId, studentId: d.studentId, academicYearId: next.id, classId: d.targetClassId!, rollNo: null })
          .onConflictDoUpdate({ target: [studentEnrollments.studentId, studentEnrollments.academicYearId], set: { classId: d.targetClassId!, rollNo: null } });
      } else {
        await tx.delete(studentEnrollments).where(and(eq(studentEnrollments.studentId, d.studentId), eq(studentEnrollments.academicYearId, next.id)));
      }
    }
    const counts = decisions.reduce<Record<string, number>>((a, d) => ((a[d.outcome] = (a[d.outcome] ?? 0) + 1), a), {});
    await audit(tx, user, "year.promotion_save", "class", classId, counts);
    return counts;
  });
}

/** Number a next-year class A–Z by surname, then first name (office can edit numbers later). */
export async function assignRollNumbers(user: UserContext, nextClassId: string) {
  return staffTx(user, async (tx) => {
    const { next } = await nextYearRow(tx, user.schoolId);
    const [cls] = next ? await tx.select().from(classes).where(and(eq(classes.id, nextClassId), eq(classes.academicYearId, next.id))) : [];
    if (!cls) throw new ServiceError("not_found", "Pick one of next year's classes.");
    return numberClass(tx, nextClassId, next!.id);
  });
}

async function numberClass(tx: Tx, classId: string, yearId: string) {
  const rows = await tx
    .select({ id: studentEnrollments.id, studentId: students.id })
    .from(studentEnrollments)
    .innerJoin(students, eq(students.id, studentEnrollments.studentId))
    .where(and(eq(studentEnrollments.classId, classId), eq(studentEnrollments.academicYearId, yearId), eq(students.status, "active")))
    .orderBy(sql`lower(${students.lastName})`, sql`lower(${students.firstName})`);
  for (const [i, r] of rows.entries()) await tx.update(studentEnrollments).set({ rollNo: i + 1 }).where(eq(studentEnrollments.id, r.id));
  return rows.length;
}

/** Office edits one roll number in next year's class. */
export async function setNextRollNo(user: UserContext, studentId: string, rollNo: number) {
  if (!Number.isInteger(rollNo) || rollNo < 1 || rollNo > 999) throw new ServiceError("invalid", "Roll number must be 1–999.");
  return staffTx(user, async (tx) => {
    const { next } = await nextYearRow(tx, user.schoolId);
    if (!next) throw new ServiceError("invalid", "Prepare next year first.");
    const [e] = await tx.select().from(studentEnrollments).where(and(eq(studentEnrollments.studentId, studentId), eq(studentEnrollments.academicYearId, next.id)));
    if (!e) throw new ServiceError("not_found", "This student has no class next year.");
    const [clash] = await tx.select({ id: studentEnrollments.id }).from(studentEnrollments).where(and(eq(studentEnrollments.classId, e.classId), eq(studentEnrollments.rollNo, rollNo), ne(studentEnrollments.id, e.id)));
    if (clash) throw new ServiceError("conflict", `Roll number ${rollNo} is already used in that class.`);
    await tx.update(studentEnrollments).set({ rollNo }).where(eq(studentEnrollments.id, e.id));
  });
}

/** Switch to next year. Refuses while any class still has undecided students (lists them). */
export async function startNewYear(user: UserContext) {
  const r = await staffTx(user, async (tx) => {
    const { cur, next } = await nextYearRow(tx, user.schoolId);
    if (!next) throw new ServiceError("invalid", "Prepare next year first.");
    const pending = await tx
      .select({ grade: classes.grade, section: classes.section, n: sql<number>`count(*)`.mapWith(Number) })
      .from(studentEnrollments)
      .innerJoin(students, eq(students.id, studentEnrollments.studentId))
      .innerJoin(classes, eq(classes.id, studentEnrollments.classId))
      .where(and(eq(studentEnrollments.academicYearId, cur.id), isNull(studentEnrollments.outcome), eq(students.status, "active")))
      .groupBy(classes.grade, classes.section);
    if (pending.length) throw new ServiceError("invalid", `Promotion is not finished for: ${pending.map((p) => `${className(p)} (${p.n})`).join(", ")}.`);

    // Number any next-year class that still has students without roll numbers (incl. new admissions).
    const unnumbered = await tx.selectDistinct({ classId: studentEnrollments.classId }).from(studentEnrollments).where(and(eq(studentEnrollments.academicYearId, next.id), isNull(studentEnrollments.rollNo)));
    for (const u of unnumbered) await numberClass(tx, u.classId, next.id);

    const leaving = await tx.select({ studentId: studentEnrollments.studentId }).from(studentEnrollments).where(and(eq(studentEnrollments.academicYearId, cur.id), inArray(studentEnrollments.outcome, ["left", "passed_out"])));
    if (leaving.length) await tx.update(students).set({ status: "left" }).where(inArray(students.id, leaving.map((l) => l.studentId)));
    const moves = await tx.select().from(studentEnrollments).where(eq(studentEnrollments.academicYearId, next.id));
    for (const m of moves) await tx.update(students).set({ classId: m.classId, rollNo: m.rollNo!, status: "active" }).where(eq(students.id, m.studentId));

    await tx.update(academicYears).set({ isCurrent: false }).where(eq(academicYears.id, cur.id));
    await tx.update(academicYears).set({ isCurrent: true }).where(eq(academicYears.id, next.id));

    // Parents with no active child left: deactivate (they can be re-activated by the office).
    const activeParents = tx.select({ id: studentGuardians.userId }).from(studentGuardians).innerJoin(students, eq(students.id, studentGuardians.studentId)).where(eq(students.status, "active"));
    const off = await tx
      .update(users)
      .set({ isActive: false, setupCodeHash: null, setupCodeExpiresAt: null })
      .where(and(eq(users.schoolId, user.schoolId), eq(users.role, "parent"), eq(users.isActive, true), notInArray(users.id, activeParents)))
      .returning({ id: users.id });
    await audit(tx, user, "year.start", "academic_year", next.id, { from: cur.name, to: next.name, moved: moves.length, left: leaving.length, parentsDeactivated: off.length });
    return { year: next.name, moved: moves.length, left: leaving.length, parentsDeactivated: off.map((o) => o.id) };
  });
  for (const id of r.parentsDeactivated) await revokeSessions(id);
  return { year: r.year, moved: r.moved, left: r.left, parentsDeactivated: r.parentsDeactivated.length };
}
