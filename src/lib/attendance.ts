import { inCurrentYear } from "@/lib/year";
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  attendanceRecords,
  attendanceSessions,
  classes,
  holidays,
  houses,
  schools,
  students,
  subjects,
  teacherAssignments,
  users,
  type AttendanceStatus,
  type SchoolSettings,
} from "@/db/schema";
import { withUser, type Tx, type UserContext } from "@/lib/db";
import { isSunday, todayIST } from "@/lib/dates";

export class AttendanceError extends Error {
  constructor(public code: "forbidden" | "closed" | "invalid") {
    super(code);
  }
}

/** Why attendance can't be taken today, or null if it can. */
export async function dayClosedReason(tx: Tx, schoolId: string, date: string) {
  if (isSunday(date)) return { kind: "sunday" as const };
  const [h] = await tx
    .select({ name: holidays.name })
    .from(holidays)
    .where(and(eq(holidays.schoolId, schoolId), eq(holidays.date, date)));
  return h ? { kind: "holiday" as const, name: h.name } : null;
}

/** Classes the current user teaches (class teacher or subject teacher), from the RLS context. */
async function myClassIds(tx: Tx): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`SELECT app.my_class_ids() AS id`);
  return rows.rows.map((r) => r.id);
}

/** Teacher home: today's classes (from assignments + class-teacher classes) with marked status. */
export async function getTeacherDay(user: UserContext) {
  return withUser(user, async (tx) => {
    const date = todayIST();
    const closed = await dayClosedReason(tx, user.schoolId, date);

    const assigned = await tx
      .select({
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        subject: subjects.name,
        startsAt: teacherAssignments.startsAt,
        sortOrder: classes.sortOrder,
      })
      .from(teacherAssignments)
      .innerJoin(classes, eq(classes.id, teacherAssignments.classId))
      .leftJoin(subjects, eq(subjects.id, teacherAssignments.subjectId))
      .where(and(eq(teacherAssignments.teacherId, user.id), inCurrentYear()));

    const ctClasses = await tx
      .select({ classId: classes.id, grade: classes.grade, section: classes.section, sortOrder: classes.sortOrder })
      .from(classes)
      .where(and(eq(classes.classTeacherId, user.id), inCurrentYear()));

    // Merge: one row per class (day-wise attendance is once per class per day).
    const byClass = new Map<string, { classId: string; name: string; subject: string | null; startsAt: string | null; isClassTeacher: boolean; sortOrder: number }>();
    for (const a of assigned) {
      const prev = byClass.get(a.classId);
      if (!prev || (a.startsAt && (!prev.startsAt || a.startsAt < prev.startsAt))) {
        byClass.set(a.classId, { classId: a.classId, name: `${a.grade}-${a.section}`, subject: a.subject, startsAt: a.startsAt, isClassTeacher: false, sortOrder: a.sortOrder });
      }
    }
    for (const c of ctClasses) {
      const prev = byClass.get(c.classId);
      if (prev) prev.isClassTeacher = true;
      else byClass.set(c.classId, { classId: c.classId, name: `${c.grade}-${c.section}`, subject: null, startsAt: null, isClassTeacher: true, sortOrder: c.sortOrder });
    }
    const list = [...byClass.values()].sort((a, b) => (a.startsAt ?? "99").localeCompare(b.startsAt ?? "99") || a.sortOrder - b.sortOrder);

    const ids = list.map((c) => c.classId);
    const marked = ids.length
      ? await tx
          .select({ classId: attendanceSessions.classId, id: attendanceSessions.id, markedAt: attendanceSessions.markedAt })
          .from(attendanceSessions)
          .where(and(inArray(attendanceSessions.classId, ids), eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0)))
      : [];
    const markedMap = new Map(marked.map((m) => [m.classId, m]));

    return {
      date,
      closed,
      classes: list.map((c) => ({ ...c, session: markedMap.get(c.classId) ?? null })),
      classTeacherOf: ctClasses.map((c) => `${c.grade}-${c.section}`),
    };
  });
}

export type MarkingStudent = {
  id: string;
  rollNo: number;
  name: string;
  house: string | null;
  status: AttendanceStatus;
};

/** Data for the marking screen: class, students, and today's existing attendance if any. */
export async function getClassForMarking(user: UserContext, classId: string) {
  return withUser(user, async (tx) => {
    const date = todayIST();
    if (user.role === "teacher" && !(await myClassIds(tx)).includes(classId)) {
      throw new AttendanceError("forbidden");
    }
    const [cls] = await tx
      .select({ id: classes.id, grade: classes.grade, section: classes.section })
      .from(classes)
      .where(eq(classes.id, classId));
    if (!cls) throw new AttendanceError("forbidden");

    const closed = await dayClosedReason(tx, user.schoolId, date);

    const [session] = await tx
      .select({
        id: attendanceSessions.id,
        markedAt: attendanceSessions.markedAt,
        markedByName: users.name,
      })
      .from(attendanceSessions)
      .innerJoin(users, eq(users.id, attendanceSessions.markedBy))
      .where(and(eq(attendanceSessions.classId, classId), eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0)));

    const rows = await tx
      .select({
        id: students.id,
        rollNo: students.rollNo,
        firstName: students.firstName,
        lastName: students.lastName,
        house: houses.color,
      })
      .from(students)
      .leftJoin(houses, eq(houses.id, students.houseId))
      .where(and(eq(students.classId, classId), eq(students.status, "active")))
      .orderBy(asc(students.rollNo));

    const existing = session
      ? await tx
          .select({ studentId: attendanceRecords.studentId, status: attendanceRecords.status })
          .from(attendanceRecords)
          .where(eq(attendanceRecords.sessionId, session.id))
      : [];
    const statusMap = new Map(existing.map((e) => [e.studentId, e.status]));

    const list: MarkingStudent[] = rows.map((r) => ({
      id: r.id,
      rollNo: r.rollNo,
      name: `${r.firstName} ${r.lastName}`,
      house: r.house,
      status: statusMap.get(r.id) ?? "present",
    }));

    return { date, closed, cls: { id: cls.id, name: `${cls.grade}-${cls.section}` }, session: session ?? null, students: list };
  });
}

