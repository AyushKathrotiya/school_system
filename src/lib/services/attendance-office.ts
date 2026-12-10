/**
 * Office tools for attendance: view any class on any day, mark on behalf of a teacher, correct
 * past days (a note is required), and set absence reasons. Every change is written to
 * attendance_audit by a database trigger, with who changed it and the note.
 */
import { inCurrentYear } from "@/lib/year";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  attendanceAudit,
  attendanceRecords,
  attendanceSessions,
  classes,
  students,
  users,
  type AbsenceReason,
  type AttendanceStatus,
} from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { dayClosedReason } from "@/lib/attendance";
import { todayIST } from "@/lib/dates";
import { audit, clean, isStaff, mapPgErrors, ServiceError, staffTx } from "./common";
import { className } from "./classes";

export const STATUSES: AttendanceStatus[] = ["present", "absent", "late", "leave"];
export const REASONS: AbsenceReason[] = ["sick", "informed", "not_informed"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(date: string) {
  if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date))) throw new ServiceError("invalid", "Pick a valid date.", "date");
  if (date > todayIST()) throw new ServiceError("invalid", "Attendance cannot be marked for a future date.", "date");
}

/** One class on one day. Works for the office (any class) and teachers (their classes, via RLS). */
export async function getClassAttendance(user: UserContext, classId: string, date: string) {
  checkDate(date);
  return withUser(user, async (tx) => {
    const [cls] = await tx.select({ id: classes.id, grade: classes.grade, section: classes.section }).from(classes).where(eq(classes.id, classId));
    if (!cls) throw new ServiceError("not_found", "Class not found.");
    const closed = await dayClosedReason(tx, user.schoolId, date);
    const [session] = await tx
      .select({
        id: attendanceSessions.id,
        markedAt: attendanceSessions.markedAt,
        updatedAt: attendanceSessions.updatedAt,
        durationSeconds: attendanceSessions.durationSeconds,
        markedByName: users.name,
      })
      .from(attendanceSessions)
      .innerJoin(users, eq(users.id, attendanceSessions.markedBy))
      .where(and(eq(attendanceSessions.classId, classId), eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0)));

    const roster = await tx
      .select({ id: students.id, rollNo: students.rollNo, firstName: students.firstName, lastName: students.lastName, status: students.status })
      .from(students)
      .where(eq(students.classId, classId))
      .orderBy(asc(students.rollNo));
    const records = session
      ? await tx
          .select({ studentId: attendanceRecords.studentId, status: attendanceRecords.status, reason: attendanceRecords.reason, note: attendanceRecords.note })
          .from(attendanceRecords)
          .where(eq(attendanceRecords.sessionId, session.id))
      : [];
    const byStudent = new Map(records.map((r) => [r.studentId, r]));
    const rows = roster
      // students who left still show if they have a record that day
      .filter((s) => s.status === "active" || byStudent.has(s.id))
      .map((s) => {
        const r = byStudent.get(s.id);
        return { studentId: s.id, rollNo: s.rollNo, name: `${s.firstName} ${s.lastName}`, status: r?.status ?? null, reason: r?.reason ?? null, note: r?.note ?? null };
      });
    return { cls: { ...cls, name: className(cls) }, date, closed, session: session ?? null, rows, isPast: date < todayIST() };
  });
}

export type OfficeRecordInput = { studentId: string; status: AttendanceStatus; reason?: AbsenceReason | null };

/**
 * Office marks or corrects a class for any day up to today. For a past day a note is required
 * (e.g. "Teacher was on leave; marked from paper register").
 * Returns the number of students whose status/reason actually changed.
 */
