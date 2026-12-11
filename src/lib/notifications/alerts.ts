/**
 * Builders for the non-attendance parent alerts (run in the worker). Each returns the alerts;
 * deliverAlerts() de-duplicates and pushes. Texts are in each parent's language.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  attendanceSessions,
  classes,
  events,
  examResults,
  exams,
  feeInvoices,
  materials,
  notices,
  studentGuardians,
  students,
  subjects,
  users,
  type Language,
} from "@/db/schema";
import type { DB } from "@/lib/db";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { deliverAlerts, type Alert, type PushSender } from "./fanout";

const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Guardians (active) of the given students, with the child they are linked to. */
async function guardiansOf(db: DB, studentIds: string[], pref?: "notifyHomework" | "notifyNotices") {
  if (!studentIds.length) return [];
  return db
    .select({ userId: users.id, locale: users.preferredLanguage, studentId: students.id, firstName: students.firstName, schoolId: students.schoolId })
    .from(studentGuardians)
    .innerJoin(users, eq(users.id, studentGuardians.userId))
    .innerJoin(students, eq(students.id, studentGuardians.studentId))
    .where(and(inArray(studentGuardians.studentId, studentIds), eq(users.isActive, true), pref ? eq(users[pref], true) : undefined));
}

export async function resultAlerts(db: DB, examId: string, send?: PushSender) {
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
  if (!exam || exam.status !== "published") return { created: 0, pushed: 0 };
  const ids = (await db.select({ id: examResults.studentId }).from(examResults).where(and(eq(examResults.examId, examId), eq(examResults.withheld, false)))).map((r) => r.id);
  const alerts: Alert[] = (await guardiansOf(db, ids)).map((g) => {
    const t = getT(g.locale, "push");
    return {
      schoolId: g.schoolId,
      userId: g.userId,
      studentId: g.studentId,
      type: "result",
      title: t("resultTitle", { firstName: g.firstName }),
      body: t("resultBody", { firstName: g.firstName, exam: exam.name }),
      url: "/parent/results",
      dedupeKey: `result:${examId}:${g.studentId}:${g.userId}:${exam.publishedAt?.getTime() ?? 0}`,
    };
  });
  return deliverAlerts(db, alerts, send);
}

const pick = (n: typeof notices.$inferSelect, l: Language) => ({
  title: (l === "hi" ? n.titleHi : l === "gu" ? n.titleGu : null) || n.titleEn,
  body: (l === "hi" ? n.bodyHi : l === "gu" ? n.bodyGu : null) || n.bodyEn,
});
export const noticeText = pick;

/** Push a published notice to every parent it targets (and to teachers for whole-school notices). */
export async function noticeAlerts(db: DB, noticeId: string, send?: PushSender) {
  const [n] = await db.select().from(notices).where(eq(notices.id, noticeId));
  if (!n || !n.publishAt || n.publishAt > new Date()) return { created: 0, pushed: 0 };
  const target = await db
    .select({ id: students.id })
    .from(students)
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(and(eq(students.schoolId, n.schoolId), eq(students.status, "active"), n.targetClassIds.length ? inArray(students.classId, n.targetClassIds) : undefined));
  const seen = new Set<string>();
  const alerts: Alert[] = [];
  for (const g of await guardiansOf(db, target.map((t) => t.id), "notifyNotices")) {
    if (seen.has(g.userId)) continue; // one alert per parent, even with several children
    seen.add(g.userId);
    const txt = pick(n, g.locale);
    alerts.push({
      schoolId: n.schoolId,
      userId: g.userId,
      type: "notice",
      title: getT(g.locale, "push")("noticeTitle", { title: txt.title }),
      body: txt.body.slice(0, 180),
      url: `/parent/notices/${n.id}`,
      dedupeKey: `notice:${n.id}:${g.userId}`,
    });
  }
  const res = await deliverAlerts(db, alerts, send);
  await db.update(notices).set({ notifiedAt: new Date() }).where(and(eq(notices.id, noticeId), isNull(notices.notifiedAt)));
  return res;
}

export async function materialAlerts(db: DB, materialId: string, send?: PushSender) {
  const [m] = await db
    .select({ id: materials.id, classId: materials.classId, title: materials.title, type: materials.type, dueDate: materials.dueDate, subject: subjects.name, schoolId: materials.schoolId })
    .from(materials)
    .innerJoin(subjects, eq(subjects.id, materials.subjectId))
    .where(eq(materials.id, materialId));
  if (!m) return { created: 0, pushed: 0 };
  const ids = (await db.select({ id: students.id }).from(students).where(and(eq(students.classId, m.classId), eq(students.status, "active")))).map((s) => s.id);
  const alerts: Alert[] = (await guardiansOf(db, ids, "notifyHomework")).map((g) => {
    const t = getT(g.locale, "push");
    const due = m.dueDate ? t("homeworkDue", { date: formatDate(m.dueDate, g.locale, { day: "numeric", month: "short" }) }) : "";
    return {
      schoolId: m.schoolId,
      userId: g.userId,
      studentId: g.studentId,
      type: "material",
      title: t("homeworkTitle", { type: t(`materialTypes.${m.type}`), firstName: g.firstName }),
      body: t("homeworkBody", { subject: m.subject, title: m.title }) + due,
      url: `/parent/materials/${m.id}`,
      dedupeKey: `material:${m.id}:${g.studentId}:${g.userId}`,
    };
  });
  return deliverAlerts(db, alerts, send);
}

