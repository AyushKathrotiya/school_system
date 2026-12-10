import { inCurrentYear } from "@/lib/year";
import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { attendanceRecords, attendanceSessions, classes, students } from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { todayIST } from "@/lib/dates";

/** Whole-school attendance today, one row per class (office / principal only, via RLS). */
export async function getTodayOverview(user: UserContext) {
  return withUser(user, async (tx) => {
    const date = todayIST();
    const rows = await tx
      .select({
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        total: sql<number>`(SELECT count(*)::int FROM ${students} s WHERE s.class_id = "classes"."id" AND s.status = 'active')`,
        markedAt: attendanceSessions.markedAt,
        present: sql<number>`count(${attendanceRecords.id}) FILTER (WHERE ${attendanceRecords.status} IN ('present','late'))::int`,
        absent: sql<number>`count(${attendanceRecords.id}) FILTER (WHERE ${attendanceRecords.status} IN ('absent','leave'))::int`,
      })
      .from(classes)
      .leftJoin(
        attendanceSessions,
        and(eq(attendanceSessions.classId, classes.id), eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0)),
      )
      .leftJoin(attendanceRecords, eq(attendanceRecords.sessionId, attendanceSessions.id))
      .where(inCurrentYear())
      .groupBy(classes.id, attendanceSessions.markedAt)
      .orderBy(asc(classes.sortOrder));
    return { date, rows };
  });
}