export async function saveClassAttendance(
  user: UserContext,
  input: { classId: string; date: string; records: OfficeRecordInput[]; note?: string | null },
) {
  checkDate(input.date);
  const note = clean(input.note);
  if (input.date < todayIST() && !note) throw new ServiceError("invalid", "Add a note explaining the change to a past day.", "note");
  for (const r of input.records) {
    if (!STATUSES.includes(r.status)) throw new ServiceError("invalid", "Unknown attendance status.");
    if (r.reason && !REASONS.includes(r.reason)) throw new ServiceError("invalid", "Unknown absence reason.");
  }
  return staffTx(user, async (tx) => {
    const closed = await dayClosedReason(tx, user.schoolId, input.date);
    if (closed) throw new ServiceError("invalid", closed.kind === "sunday" ? "That day is a Sunday." : `That day is a holiday (${closed.name}).`);

    const roster = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.classId, input.classId), eq(students.status, "active")));
    const inClass = new Set(roster.map((r) => r.id));
    if (!roster.length) throw new ServiceError("invalid", "This class has no students.");
    const given = new Map(input.records.map((r) => [r.studentId, r]));
    for (const id of given.keys()) if (!inClass.has(id)) throw new ServiceError("invalid", "A student in the list is not in this class.");

    const [session] = await tx
      .insert(attendanceSessions)
      .values({ schoolId: user.schoolId, classId: input.classId, date: input.date, period: 0, markedBy: user.id })
      .onConflictDoUpdate({
        target: [attendanceSessions.classId, attendanceSessions.date, attendanceSessions.period],
        set: { updatedAt: sql`now()` },
      })
      .returning({ id: attendanceSessions.id, created: sql<boolean>`(xmax = 0)` });

    // Students not in the form default to present (same rule as the teacher screen).
    const values = roster.map((s) => {
      const r = given.get(s.id);
      const status = r?.status ?? "present";
      return {
        sessionId: session.id,
        studentId: s.id,
        status,
        reason: status === "present" ? null : (r?.reason ?? null),
        note,
        updatedBy: user.id,
      };
    });
    const changed = await tx
      .insert(attendanceRecords)
      .values(values)
      .onConflictDoUpdate({
        target: [attendanceRecords.sessionId, attendanceRecords.studentId],
        set: {
          status: sql`excluded.status`,
          reason: sql`excluded.reason`,
          note: sql`excluded.note`,
          updatedBy: sql`excluded.updated_by`,
          updatedAt: sql`now()`,
        },
        setWhere: sql`(${attendanceRecords.status} IS DISTINCT FROM excluded.status OR ${attendanceRecords.reason} IS DISTINCT FROM excluded.reason)`,
      })
      .returning({ id: attendanceRecords.id });

    await audit(tx, user, session.created ? "attendance.office_mark" : "attendance.office_correct", "attendance_session", session.id, {
      classId: input.classId,
      date: input.date,
      changed: changed.length,
      note,
    });
    return { sessionId: session.id, created: session.created, changed: changed.length };
  });
}

/**
 * Absence reasons (Sick leave / Informed / Not informed). Teachers can set them for their own
 * classes on the same day; the office for any day. Present students cannot have a reason.
 */
export async function setAbsenceReasons(user: UserContext, sessionId: string, reasons: { studentId: string; reason: AbsenceReason | null }[]) {
  for (const r of reasons) if (r.reason && !REASONS.includes(r.reason)) throw new ServiceError("invalid", "Unknown absence reason.");
  if (!isStaff(user.role) && user.role !== "teacher") throw new ServiceError("forbidden", "You are not allowed to do this.");
  return mapPgErrors(() =>
    withUser(user, async (tx) => {
      const [session] = await tx.select({ id: attendanceSessions.id, date: attendanceSessions.date }).from(attendanceSessions).where(eq(attendanceSessions.id, sessionId));
      if (!session) throw new ServiceError("not_found", "Attendance not found."); // RLS hides other teachers' classes
      if (!isStaff(user.role) && session.date !== todayIST()) {
        throw new ServiceError("forbidden", "Only the office can change a past day.");
      }
      let changed = 0;
      for (const r of reasons) {
        const res = await tx
          .update(attendanceRecords)
          .set({ reason: r.reason, updatedBy: user.id, updatedAt: sql`now()` })
          .where(
            and(
              eq(attendanceRecords.sessionId, sessionId),
              eq(attendanceRecords.studentId, r.studentId),
              sql`${attendanceRecords.status} <> 'present'`,
              sql`${attendanceRecords.reason} IS DISTINCT FROM ${r.reason}::absence_reason`,
            ),
          )
          .returning({ id: attendanceRecords.id });
        changed += res.length;
      }
      return { changed };
    }),
  );
}

/**
 * Change history for one class-day (edits after the first marking): who changed which student,
 * from what to what, and why.
 */
export async function getAttendanceHistory(user: UserContext, sessionId: string) {
  return withUser(user, async (tx) => {
    const changer = alias(users, "changer");
    return tx
      .select({
        id: attendanceAudit.id,
        changedAt: attendanceAudit.changedAt,
        oldStatus: attendanceAudit.oldStatus,
        newStatus: attendanceAudit.newStatus,
        oldReason: attendanceAudit.oldReason,
        newReason: attendanceAudit.newReason,
        note: attendanceAudit.note,
        changedBy: changer.name,
        rollNo: students.rollNo,
        firstName: students.firstName,
        lastName: students.lastName,
      })
      .from(attendanceAudit)
      .innerJoin(changer, eq(changer.id, attendanceAudit.changedBy))
      .innerJoin(students, eq(students.id, attendanceAudit.studentId))
      .where(and(eq(attendanceAudit.sessionId, sessionId), isNotNull(attendanceAudit.oldStatus)))
      .orderBy(desc(attendanceAudit.changedAt))
      .limit(500);
  });
}

/** Classes not yet marked for a day (office follow-up list). */
export async function unmarkedClasses(user: UserContext, date: string) {
  checkDate(date);
  return staffTx(user, async (tx) => {
    const all = await tx.select({ id: classes.id, grade: classes.grade, section: classes.section }).from(classes).where(inCurrentYear()).orderBy(asc(classes.sortOrder), asc(classes.section));
    const marked = await tx
      .select({ classId: attendanceSessions.classId })
      .from(attendanceSessions)
      .where(eq(attendanceSessions.date, date));
    const done = new Set(marked.map((m) => m.classId));
    return all.filter((c) => !done.has(c.id)).map((c) => ({ ...c, name: className(c) }));
  });
}
