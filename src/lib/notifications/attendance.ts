/**
 * Builds and sends parent alerts for one attendance session (runs in the worker).
 *
 * Idempotency: each alert has a dedupe key made of date + student + guardian + the record's
 * updated_at. Re-running the job (retries, double taps, re-saves with no change) inserts
 * nothing new. If the teacher changes a student's status, updated_at changes, so exactly one
 * new "Correction" alert goes out.
 */
import { and, eq, like } from "drizzle-orm";
import {
  attendanceRecords,
  attendanceSessions,
  classes,
  notificationDeliveries,
  notifications,
  schools,
  studentGuardians,
  students,
  users,
  type SchoolSettings,
} from "@/db/schema";
import type { DB } from "@/lib/db";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { todayIST } from "@/lib/dates";
import { sendPushToUser, type PushPayload } from "./push";

export type AttendanceNotifyResult = { created: number; pushed: number; skipped: number };

type Sender = (db: DB, userId: string, payload: PushPayload) => Promise<{ sent: number; failed: number; subscriptions: number; error?: string }>;

export async function notifyAttendanceSession(db: DB, sessionId: string, send: Sender = sendPushToUser): Promise<AttendanceNotifyResult> {
  const [session] = await db
    .select({
      id: attendanceSessions.id,
      date: attendanceSessions.date,
      period: attendanceSessions.period,
      schoolId: attendanceSessions.schoolId,
      grade: classes.grade,
      section: classes.section,
      settings: schools.settings,
    })
    .from(attendanceSessions)
    .innerJoin(classes, eq(classes.id, attendanceSessions.classId))
    .innerJoin(schools, eq(schools.id, attendanceSessions.schoolId))
    .where(eq(attendanceSessions.id, sessionId));
  if (!session) return { created: 0, pushed: 0, skipped: 0 };

  const settings = session.settings as SchoolSettings;
  const className = `${session.grade}-${session.section}`;
  const isPast = session.date < todayIST();

  const rows = await db
    .select({
      recordId: attendanceRecords.id,
      status: attendanceRecords.status,
      updatedAt: attendanceRecords.updatedAt,
      studentId: students.id,
      firstName: students.firstName,
      lastName: students.lastName,
      guardianId: users.id,
      locale: users.preferredLanguage,
    })
    .from(attendanceRecords)
    .innerJoin(students, eq(students.id, attendanceRecords.studentId))
    .innerJoin(studentGuardians, eq(studentGuardians.studentId, students.id))
    .innerJoin(users, eq(users.id, studentGuardians.userId))
    .where(and(eq(attendanceRecords.sessionId, sessionId), eq(users.isActive, true), eq(users.notifyAttendance, true)));

  let created = 0;
  let pushed = 0;
  let skipped = 0;

  for (const r of rows) {
    const base = `att:${session.date}:${session.period}:${r.studentId}:${r.guardianId}`;
    const dedupeKey = `${base}:${r.updatedAt.getTime()}`;

    const earlier = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(like(notifications.dedupeKey, `${base}:%`))
      .limit(1);
    const isCorrection = earlier.length > 0;

    // "absent only" mode: skip present alerts, except a correction back to present.
    if (settings.notifyMode === "absent_only" && r.status === "present" && !isCorrection) {
      skipped++;
      continue;
    }

    const t = getT(r.locale, "push");
    const vars = {
      firstName: r.firstName,
      name: `${r.firstName} ${r.lastName}`,
      className,
      time: formatTime(r.updatedAt, r.locale),
    };
    let title: string;
    let body: string;
    if (isPast) {
      // The office marked or corrected an earlier day: say which day, never "today".
      const pastVars = {
        ...vars,
        date: formatDate(session.date, r.locale, { day: "numeric", month: "short" }),
        status: getT(r.locale, "common")(`status.${r.status}`),
      };
      title = t("pastTitle", pastVars);
      body = t("pastBody", pastVars);
    } else {
      title = (isCorrection ? t("correctionPrefix") : "") + t(`${r.status}Title`, vars);
      body = t(`${r.status}Body`, vars);
    }

    const [n] = await db
      .insert(notifications)
      .values({
        schoolId: session.schoolId,
        userId: r.guardianId,
        studentId: r.studentId,
        type: "attendance",
        title,
        body,
        url: "/parent",
        data: { sessionId, status: r.status, date: session.date, correction: isCorrection },
        dedupeKey,
      })
      .onConflictDoNothing({ target: notifications.dedupeKey })
      .returning({ id: notifications.id });
    if (!n) continue; // already sent earlier (job retry / unchanged re-save)
    created++;

    const res = await send(db, r.guardianId, { title, body, url: "/parent", tag: `att-${r.studentId}-${session.date}` });
    await db.insert(notificationDeliveries).values({
      notificationId: n.id,
      channel: "push",
      status: res.subscriptions === 0 ? "skipped" : res.sent > 0 ? "sent" : "failed",
      error: res.subscriptions === 0 ? "no push subscription" : res.error ?? null,
    });
    if (res.sent > 0) pushed++;
  }

  return { created, pushed, skipped };
}
