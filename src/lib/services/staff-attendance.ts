/**
 * Staff attendance (DSH-11) and nudges for classes not marked yet (DSH-10).
 * The office marks teachers and office staff once a day (present by default, like students); the
 * dashboard shows "teachers present". A nudge sends the class's teachers a push reminder, at most once
 * per class per day.
 */
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { classes, staffAttendance, teacherAssignments, users, type StaffAttendanceStatus } from "@/db/schema";
import type { UserContext } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { audit, clean, ServiceError, staffTx } from "./common";
import { inCurrentYear } from "@/lib/year";

export const STAFF_STATUSES: StaffAttendanceStatus[] = ["present", "absent", "half_day", "leave"];

function checkDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new ServiceError("invalid", "Date is not valid.");
  if (date > todayIST()) throw new ServiceError("invalid", "Attendance cannot be marked for a future date.");
}

/** Everyone who works at the school (not parents), with their status for the day (null = not marked). */
export async function staffDay(user: UserContext, date: string) {
  checkDate(date);
  return staffTx(user, async (tx) => {
    const people = await tx
      .select({ userId: users.id, name: users.name, role: users.role, title: users.title })
      .from(users)
      .where(and(eq(users.schoolId, user.schoolId), ne(users.role, "parent"), ne(users.role, "student"), eq(users.isActive, true)))
      .orderBy(asc(users.role), asc(users.name));
    const marks = await tx.select().from(staffAttendance).where(eq(staffAttendance.date, date));
    const by = new Map(marks.map((m) => [m.userId, m]));
    return people.map((p) => ({ ...p, status: by.get(p.userId)?.status ?? null, note: by.get(p.userId)?.note ?? null }));
  });
}

/** Save the day's staff attendance. Re-saving replaces earlier entries for those people. */
export async function markStaffAttendance(user: UserContext, date: string, entries: { userId: string; status: StaffAttendanceStatus; note?: string | null }[]) {
  checkDate(date);
  if (!entries.length) throw new ServiceError("invalid", "Nobody to mark.");
  if (new Set(entries.map((e) => e.userId)).size !== entries.length) throw new ServiceError("invalid", "A person is listed twice.");
  for (const e of entries) if (!STAFF_STATUSES.includes(e.status)) throw new ServiceError("invalid", "Choose present, absent, half day or leave.");
  return staffTx(user, async (tx) => {
    const ok = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.schoolId, user.schoolId), inArray(users.id, entries.map((e) => e.userId)), ne(users.role, "parent"), ne(users.role, "student")));
    if (ok.length !== entries.length) throw new ServiceError("invalid", "Some people are not staff of this school.");
    for (const e of entries) {
      const row = { schoolId: user.schoolId, userId: e.userId, date, status: e.status, note: clean(e.note)?.slice(0, 200) ?? null, markedBy: user.id, markedAt: new Date() };
      await tx.insert(staffAttendance).values(row).onConflictDoUpdate({ target: [staffAttendance.userId, staffAttendance.date], set: { status: row.status, note: row.note, markedBy: row.markedBy, markedAt: row.markedAt } });
    }
    const absent = entries.filter((e) => e.status !== "present").length;
    await audit(tx, user, "staff_attendance.save", "staff_attendance", date, { marked: entries.length, notPresent: absent });
    return { marked: entries.length, notPresent: absent };
  });
}

/**
 * Who to remind for these classes: the class teacher, or, if there is none, the teachers assigned to the
 * class. Checks the classes belong to this school's current year. The caller queues the push job.
 */
export async function nudgeTargets(user: UserContext, classIds: string[]) {
  if (!classIds.length) throw new ServiceError("invalid", "Choose the classes to remind.");
  return staffTx(user, async (tx) => {
    const cls = await tx
      .select({ id: classes.id, grade: classes.grade, section: classes.section, classTeacherId: classes.classTeacherId })
      .from(classes)
      .where(and(inArray(classes.id, classIds), inCurrentYear()));
    if (cls.length !== new Set(classIds).size) throw new ServiceError("invalid", "Some classes were not found.");
    const assigns = await tx.select({ classId: teacherAssignments.classId, teacherId: teacherAssignments.teacherId }).from(teacherAssignments).where(inArray(teacherAssignments.classId, classIds));
    return cls.map((c) => ({
      classId: c.id,
      className: `${c.grade}-${c.section}`,
      teacherIds: c.classTeacherId ? [c.classTeacherId] : [...new Set(assigns.filter((a) => a.classId === c.id).map((a) => a.teacherId))],
    }));
  });
}
