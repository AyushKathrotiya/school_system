/** Attendance save + parent notification enqueue/dispatch (PWA-08, NTF-01/02/06, ATT-05/07/08). */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, like, sql } from "drizzle-orm";

vi.mock("@/lib/dates", async (orig) => ({
  ...(await orig<typeof import("@/lib/dates")>()),
  todayIST: () => "2026-12-09", // a Wednesday, not a holiday
}));

import { closeDb, systemDb } from "@/lib/db";
import { AttendanceError, saveAttendance } from "@/lib/attendance";
import { notifyAttendanceSession } from "@/lib/notifications/attendance";
import { attendanceAudit, attendanceRecords, attendanceSessions, notificationDeliveries, notifications, schools } from "@/db/schema";
import { classId, studentByName, userByPhone } from "./helpers";

afterAll(closeDb);

const sent: { userId: string; title: string }[] = [];
const fakeSend = async (_db: unknown, userId: string, p: { title: string }) => {
  sent.push({ userId, title: p.title });
  return { sent: 1, failed: 0, subscriptions: 1 };
};

beforeEach(async () => {
  sent.length = 0;
  await systemDb.execute(sql`TRUNCATE attendance_sessions, attendance_audit, notifications CASCADE`);
  await systemDb.update(schools).set({ settings: { attendanceMode: "day", notifyMode: "all", timezone: "Asia/Kolkata" } });
});

describe("saveAttendance", () => {
  it("saves the whole class in one go, everyone present except the tapped students", async () => {
    const kavita = await userByPhone("9800000001");
    const ananya = await studentByName("Ananya", "Joshi");
    const res = await saveAttendance(kavita, { classId: await classId("7-B"), absentIds: [ananya.id], durationSeconds: 28 });
    expect(res.created).toBe(true);
    const recs = await systemDb.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, res.sessionId));
    expect(recs).toHaveLength(40);
    expect(recs.filter((r) => r.status === "absent").map((r) => r.studentId)).toEqual([ananya.id]);
    const [s] = await systemDb.select().from(attendanceSessions).where(eq(attendanceSessions.id, res.sessionId));
    expect(s.durationSeconds).toBe(28);
  });

  it("re-saving updates the same session (no duplicates) and audits only real changes", async () => {
    const kavita = await userByPhone("9800000001");
    const cls = await classId("7-B");
    const ananya = await studentByName("Ananya", "Joshi");
    const a = await saveAttendance(kavita, { classId: cls, absentIds: [ananya.id], durationSeconds: 20 });
    const b = await saveAttendance(kavita, { classId: cls, absentIds: [ananya.id], durationSeconds: 5 });
    expect(b.sessionId).toBe(a.sessionId);
    expect(b.created).toBe(false);
    const auditCount = async () => (await systemDb.select().from(attendanceAudit).where(eq(attendanceAudit.sessionId, a.sessionId))).length;
    expect(await auditCount()).toBe(40); // initial inserts only
    await saveAttendance(kavita, { classId: cls, absentIds: [], durationSeconds: 5 }); // Ananya now present
    expect(await auditCount()).toBe(41);
    const [change] = await systemDb.select().from(attendanceAudit).where(and(eq(attendanceAudit.sessionId, a.sessionId), eq(attendanceAudit.oldStatus, "absent")));
    expect(change.newStatus).toBe("present");
  });

  it("a teacher cannot mark a class they are not assigned to", async () => {
    const kavita = await userByPhone("9800000001");
    await expect(saveAttendance(kavita, { classId: await classId("3-A"), absentIds: [], durationSeconds: 10 })).rejects.toBeInstanceOf(AttendanceError);
  });

  it("a parent cannot mark attendance", async () => {
    const rajesh = await userByPhone("9800000011");
    await expect(saveAttendance(rajesh, { classId: await classId("7-B"), absentIds: [], durationSeconds: 10 })).rejects.toBeInstanceOf(AttendanceError);
  });
});

