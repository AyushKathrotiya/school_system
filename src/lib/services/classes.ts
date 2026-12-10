/** Classes and teacher assignments (office only). */
import { inCurrentYear } from "@/lib/year";
import { and, asc, eq, sql } from "drizzle-orm";
import { classes, students, subjects, teacherAssignments, users } from "@/db/schema";
import type { Tx, UserContext } from "@/lib/db";
import { audit, clean, ServiceError, staffTx } from "./common";
import { currentYear } from "./school";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const className = (c: { grade: string; section: string }) => `${c.grade}-${c.section}`;

/** Order used everywhere: pre-primary first, then Std 1..10, then sections A, B, C. */
export function gradeSortKey(grade: string): number {
  const g = grade.trim().toLowerCase().replace(/[.\s]/g, "");
  const pre: Record<string, number> = { nursery: 1, playgroup: 0, jrkg: 2, lkg: 2, srkg: 3, ukg: 3 };
  if (g in pre) return pre[g];
  const n = parseInt(g.replace(/^std/, ""), 10);
  return Number.isFinite(n) ? 10 + n : 50;
}

/** Classes of the current year (default), or of another year (e.g. next year during promotion). */
export async function listClasses(user: UserContext, yearId?: string) {
  return staffTx(user, async (tx) => {
    const rows = await tx
      .select({
        id: classes.id,
        grade: classes.grade,
        section: classes.section,
        sortOrder: classes.sortOrder,
        classTeacherId: classes.classTeacherId,
        classTeacherName: users.name,
        students: sql<number>`(SELECT count(*)::int FROM ${students} s WHERE s.class_id = "classes"."id" AND s.status = 'active')`,
      })
      .from(classes)
      .leftJoin(users, eq(users.id, classes.classTeacherId))
      .where(yearId ? eq(classes.academicYearId, yearId) : inCurrentYear())
      .orderBy(asc(classes.sortOrder), asc(classes.grade), asc(classes.section));
    return rows.map((r) => ({ ...r, name: className(r) }));
  });
}

/** Look up a class by its display name, e.g. "7-B" or "Jr. KG-A" (case-insensitive). */
export async function findClassByName(tx: Tx, name: string) {
  const all = await tx.select({ id: classes.id, grade: classes.grade, section: classes.section }).from(classes).where(inCurrentYear());
  const key = name.trim().toLowerCase().replace(/\s+/g, "");
  return all.find((c) => className(c).toLowerCase().replace(/\s+/g, "") === key) ?? null;
}

async function assertTeacher(tx: Tx, teacherId: string | null | undefined) {
  if (!teacherId) return;
  const [t] = await tx.select({ role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, teacherId));
  if (!t || t.role !== "teacher") throw new ServiceError("invalid", "Pick a teacher account.", "classTeacherId");
}

export async function createClass(user: UserContext, input: { grade: string; section: string; classTeacherId?: string | null }) {
  const grade = clean(input.grade);
  const section = clean(input.section)?.toUpperCase();
  if (!grade) throw new ServiceError("invalid", "Grade is required (e.g. 7 or Jr. KG).", "grade");
  if (!section) throw new ServiceError("invalid", "Division is required (e.g. A).", "section");
  return staffTx(user, async (tx) => {
    await assertTeacher(tx, input.classTeacherId);
    const year = await currentYear(tx, user.schoolId);
    const [r] = await tx
      .insert(classes)
      .values({
        schoolId: user.schoolId,
        academicYearId: year.id,
        grade,
        section,
        classTeacherId: input.classTeacherId || null,
        sortOrder: gradeSortKey(grade),
      })
      .returning({ id: classes.id });
    await audit(tx, user, "class.create", "class", r.id, { name: `${grade}-${section}` });
    return r.id;
  });
}