/** Reminder the day before an event, to every parent of the school (worker, hourly). */
export async function eventReminders(db: DB, now = new Date(), send?: PushSender) {
  const soon = await db
    .select()
    .from(events)
    .where(and(isNull(events.reminderSentAt), sql`${events.startsAt} > ${now}`, sql`${events.startsAt} <= ${new Date(now.getTime() + 26 * 3600_000)}`));
  let created = 0;
  for (const e of soon) {
    const ids = (await db.select({ id: students.id }).from(students).where(and(eq(students.schoolId, e.schoolId), eq(students.status, "active")))).map((s) => s.id);
    const seen = new Set<string>();
    const alerts: Alert[] = [];
    for (const g of await guardiansOf(db, ids, "notifyNotices")) {
      if (seen.has(g.userId)) continue;
      seen.add(g.userId);
      const t = getT(g.locale, "push");
      alerts.push({
        schoolId: e.schoolId,
        userId: g.userId,
        type: "event",
        title: t("eventTitle", { title: e.title }),
        body: t("eventBody", { date: formatDate(e.startsAt, g.locale), time: formatTime(e.startsAt, g.locale), venue: e.venue ? `, ${e.venue}` : "" }),
        url: `/parent/events/${e.id}`,
        dedupeKey: `event:${e.id}:${g.userId}`,
      });
    }
    created += (await deliverAlerts(db, alerts, send)).created;
    await db.update(events).set({ reminderSentAt: now }).where(eq(events.id, e.id));
  }
  return { events: soon.length, created };
}

/** Fee reminders for the given invoices (office "send reminders" or the daily job). */
export async function feeReminderAlerts(db: DB, invoiceIds: string[], stamp: string, send?: PushSender) {
  if (!invoiceIds.length) return { created: 0, pushed: 0 };
  const inv = await db.select().from(feeInvoices).where(and(inArray(feeInvoices.id, invoiceIds), eq(feeInvoices.status, "pending")));
  const byStudent = new Map(inv.map((i) => [i.studentId, i]));
  const alerts: Alert[] = (await guardiansOf(db, [...byStudent.keys()])).map((g) => {
    const i = byStudent.get(g.studentId)!;
    const t = getT(g.locale, "push");
    return {
      schoolId: g.schoolId,
      userId: g.userId,
      studentId: g.studentId,
      type: "fee",
      title: t("feeTitle", { firstName: g.firstName }),
      body: t("feeBody", { fee: i.title, amount: inr(i.amountPaise), date: formatDate(i.dueDate, g.locale, { day: "numeric", month: "short" }) }),
      url: "/parent/fees",
      dedupeKey: `fee:${i.id}:${g.userId}:${stamp}`,
    };
  });
  const res = await deliverAlerts(db, alerts, send);
  await db.update(feeInvoices).set({ lastReminderAt: new Date() }).where(inArray(feeInvoices.id, invoiceIds));
  return res;
}

export async function feePaidAlerts(db: DB, invoiceId: string, send?: PushSender) {
  const [i] = await db.select().from(feeInvoices).where(eq(feeInvoices.id, invoiceId));
  if (!i || i.status !== "paid") return { created: 0, pushed: 0 };
  const alerts: Alert[] = (await guardiansOf(db, [i.studentId])).map((g) => {
    const t = getT(g.locale, "push");
    return {
      schoolId: g.schoolId,
      userId: g.userId,
      studentId: g.studentId,
      type: "fee_paid",
      title: t("feePaidTitle"),
      body: t("feePaidBody", { amount: inr(i.amountPaise), firstName: g.firstName, fee: i.title, receipt: i.receiptNo ?? "" }),
      url: "/parent/fees",
      dedupeKey: `feepaid:${i.id}:${g.userId}`,
    };
  });
  return deliverAlerts(db, alerts, send);
}

/** Remind teachers that a class is still unmarked (DSH-10). Skips classes marked in the meantime. */
export async function nudgeAlerts(db: DB, date: string, targets: { classId: string; className: string; teacherIds: string[] }[], send?: PushSender) {
  if (!targets.length) return { created: 0, pushed: 0 };
  const marked = new Set(
    (await db.select({ classId: attendanceSessions.classId }).from(attendanceSessions).where(and(eq(attendanceSessions.date, date), inArray(attendanceSessions.classId, targets.map((t) => t.classId))))).map((r) => r.classId),
  );
  const open = targets.filter((t) => !marked.has(t.classId) && t.teacherIds.length);
  const teachers = open.length
    ? await db.select({ id: users.id, locale: users.preferredLanguage, schoolId: users.schoolId }).from(users).where(and(inArray(users.id, open.flatMap((t) => t.teacherIds)), eq(users.isActive, true)))
    : [];
  const byId = new Map(teachers.map((t) => [t.id, t]));
  const alerts: Alert[] = [];
  for (const t of open)
    for (const id of t.teacherIds) {
      const u = byId.get(id);
      if (!u) continue;
      const tr = getT(u.locale, "push");
      alerts.push({
        schoolId: u.schoolId,
        userId: u.id,
        type: "nudge",
        title: tr("nudgeTitle"),
        body: tr("nudgeBody", { className: t.className }),
        url: `/teacher/attendance/${t.classId}`,
        dedupeKey: `nudge:${t.classId}:${date}:${u.id}`,
      });
    }
  return deliverAlerts(db, alerts, send);
}