describe("parent notifications", () => {
  it("sends one alert per guardian per student, in the guardian's language", async () => {
    const kavita = await userByPhone("9800000001");
    const ananya = await studentByName("Ananya", "Joshi");
    const { sessionId } = await saveAttendance(kavita, { classId: await classId("7-B"), absentIds: [ananya.id], durationSeconds: 10 });
    const res = await notifyAttendanceSession(systemDb, sessionId, fakeSend);
    expect(res.created).toBe(41); // 40 students, Aarav has two parents
    const rajesh = await userByPhone("9800000011");
    const meena = await userByPhone("9800000012");
    const [r] = await systemDb.select().from(notifications).where(eq(notifications.userId, rajesh.id));
    expect(r.title).toBe("✅ Aarav reached school");
    expect(r.body).toMatch(/^Aarav Patel was marked Present in Class 7-B today at /);
    const [m] = await systemDb.select().from(notifications).where(eq(notifications.userId, meena.id));
    expect(m.title).toBe("✅ Aarav સ્કૂલે પહોંચી ગયા"); // Meena prefers Gujarati
    const [abs] = await systemDb.select().from(notifications).where(eq(notifications.studentId, ananya.id));
    expect(abs.data?.status).toBe("absent");
    expect(abs.body).toContain("ગેરહાજર"); // her parent prefers Gujarati
    expect((await systemDb.select().from(notificationDeliveries)).every((d) => d.status === "sent")).toBe(true);
  });

  it("is idempotent: running the job again or re-saving unchanged sends nothing new", async () => {
    const kavita = await userByPhone("9800000001");
    const cls = await classId("7-B");
    const { sessionId } = await saveAttendance(kavita, { classId: cls, absentIds: [], durationSeconds: 10 });
    await notifyAttendanceSession(systemDb, sessionId, fakeSend);
    const again = await notifyAttendanceSession(systemDb, sessionId, fakeSend);
    expect(again.created).toBe(0);
    await saveAttendance(kavita, { classId: cls, absentIds: [], durationSeconds: 10 });
    expect((await notifyAttendanceSession(systemDb, sessionId, fakeSend)).created).toBe(0);
    expect(sent).toHaveLength(41);
  });

  it("a status change sends exactly one correction alert", async () => {
    const kavita = await userByPhone("9800000001");
    const cls = await classId("7-B");
    const aarav = await studentByName("Aarav", "Patel");
    const { sessionId } = await saveAttendance(kavita, { classId: cls, absentIds: [], durationSeconds: 10 });
    await notifyAttendanceSession(systemDb, sessionId, fakeSend);
    await saveAttendance(kavita, { classId: cls, absentIds: [aarav.id], durationSeconds: 10 });
    const res = await notifyAttendanceSession(systemDb, sessionId, fakeSend);
    expect(res.created).toBe(2); // both of Aarav's parents
    const corrections = await systemDb.select().from(notifications).where(like(notifications.title, "Correction:%"));
    expect(corrections).toHaveLength(1); // Rajesh (English); Meena's is in Gujarati
    expect(corrections[0].title).toBe("Correction: ⚠️ Aarav is absent today");
  });

  it("'absent only' mode skips present alerts", async () => {
    await systemDb.update(schools).set({ settings: { attendanceMode: "day", notifyMode: "absent_only", timezone: "Asia/Kolkata" } });
    const kavita = await userByPhone("9800000001");
    const ananya = await studentByName("Ananya", "Joshi");
    const { sessionId } = await saveAttendance(kavita, { classId: await classId("7-B"), absentIds: [ananya.id], durationSeconds: 10 });
    const res = await notifyAttendanceSession(systemDb, sessionId, fakeSend);
    expect(res.created).toBe(1);
    expect(res.skipped).toBe(40);
  });

  it("records 'skipped' delivery when the parent has no push subscription", async () => {
    const kavita = await userByPhone("9800000001");
    const { sessionId } = await saveAttendance(kavita, { classId: await classId("7-B"), absentIds: [], durationSeconds: 10 });
    await notifyAttendanceSession(systemDb, sessionId, async () => ({ sent: 0, failed: 0, subscriptions: 0 }));
    const d = await systemDb.select().from(notificationDeliveries);
    expect(d.every((x) => x.status === "skipped" && x.error === "no push subscription")).toBe(true);
  });
});