export async function updateClass(user: UserContext, id: string, patch: { grade?: string; section?: string; classTeacherId?: string | null }) {
  return staffTx(user, async (tx) => {
    const set: Partial<typeof classes.$inferInsert> = {};
    if (patch.grade !== undefined) {
      const g = clean(patch.grade);
      if (!g) throw new ServiceError("invalid", "Grade is required.", "grade");
      set.grade = g;
      set.sortOrder = gradeSortKey(g);
    }
    if (patch.section !== undefined) {
      const s = clean(patch.section)?.toUpperCase();
      if (!s) throw new ServiceError("invalid", "Division is required.", "section");
      set.section = s;
    }
    if (patch.classTeacherId !== undefined) {
      await assertTeacher(tx, patch.classTeacherId);
      set.classTeacherId = patch.classTeacherId || null;
    }
    const r = await tx.update(classes).set(set).where(eq(classes.id, id)).returning({ id: classes.id });
    if (!r.length) throw new ServiceError("not_found", "Class not found.");
    await audit(tx, user, "class.update", "class", id, set);
  });
}

/** Only an empty class (no students, no attendance) can be deleted. */
export async function deleteClass(user: UserContext, id: string) {
  return staffTx(user, async (tx) => {
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(students).where(eq(students.classId, id));
    if (n.n > 0) throw new ServiceError("conflict", "Move or remove the students of this class first.");
    const r = await tx.delete(classes).where(eq(classes.id, id)).returning({ id: classes.id });
    if (!r.length) throw new ServiceError("not_found", "Class not found.");
    await audit(tx, user, "class.delete", "class", id);
  });
}

// ---------- Teacher assignments ----------

export async function listAssignments(user: UserContext, filter: { classId?: string; teacherId?: string } = {}) {
  return staffTx(user, async (tx) => {
    const where = [];
    if (filter.classId) where.push(eq(teacherAssignments.classId, filter.classId));
    if (filter.teacherId) where.push(eq(teacherAssignments.teacherId, filter.teacherId));
    const rows = await tx
      .select({
        id: teacherAssignments.id,
        teacherId: teacherAssignments.teacherId,
        teacherName: users.name,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        subjectId: teacherAssignments.subjectId,
        subject: subjects.name,
        startsAt: teacherAssignments.startsAt,
      })
      .from(teacherAssignments)
      .innerJoin(users, eq(users.id, teacherAssignments.teacherId))
      .innerJoin(classes, eq(classes.id, teacherAssignments.classId))
      .leftJoin(subjects, eq(subjects.id, teacherAssignments.subjectId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(asc(classes.sortOrder), asc(classes.section), asc(users.name));
    return rows.map((r) => ({ ...r, className: className(r) }));
  });
}

export async function assignTeacher(
  tx: Tx,
  user: UserContext,
  input: { teacherId: string; classId: string; subjectId?: string | null; startsAt?: string | null },
) {
  await assertTeacher(tx, input.teacherId);
  const startsAt = clean(input.startsAt);
  if (startsAt && !TIME_RE.test(startsAt)) throw new ServiceError("invalid", "Time must look like 08:30.", "startsAt");
  const [r] = await tx
    .insert(teacherAssignments)
    .values({ teacherId: input.teacherId, classId: input.classId, subjectId: input.subjectId || null, startsAt })
    .returning({ id: teacherAssignments.id });
  await audit(tx, user, "assignment.create", "teacher_assignment", r.id, input);
  return r.id;
}

export async function addAssignment(user: UserContext, input: { teacherId: string; classId: string; subjectId?: string | null; startsAt?: string | null }) {
  return staffTx(user, (tx) => assignTeacher(tx, user, input));
}

export async function removeAssignment(user: UserContext, id: string) {
  return staffTx(user, async (tx) => {
    const r = await tx.delete(teacherAssignments).where(eq(teacherAssignments.id, id)).returning({ id: teacherAssignments.id });
    if (!r.length) throw new ServiceError("not_found", "Assignment not found.");
    await audit(tx, user, "assignment.delete", "teacher_assignment", id);
  });
}