export type SaveInput = {
  classId: string;
  /** students marked absent; everyone else in the class is present */
  absentIds: string[];
  durationSeconds: number;
};

/**
 * Save today's attendance for a class in ONE transaction (session + every student's record).
 * Re-saving is safe: unchanged records are left as they are, changes are written and audited
 * by a database trigger.
 */
export async function saveAttendance(user: UserContext, input: SaveInput) {
  return withUser(user, async (tx) => {
    const date = todayIST();
    if (await dayClosedReason(tx, user.schoolId, date)) throw new AttendanceError("closed");
    if (user.role === "teacher" && !(await myClassIds(tx)).includes(input.classId)) {
      throw new AttendanceError("forbidden");
    }
    if (!["teacher", "admin", "principal"].includes(user.role)) throw new AttendanceError("forbidden");

    const roster = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.classId, input.classId), eq(students.status, "active")));
    if (roster.length === 0) throw new AttendanceError("invalid");
    const absent = new Set(input.absentIds);

    const duration = Math.max(1, Math.min(3600, Math.round(input.durationSeconds || 0)));
    const [session] = await tx
      .insert(attendanceSessions)
      .values({ schoolId: user.schoolId, classId: input.classId, date, period: 0, markedBy: user.id, durationSeconds: duration })
      .onConflictDoUpdate({
        target: [attendanceSessions.classId, attendanceSessions.date, attendanceSessions.period],
        set: { updatedAt: sql`now()` },
      })
      .returning({ id: attendanceSessions.id, inserted: sql<boolean>`(xmax = 0)` });

    await tx
      .insert(attendanceRecords)
      .values(
        roster.map((s) => ({
          sessionId: session.id,
          studentId: s.id,
          status: (absent.has(s.id) ? "absent" : "present") as AttendanceStatus,
          updatedBy: user.id,
        })),
      )
      .onConflictDoUpdate({
        target: [attendanceRecords.sessionId, attendanceRecords.studentId],
        set: {
          status: sql`excluded.status`,
          reason: sql`CASE WHEN excluded.status = 'present' THEN NULL ELSE ${attendanceRecords.reason} END`,
          updatedBy: sql`excluded.updated_by`,
          updatedAt: sql`now()`,
        },
        setWhere: sql`${attendanceRecords.status} IS DISTINCT FROM excluded.status`,
      });

    return { sessionId: session.id, created: session.inserted, date };
  });
}

/** Summary for the "Attendance saved!" screen. */
export async function getSessionSummary(user: UserContext, sessionId: string) {
  return withUser(user, async (tx) => {
    const [session] = await tx
      .select({
        id: attendanceSessions.id,
        date: attendanceSessions.date,
        durationSeconds: attendanceSessions.durationSeconds,
        markedAt: attendanceSessions.markedAt,
        updatedAt: attendanceSessions.updatedAt,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
      })
      .from(attendanceSessions)
      .innerJoin(classes, eq(classes.id, attendanceSessions.classId))
      .where(eq(attendanceSessions.id, sessionId));
    if (!session) return null;

    const records = await tx
      .select({
        status: attendanceRecords.status,
        reason: attendanceRecords.reason,
        studentId: students.id,
        rollNo: students.rollNo,
        firstName: students.firstName,
        lastName: students.lastName,
        house: houses.color,
      })
      .from(attendanceRecords)
      .innerJoin(students, eq(students.id, attendanceRecords.studentId))
      .leftJoin(houses, eq(houses.id, students.houseId))
      .where(eq(attendanceRecords.sessionId, sessionId))
      .orderBy(asc(students.rollNo));

    const [school] = await tx.select({ settings: schools.settings }).from(schools).where(eq(schools.id, user.schoolId));

    return {
      ...session,
      className: `${session.grade}-${session.section}`,
      total: records.length,
      present: records.filter((r) => r.status === "present" || r.status === "late").length,
      absentees: records
        .filter((r) => r.status === "absent" || r.status === "leave")
        .map((r) => ({ id: r.studentId, rollNo: r.rollNo, name: `${r.firstName} ${r.lastName}`, house: r.house, reason: r.reason })),
      notifyMode: (school?.settings as SchoolSettings | undefined)?.notifyMode ?? "all",
    };
  });
}
