/**
 * DPDP Act 2023 (D-023): parents accept the privacy notice once (recorded with time and IP), can
 * download everything the school holds about them and their children, and can ask for deletion.
 * The office handles deletion requests (school records such as results and fees may have to be
 * kept by law; the office decides and records the outcome).
 */
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  attendanceRecords,
  attendanceSessions,
  consents,
  dataRequests,
  examResults,
  exams,
  feeInvoices,
  notifications,
  studentGuardians,
  students,
  users,
} from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { audit, clean, ServiceError, staffTx } from "./common";

/** Bump when the privacy notice text changes: everyone is asked to accept again. */
export const PRIVACY_VERSION = "2026-12";

export async function hasConsent(user: UserContext) {
  const [c] = await withUser(user, (tx) => tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, user.id), eq(consents.version, PRIVACY_VERSION))));
  return !!c;
}

export async function recordConsent(user: UserContext, ip: string | null) {
  await withUser(user, async (tx) => {
    await tx.insert(consents).values({ userId: user.id, version: PRIVACY_VERSION, ip }).onConflictDoNothing();
    await audit(tx, user, "privacy.consent", "user", user.id, { version: PRIVACY_VERSION });
  });
}

/** Everything about the user and their children, as JSON (RLS keeps it to their own data). */
export async function exportMyData(user: UserContext) {
  return withUser(user, async (tx) => {
    const [me] = await tx
      .select({ id: users.id, name: users.name, phone: users.phone, email: users.email, role: users.role, preferredLanguage: users.preferredLanguage, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt })
      .from(users)
      .where(eq(users.id, user.id));
    const links = await tx.select().from(studentGuardians).where(eq(studentGuardians.userId, user.id));
    const ids = links.map((l) => l.studentId);
    const kids = ids.length ? await tx.select().from(students) : [];
    const attendance = ids.length
      ? await tx
          .select({ studentId: attendanceRecords.studentId, date: attendanceSessions.date, status: attendanceRecords.status, reason: attendanceRecords.reason })
          .from(attendanceRecords)
          .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
          .orderBy(attendanceSessions.date)
      : [];
    const results = await tx.select({ exam: exams.name, studentId: examResults.studentId, percentage: examResults.percentage, grade: examResults.grade, passed: examResults.passed }).from(examResults).innerJoin(exams, eq(exams.id, examResults.examId));
    const fees = await tx.select().from(feeInvoices);
    const alerts = await tx.select({ type: notifications.type, title: notifications.title, body: notifications.body, createdAt: notifications.createdAt }).from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt));
    const myConsents = await tx.select().from(consents).where(eq(consents.userId, user.id));
    await audit(tx, user, "privacy.export", "user", user.id);
    return { exportedAt: new Date().toISOString(), account: me, consents: myConsents, children: kids.filter((k) => ids.includes(k.id)), relations: links, attendance, results, fees, notifications: alerts };
  });
}

export async function requestDeletion(user: UserContext, note: string | null) {
  return withUser(user, async (tx) => {
    const [open] = await tx.select({ id: dataRequests.id }).from(dataRequests).where(and(eq(dataRequests.userId, user.id), eq(dataRequests.kind, "delete"), isNull(dataRequests.resolvedAt)));
    if (open) return open.id;
    const [r] = await tx.insert(dataRequests).values({ schoolId: user.schoolId, userId: user.id, kind: "delete", note: clean(note) }).returning({ id: dataRequests.id });
    await audit(tx, user, "privacy.delete_request", "user", user.id);
    return r.id;
  });
}

export async function listDataRequests(user: UserContext) {
  return staffTx(user, (tx) =>
    tx
      .select({ id: dataRequests.id, kind: dataRequests.kind, note: dataRequests.note, createdAt: dataRequests.createdAt, resolvedAt: dataRequests.resolvedAt, userId: users.id, name: users.name, phone: users.phone })
      .from(dataRequests)
      .innerJoin(users, eq(users.id, dataRequests.userId))
      .orderBy(desc(dataRequests.createdAt)),
  );
}

export async function resolveDataRequest(user: UserContext, id: string, outcome: string) {
  if (!clean(outcome)) throw new ServiceError("invalid", "Write what was done (e.g. account deactivated, data deleted, records kept as required by law).");
  return staffTx(user, async (tx) => {
    const r = await tx.update(dataRequests).set({ resolvedAt: new Date(), resolvedBy: user.id }).where(and(eq(dataRequests.id, id), isNull(dataRequests.resolvedAt))).returning({ userId: dataRequests.userId });
    if (!r.length) throw new ServiceError("not_found", "Request not found or already closed.");
    await audit(tx, user, "privacy.request_resolved", "user", r[0].userId, { outcome });
  });
}
