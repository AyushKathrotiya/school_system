import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  academicYears,
  attendanceRecords,
  attendanceSessions,
  classes,
  holidays,
  houses,
  notifications,
  students,
  users,
} from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { todayIST } from "@/lib/dates";

/** Parent home: own children (RLS guarantees no one else's), today's status and year %. */
export async function getParentHome(user: UserContext) {
  return withUser(user, async (tx) => {
    const today = todayIST();
    const kids = await tx
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        rollNo: students.rollNo,
        grade: classes.grade,
        section: classes.section,
        house: houses.color,
        yearStart: academicYears.startDate,
      })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
      .leftJoin(houses, eq(houses.id, students.houseId))
      .orderBy(asc(classes.sortOrder));

    const ids = kids.map((k) => k.id);
    const todayRows = ids.length
      ? await tx
          .select({ studentId: attendanceRecords.studentId, status: attendanceRecords.status, at: attendanceRecords.updatedAt })
          .from(attendanceRecords)
          .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
          .where(and(inArray(attendanceRecords.studentId, ids), eq(attendanceSessions.date, today), eq(attendanceSessions.period, 0)))
      : [];
    const yearStart = kids[0]?.yearStart ?? today;
    const stats = ids.length
      ? await tx
          .select({
            studentId: attendanceRecords.studentId,
            total: sql<number>`count(*)::int`,
            attended: sql<number>`count(*) FILTER (WHERE ${attendanceRecords.status} IN ('present','late'))::int`,
          })
          .from(attendanceRecords)
          .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
          .where(and(inArray(attendanceRecords.studentId, ids), gte(attendanceSessions.date, yearStart), eq(attendanceSessions.period, 0)))
          .groupBy(attendanceRecords.studentId)
      : [];

    const recent = await tx
      .select({ id: notifications.id, title: notifications.title, body: notifications.body, createdAt: notifications.createdAt, readAt: notifications.readAt })
      .from(notifications)
      .orderBy(desc(notifications.createdAt))
      .limit(4);

    return {
      children: kids.map((k) => {
        const tr = todayRows.find((r) => r.studentId === k.id);
        const st = stats.find((s) => s.studentId === k.id);
        return {
          id: k.id,
          name: `${k.firstName} ${k.lastName}`,
          rollNo: k.rollNo,
          className: `${k.grade}-${k.section}`,
          house: k.house,
          today: tr ? { status: tr.status, at: tr.at } : null,
          yearPct: st && st.total > 0 ? Math.round((st.attended / st.total) * 100) : null,
        };
      }),
      recent,
    };
  });
}

export async function getMyNotifications(user: UserContext, limit = 50) {
  return withUser(user, (tx) =>
    tx
      .select({ id: notifications.id, title: notifications.title, body: notifications.body, createdAt: notifications.createdAt, readAt: notifications.readAt })
      .from(notifications)
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
  );
}

/** The parent's children with class teacher (RLS: own children; teachers of own children only). */
export async function myChildren(user: UserContext) {
  return withUser(user, async (tx) => {
    const rows = await tx
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        rollNo: students.rollNo,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        house: houses.color,
        teacherId: classes.classTeacherId,
      })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(houses, eq(houses.id, students.houseId))
      .where(eq(students.status, "active"))
      .orderBy(asc(classes.sortOrder), asc(students.firstName));
    const tIds = [...new Set(rows.map((r) => r.teacherId).filter((x): x is string => !!x))];
    const teachers = tIds.length
      ? await tx.select({ id: users.id, name: users.name, phone: users.phone, title: users.title }).from(users).where(inArray(users.id, tIds))
      : [];
    return rows.map((r) => ({
      id: r.id,
      firstName: r.firstName,
      name: `${r.firstName} ${r.lastName}`,
      rollNo: r.rollNo,
      classId: r.classId,
      className: `${r.grade}-${r.section}`,
      house: r.house,
      classTeacher: teachers.find((t) => t.id === r.teacherId) ?? null,
    }));
  });
}

export type DayMark = { date: string; status: "present" | "absent" | "late" | "leave"; reason: string | null };

/** One child's day-wise attendance for a month (YYYY-MM), plus the school's holidays that month. */
export async function attendanceMonth(user: UserContext, studentId: string, month: string) {
  const from = `${month}-01`;
  const to = `${month}-31`;
  return withUser(user, async (tx) => {
    const days = await tx
      .select({ date: attendanceSessions.date, status: attendanceRecords.status, reason: attendanceRecords.reason })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .where(and(eq(attendanceRecords.studentId, studentId), eq(attendanceSessions.period, 0), gte(attendanceSessions.date, from), lte(attendanceSessions.date, to)))
      .orderBy(asc(attendanceSessions.date));
    const hols = await tx
      .select({ date: holidays.date, name: holidays.name })
      .from(holidays)
      .where(and(gte(holidays.date, from), lte(holidays.date, to)));
    return { days: days as DayMark[], holidays: hols };
  });
}
