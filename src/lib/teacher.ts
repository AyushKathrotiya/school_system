import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { academicYears, classes, subjects, teacherAssignments } from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";

/**
 * Classes a teacher works with this year (class teacher or assigned) and the subjects they teach
 * in each, for pickers. Office users get every class of the current year.
 */
export async function myTeaching(user: UserContext) {
  return withUser(user, async (tx) => {
    const cur = and(eq(academicYears.id, classes.academicYearId), eq(academicYears.isCurrent, true));
    const all = await tx
      .select({ id: classes.id, grade: classes.grade, section: classes.section, sortOrder: classes.sortOrder, classTeacherId: classes.classTeacherId })
      .from(classes)
      .innerJoin(academicYears, cur)
      .orderBy(asc(classes.sortOrder), asc(classes.section));
    const subs = await tx.select({ id: subjects.id, name: subjects.name }).from(subjects).orderBy(asc(subjects.name));
    if (user.role !== "teacher") return { classes: all.map((c) => ({ id: c.id, name: `${c.grade}-${c.section}`, subjectIds: [] as string[], isClassTeacher: false })), subjects: subs };
    const assigns = await tx
      .select({ classId: teacherAssignments.classId, subjectId: teacherAssignments.subjectId })
      .from(teacherAssignments)
      .where(eq(teacherAssignments.teacherId, user.id));
    const mine = all.filter((c) => c.classTeacherId === user.id || assigns.some((a) => a.classId === c.id));
    return {
      classes: mine.map((c) => ({
        id: c.id,
        name: `${c.grade}-${c.section}`,
        subjectIds: assigns.filter((a) => a.classId === c.id && a.subjectId).map((a) => a.subjectId!),
        isClassTeacher: c.classTeacherId === user.id,
      })),
      subjects: subs,
    };
  });
}

