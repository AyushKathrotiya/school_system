/**
 * Uploaded result PDFs and withheld results (RES-01/02/08/09), notice edits, pins, expiry and read
 * receipts (NOT-10/11/12, REP-06), material edits (MAT-09), staff attendance (DSH-11), teacher nudges
 * (DSH-10), live dashboard events (DSH-07), health check (OPS-05) and security headers (SEC-04).
 *
 * Works on whatever year is current when it runs (results.test.ts may already have started a new
 * year), so classes and roll numbers are looked up, never assumed.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, like, sql } from "drizzle-orm";
import { closeDb, systemDb, withUser, type UserContext } from "@/lib/db";
import { classes, examResults, materials, noticeReads, notices, notifications, staffAttendance, students, subjects } from "@/db/schema";
import { redis } from "@/lib/redis";
import { getFile } from "@/lib/storage";
import { todayIST } from "@/lib/dates";
import { ServiceError } from "@/lib/services/common";
import { createUploadExam, matchFiles, previewResultFiles, removeResultFile, saveResultFiles } from "@/lib/services/result-uploads";
import { computeResults, listExams, listResults, myResults, publishExam, setExamStatus, setResultWithheld } from "@/lib/services/exams";
import { resultAlerts, nudgeAlerts, noticeAlerts } from "@/lib/notifications/alerts";
import { createNotice, getNotice, listNotices, markNoticeRead, noticeReport, unpublishNotice, updateNotice, websiteNotices } from "@/lib/services/notices";
import { createMaterial, updateMaterial } from "@/lib/services/materials";
import { markStaffAttendance, nudgeTargets, staffDay } from "@/lib/services/staff-attendance";
import ExcelJS from "exceljs";
import { dailyAttendance, dailyAttendancePdf, dailyAttendanceXlsx, dashboard, lowAttendance, lowAttendanceXlsx, studentsExportXlsx } from "@/lib/services/reports";
import { saveAttendance } from "@/lib/attendance";
import { liveChannel, publishAttendanceSaved } from "@/lib/live";
import { PDFDocument } from "pdf-lib";
import { renderDailyReport } from "@/lib/pdf/daily-report";
import { checkHealth, WORKER_HEARTBEAT_KEY } from "@/lib/health";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security-headers";
import { userByEmail, userByPhone } from "./helpers";

const fakeSend = async () => ({ sent: 1, failed: 0, subscriptions: 1 });
const PDF = (tag = "x") => Buffer.from(`%PDF-1.4\n%${tag}\n`);
let admin: UserContext, kavita: UserContext, nilesh: UserContext, rajesh: UserContext, meena: UserContext;

async function code(p: Promise<unknown>) {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof ServiceError ? e.code : String((e as Error).message);
  }
}

/** A student's current class and roll number. */
async function placement(first: string, last: string) {
  const [s] = await systemDb
    .select({ id: students.id, admissionNo: students.admissionNo, rollNo: students.rollNo, classId: classes.id, grade: classes.grade, section: classes.section })
    .from(students)
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(and(eq(students.firstName, first), eq(students.lastName, last)));
  return s;
}

beforeAll(async () => {
  admin = await userByEmail("admin@pgvora.test");
  kavita = await userByPhone("9800000001");
  nilesh = await userByPhone("9800000002");
  rajesh = await userByPhone("9800000011");
  meena = await userByPhone("9800000012");
});
afterAll(async () => {
  await closeDb();
  redis.disconnect();
});

describe("matching uploaded result files", () => {
  const roster = [
    { studentId: "s12", name: "Aarav Patel", classId: "c", className: "7-B", section: "B", rollNo: 12, admissionNo: "PGV1012" },
    { studentId: "s3", name: "Ananya Joshi", classId: "c", className: "7-B", section: "B", rollNo: 3, admissionNo: "PGV1003" },
    { studentId: "a5", name: "Someone Else", classId: "d", className: "7-A", section: "A", rollNo: 5, admissionNo: "PGV2005" },
  ];
  it("reads class + roll in the usual spellings, or the admission number", () => {
    const names = ["7B_12.pdf", "7-b-3.PDF", "Std 7 A 5.pdf"];
    const m = matchFiles("7", roster, names.map((name) => ({ name, data: PDF() })));
    expect(m.map((x) => (x.ok ? x.studentId : x.reason))).toEqual(["s12", "s3", "a5"]);
    const adm = matchFiles("7", roster, [{ name: "pgv-1012.pdf", data: PDF() }]);
    expect(adm[0]).toMatchObject({ ok: true, studentId: "s12", by: "admission" });
  });
  it("explains every file it cannot use", () => {
    const m = matchFiles("7", roster, [
      { name: "7B_99.pdf", data: PDF() },
      { name: "8B_12.pdf", data: PDF() },
      { name: "result.pdf", data: PDF() },
      { name: "7B_3.pdf", data: Buffer.from("not a pdf") },
      { name: "7B_12.pdf", data: PDF() },
      { name: "PGV1012.pdf", data: PDF() },
    ]);
    const reasons = m.map((x) => (x.ok ? "ok" : x.reason));
    expect(reasons[0]).toMatch(/roll number 99/);
    expect(reasons[1]).toMatch(/Std 8/);
    expect(reasons[2]).toMatch(/Name the file/);
    expect(reasons[3]).toMatch(/not a PDF/);
    expect(reasons[4]).toBe("ok");
    expect(reasons[5]).toMatch(/already has a file/);
  });
  it("a file can be matched by hand", () => {
    const m = matchFiles("7", roster, [{ name: "scan 001.pdf", data: PDF() }], { "scan 001.pdf": "s3" });
    expect(m[0]).toMatchObject({ ok: true, studentId: "s3", by: "manual" });
    const bad = matchFiles("7", roster, [{ name: "scan 002.pdf", data: PDF() }], { "scan 002.pdf": "nobody" });
    expect(bad[0].ok).toBe(false);
  });
});

describe("uploaded result PDFs", () => {
  it("upload → review → publish; parents see only their child's PDF; withheld stays hidden", async () => {
    const aarav = await placement("Aarav", "Patel");
    const ananya = await placement("Ananya", "Joshi");
    const tag = `${aarav.grade}${aarav.section}`;
    expect(await code(createUploadExam(kavita, { grade: aarav.grade, name: "x" }))).toBe("forbidden");
    expect(await code(createUploadExam(admin, { grade: "42", name: "x" }))).toBe("invalid");
    const examId = await createUploadExam(admin, { grade: aarav.grade, name: "Semester 1 (PDF)" });
    expect(await code(createUploadExam(admin, { grade: aarav.grade, name: "Semester 1 (PDF)" }))).toBe("conflict");
    expect((await listExams(admin)).find((e) => e.id === examId)?.source).toBe("upload");

    // Marks-only actions are refused for an upload exam.
    expect(await code(setExamStatus(admin, examId, "open"))).toBe("invalid");
    expect(await code(computeResults(admin, examId))).toBe("invalid");
    expect(await code(publishExam(admin, examId))).toBe("invalid"); // nothing uploaded yet

    const files = [
      { name: `${tag}_${aarav.rollNo}.pdf`, data: PDF("aarav-v1") },
      { name: `${ananya.admissionNo}.pdf`, data: PDF("ananya") },
      { name: "unknown.pdf", data: PDF() },
    ];
    expect(await code(previewResultFiles(kavita, examId, files))).toBe("forbidden");
    expect(await code(previewResultFiles(admin, examId, []))).toBe("invalid");
    expect(await code(previewResultFiles(admin, examId, [files[0], files[0]]))).toBe("invalid");
    const preview = await previewResultFiles(admin, examId, files);
    expect(preview.matches.filter((m) => m.ok)).toHaveLength(2);
    expect(preview.missing.map((s) => s.studentId)).not.toContain(aarav.id);
    expect(preview.missing.length).toBe(preview.students.length - 2);
    expect(await systemDb.select().from(examResults).where(eq(examResults.examId, examId))).toHaveLength(0); // preview saves nothing

    const saved = await saveResultFiles(admin, examId, files);
    expect(saved.saved).toBe(2);
    expect(saved.skipped.map((s) => s.fileName)).toEqual(["unknown.pdf"]);
    const again = await previewResultFiles(admin, examId, [files[0]]);
    expect(again.matches[0]).toMatchObject({ ok: true, replaces: true });

    // Not visible to parents before publishing.
    expect((await myResults(rajesh)).filter((r) => r.examId === examId)).toHaveLength(0);
    await publishExam(admin, examId); // straight from draft
    const mine = (await myResults(rajesh)).filter((r) => r.examId === examId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ studentId: aarav.id, source: "upload", hasFile: true, percentage: null });
    const [row] = await withUser(rajesh, (tx) => tx.select({ key: examResults.fileKey }).from(examResults).where(and(eq(examResults.examId, examId), eq(examResults.studentId, ananya.id))));
    expect(row).toBeUndefined(); // another family's child

    const alerts = await resultAlerts(systemDb, examId, fakeSend);
    expect(alerts.created).toBeGreaterThan(0);

    // Replace a wrong file after publishing (RES-08).
    await saveResultFiles(admin, examId, [{ name: `${tag}-${aarav.rollNo}.pdf`, data: PDF("aarav-v2") }]);
    const [r] = await systemDb.select().from(examResults).where(and(eq(examResults.examId, examId), eq(examResults.studentId, aarav.id)));
    expect((await getFile(r.fileKey!))?.body.toString()).toContain("aarav-v2");

    // Withhold (RES-09): hidden from the parent, shown to the office.
    expect(await setResultWithheld(admin, examId, aarav.id, true)).toBe(false);
    expect((await myResults(rajesh)).filter((x) => x.examId === examId)).toHaveLength(0);
    expect((await listResults(admin, examId)).find((x) => x.studentId === aarav.id)?.withheld).toBe(true);
    expect(await code(setResultWithheld(kavita, examId, aarav.id, false))).toBe("forbidden");
    expect(await setResultWithheld(admin, examId, aarav.id, false)).toBe(true); // released → caller alerts
    expect((await myResults(rajesh)).filter((x) => x.examId === examId)).toHaveLength(1);

    // Remove one file.
    await removeResultFile(admin, examId, ananya.id);
    expect(await code(removeResultFile(admin, examId, ananya.id))).toBe("not_found");
    expect(await getFile(`results/${examId}/${ananya.id}.pdf`)).toBeNull();
  });

  it("withheld results get no alert", async () => {
    const aarav = await placement("Aarav", "Patel");
    const examId = await createUploadExam(admin, { grade: aarav.grade, name: "Withheld check" });
    await saveResultFiles(admin, examId, [{ name: `${aarav.admissionNo}.pdf`, data: PDF() }]);
    await setResultWithheld(admin, examId, aarav.id, true);
    await publishExam(admin, examId);
    expect((await resultAlerts(systemDb, examId, fakeSend)).created).toBe(0);
  });

  it("PDFs cannot be uploaded to a marks exam", async () => {
    const [marksExam] = (await listExams(admin)).filter((e) => e.source === "marks");
    if (!marksExam) return; // the year may have none left after promotion
    expect(await code(previewResultFiles(admin, marksExam.id, [{ name: "a.pdf", data: PDF() }]))).toBe("invalid");
  });
});

describe("notices: edit, unpublish, pin, expiry, read receipts", () => {
  it("edits keep the author rule, and the office alone can pin", async () => {
    const c = (await placement("Aarav", "Patel")).classId;
    expect(await code(createNotice(kavita, { category: "event", titleEn: "Pinned?", bodyEn: "x", targetClassIds: [c], pinned: true, publish: "now" }))).toBe("forbidden");
    const mine = await createNotice(kavita, { category: "event", titleEn: "Picnic", bodyEn: "Bring lunch", targetClassIds: [c], publish: "now" });
    const office = await createNotice(admin, { category: "circular", titleEn: "Uniform rule", bodyEn: "From Monday", publish: "now", attachment: { name: "rule.pdf", data: PDF("rule") } });

    await updateNotice(kavita, mine.id, { category: "event", titleEn: "Picnic (changed)", bodyEn: "Bring lunch and water", targetClassIds: [c] });
    expect((await getNotice(rajesh, mine.id, "en")).title).toBe("Picnic (changed)");
    expect(await code(updateNotice(kavita, office.id, { category: "circular", titleEn: "hack", bodyEn: "x", targetClassIds: [c] }))).toBe("not_found");
    expect(await code(updateNotice(rajesh, office.id, { category: "circular", titleEn: "hack", bodyEn: "x" }))).toBe("forbidden");

    // Replace and remove the PDF; the old file is deleted.
    const [before] = await systemDb.select().from(notices).where(eq(notices.id, office.id));
    await updateNotice(admin, office.id, { category: "circular", titleEn: "Uniform rule", bodyEn: "From Monday", attachment: { name: "rule-v2.pdf", data: PDF("v2") } });
    const [after] = await systemDb.select().from(notices).where(eq(notices.id, office.id));
    expect(after.attachmentKey).not.toBe(before.attachmentKey);
    expect(await getFile(before.attachmentKey!)).toBeNull();
    await updateNotice(admin, office.id, { category: "circular", titleEn: "Uniform rule", bodyEn: "From Monday", attachment: "remove" });
    expect((await getNotice(admin, office.id, "en")).hasAttachment).toBe(false);

    // Unpublish hides it from parents.
    await unpublishNotice(kavita, mine.id);
    expect(await code(getNotice(rajesh, mine.id, "en"))).toBe("not_found");
    expect(await code(unpublishNotice(kavita, mine.id))).toBe("invalid");
  });

  it("pinned first for parents; expired hidden from lists and the website but still opens from an alert", async () => {
    const pin = await createNotice(admin, { category: "holiday", titleEn: "Pinned holiday list", bodyEn: "x", publish: "now", pinned: true, showOnWebsite: true });
    await createNotice(admin, { category: "event", titleEn: "Newer plain notice", bodyEn: "x", publish: "now" });
    const list = await listNotices(meena, "en");
    expect(list[0].id).toBe(pin.id);
    expect((await websiteNotices(systemDb))[0].id).toBe(pin.id);

    const old = await createNotice(admin, { category: "event", titleEn: "Expiring", bodyEn: "x", publish: "now", showOnWebsite: true, expiresAt: new Date(Date.now() + 60_000) });
    expect(await code(createNotice(admin, { category: "event", titleEn: "Bad", bodyEn: "x", publish: "now", expiresAt: new Date(Date.now() - 60_000) }))).toBe("invalid");
    await systemDb.update(notices).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(notices.id, old.id));
    expect((await listNotices(meena, "en")).map((n) => n.id)).not.toContain(old.id);
    expect((await websiteNotices(systemDb)).map((n) => n.id)).not.toContain(old.id);
    expect((await getNotice(meena, old.id, "en")).title).toBe("Expiring");
    expect((await listNotices(admin, "en")).map((n) => n.id)).toContain(old.id); // office still sees it
  });

  it("read receipts: own reads only, counts for the office and the author, report totals", async () => {
    const c = (await placement("Aarav", "Patel")).classId;
    const n = await createNotice(kavita, { category: "meeting", titleEn: "PTM Saturday", bodyEn: "10 am", targetClassIds: [c], publish: "now" });
    const other = await createNotice(admin, { category: "exam", titleEn: "Std 99 only", bodyEn: "x", targetClassIds: [(await placement("Dev", "Solanki")).classId], publish: "now" });
    expect((await getNotice(rajesh, n.id, "en")).read).toBe(false);
    await markNoticeRead(rajesh, n.id);
    await markNoticeRead(rajesh, n.id); // twice is fine
    await markNoticeRead(meena, n.id);
    expect(await code(markNoticeRead(rajesh, other.id))).toBe("not_found");
    // A parent cannot write a read row for someone else, or read others' rows.
    await expect(withUser(rajesh, (tx) => tx.insert(noticeReads).values({ noticeId: n.id, userId: meena.id }))).rejects.toThrow();
    expect(await withUser(rajesh, (tx) => tx.select().from(noticeReads).where(eq(noticeReads.noticeId, n.id)))).toHaveLength(1);

    const parentView = await getNotice(rajesh, n.id, "en");
    expect(parentView).toMatchObject({ read: true, readCount: null });
    expect((await getNotice(kavita, n.id, "en")).readCount).toBe(2);
    expect((await getNotice(admin, n.id, "en")).readCount).toBe(2);

    await noticeAlerts(systemDb, n.id, fakeSend);
    expect(await code(noticeReport(kavita))).toBe("forbidden");
    const row = (await noticeReport(admin)).find((r) => r.id === n.id)!;
    const alerted = await systemDb.select().from(notifications).where(like(notifications.dedupeKey, `notice:${n.id}:%`));
    expect(row).toMatchObject({ reads: 2, alerted: alerted.length, wholeSchool: false, classes: 1 });
    expect(row.alerted).toBeGreaterThan(0);
  });
});

describe("editing study materials", () => {
  it("authors edit their own; video links stay checked; a new file replaces the old", async () => {
    const c = (await placement("Aarav", "Patel")).classId;
    const subjectId = (await systemDb.select().from(subjects)).find((s) => s.name === "English")!.id;
    const assigned = await withUser(kavita, async (tx) => (await tx.select({ id: classes.id }).from(classes).where(eq(classes.id, c))).length);
    if (!assigned) return; // after promotion Kavita may not teach Aarav's class
    const notes = await createMaterial(kavita, { classId: c, subjectId, title: "Old notes", type: "notes", file: { name: "a.pdf", data: PDF("old") } });
    const video = await createMaterial(kavita, { classId: c, subjectId, title: "Video", type: "video", videoUrl: "https://youtu.be/dQw4w9WgXcQ" });
    const id = typeof notes === "string" ? notes : (notes as { id: string }).id;
    const vid = typeof video === "string" ? video : (video as { id: string }).id;

    const [before] = await systemDb.select().from(materials).where(eq(materials.id, id));
    await updateMaterial(kavita, id, { title: "New notes", chapter: "Ch 4", file: { name: "b.pdf", data: PDF("new") } });
    const [after] = await systemDb.select().from(materials).where(eq(materials.id, id));
    expect(after).toMatchObject({ title: "New notes", chapter: "Ch 4", fileName: "b.pdf" });
    expect(await getFile(before.fileKey!)).toBeNull();

    expect(await code(updateMaterial(kavita, vid, { title: "Video", videoUrl: "https://example.com/v" }))).toBe("invalid");
    await updateMaterial(kavita, vid, { title: "Video 2", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    expect(await code(updateMaterial(kavita, id, { title: "" }))).toBe("invalid");
    expect(await code(updateMaterial(rajesh, id, { title: "x" }))).toBe("forbidden");
    expect(await code(updateMaterial(nilesh, id, { title: "x" }))).toBe("not_found");
    expect(await code(updateMaterial(kavita, id, { title: "x", file: { name: "x.exe", data: Buffer.from("MZ...") } }))).toBe("invalid");
  });
});

describe("staff attendance and the dashboard", () => {
  it("office marks staff; parents can't be marked; no future dates; teachers see only their own", async () => {
    const today = todayIST();
    const day = await staffDay(admin, today);
    expect(day.some((p) => p.role === "parent")).toBe(false);
    expect(day.find((p) => p.userId === kavita.id)?.status ?? null).toBeNull();

    const tomorrow = new Date(Date.parse(today) + 86400_000).toISOString().slice(0, 10);
    expect(await code(markStaffAttendance(admin, tomorrow, [{ userId: kavita.id, status: "present" }]))).toBe("invalid");
    expect(await code(markStaffAttendance(admin, today, [{ userId: rajesh.id, status: "present" }]))).toBe("invalid");
    expect(await code(markStaffAttendance(admin, today, [{ userId: kavita.id, status: "sleeping" as never }]))).toBe("invalid");
    expect(await code(markStaffAttendance(admin, today, [{ userId: kavita.id, status: "present" }, { userId: kavita.id, status: "absent" }]))).toBe("invalid");
    expect(await code(markStaffAttendance(kavita, today, [{ userId: kavita.id, status: "present" }]))).toBe("forbidden");

    const before = (await dashboard(admin, today)).kpis;
    await markStaffAttendance(admin, today, [
      { userId: kavita.id, status: "present" },
      { userId: nilesh.id, status: "leave", note: "Family function" },
    ]);
    await markStaffAttendance(admin, today, [{ userId: nilesh.id, status: "half_day" }]); // re-save replaces
    const k = (await dashboard(admin, today)).kpis;
    expect(k.teachersMarked).toBe(before.teachersMarked + 2);
    expect(k.teachersPresent).toBe(before.teachersPresent + 2);
    expect(k.teachers).toBeGreaterThanOrEqual(k.teachersMarked);

    const own = await withUser(kavita, (tx) => tx.select().from(staffAttendance));
    expect(own.map((r) => r.userId)).toEqual([kavita.id]);
    expect(await withUser(rajesh, (tx) => tx.select().from(staffAttendance))).toHaveLength(0);
    // Even under RLS a teacher cannot write staff attendance.
    await expect(withUser(kavita, (tx) => tx.insert(staffAttendance).values({ schoolId: kavita.schoolId, userId: nilesh.id, date: today, status: "absent", markedBy: kavita.id }))).rejects.toThrow();
  });
});

describe("reminders for unmarked classes", () => {
  it("goes to the class teacher once a day and skips classes marked meanwhile", async () => {
    const aarav = await placement("Aarav", "Patel");
    const dev = await placement("Dev", "Solanki");
    expect(await code(nudgeTargets(kavita, [aarav.classId]))).toBe("forbidden");
    expect(await code(nudgeTargets(admin, []))).toBe("invalid");
    const targets = await nudgeTargets(admin, [aarav.classId, dev.classId]);
    expect(targets).toHaveLength(2);
    for (const t of targets) expect(t.teacherIds.length).toBeGreaterThan(0);

    const past = "2026-07-06"; // a school day with no attendance in the test data
    const first = await nudgeAlerts(systemDb, past, targets, fakeSend);
    const again = await nudgeAlerts(systemDb, past, targets, fakeSend);
    expect(first.created).toBe(targets.reduce((n, t) => n + t.teacherIds.length, 0));
    expect(again.created).toBe(0);
    const [n] = await systemDb.select().from(notifications).where(like(notifications.dedupeKey, `nudge:${aarav.classId}:${past}:%`));
    expect(n.url).toBe(`/teacher/attendance/${aarav.classId}`);

    // Today: mark Aarav's class first, then only the other class is reminded.
    const [cls] = await systemDb.select().from(classes).where(eq(classes.id, aarav.classId));
    const teacher = cls.classTeacherId === kavita.id ? kavita : cls.classTeacherId === nilesh.id ? nilesh : null;
    if (!teacher) return;
    await saveAttendance(teacher, { classId: aarav.classId, absentIds: [], durationSeconds: 9 });
    const today = await nudgeAlerts(systemDb, todayIST(), targets, fakeSend);
    const devTeachers = targets.find((t) => t.classId === dev.classId)!.teacherIds.length;
    expect(today.created).toBe(devTeachers);
  });
});

describe("live dashboard events", () => {
  it("saving attendance publishes on the school's channel", async () => {
    const aarav = await placement("Aarav", "Patel");
    const [cls] = await systemDb.select().from(classes).where(eq(classes.id, aarav.classId));
    const teacher = cls.classTeacherId === kavita.id ? kavita : nilesh;
    const sub = redis.duplicate();
    const got = new Promise<{ type: string; classId: string; date: string }>((resolve) => sub.on("message", (_c, m) => resolve(JSON.parse(m))));
    await sub.subscribe(liveChannel(admin.schoolId));
    const { sessionId } = await saveAttendance(teacher, { classId: aarav.classId, absentIds: [], durationSeconds: 7 });
    expect(await publishAttendanceSaved(sessionId)).toBeGreaterThanOrEqual(1);
    expect(await got).toMatchObject({ type: "attendance.saved", classId: aarav.classId, date: todayIST() });
    expect(await publishAttendanceSaved("00000000-0000-0000-0000-000000000000")).toBe(0);
    sub.disconnect();
  });
});

describe("attendance reports and data export", () => {
  it("daily report: class-wise counts, who was absent with a parent phone, as PDF and Excel", async () => {
    const aarav = await placement("Aarav", "Patel");
    const ananya = await placement("Ananya", "Joshi");
    const [cls] = await systemDb.select().from(classes).where(eq(classes.id, aarav.classId));
    const teacher = cls.classTeacherId === kavita.id ? kavita : nilesh;
    await saveAttendance(teacher, { classId: aarav.classId, absentIds: [ananya.id], durationSeconds: 12 });

    expect(await code(dailyAttendance(kavita))).toBe("forbidden");
    expect(await code(dailyAttendance(admin, "2026-13-40"))).toBe("invalid");
    const school = await dailyAttendance(admin);
    const row = school.classes.find((c) => c.classId === aarav.classId)!;
    expect(row).toMatchObject({ absent: 1, markedBy: expect.any(String) });
    expect(row.markedAt).not.toBeNull();
    const a = school.absentees.find((x) => x.studentId === ananya.id)!;
    expect(a).toMatchObject({ status: "absent", className: `${ananya.grade}-${ananya.section}` });
    expect(school.totals.absent).toBe(school.classes.reduce((n, c) => n + c.absent, 0));

    const one = await dailyAttendance(admin, todayIST(), aarav.classId);
    expect(one.classes).toHaveLength(1);
    expect(one.scope).toBe(`Class ${row.name}`);
    expect(await code(dailyAttendance(admin, todayIST(), "00000000-0000-0000-0000-000000000000"))).toBe("not_found");

    const pdf = await dailyAttendancePdf(admin);
    expect(Buffer.from(pdf.pdf).subarray(0, 4).toString()).toBe("%PDF");
    const x = await dailyAttendanceXlsx(admin, todayIST(), aarav.classId);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.data as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Class-wise", "Absent"]);
    expect(wb.getWorksheet("Absent")!.getRow(2).getCell(1).value).toBe("Ananya Joshi");
  });

  it("a long absent list continues on the next pages", async () => {
    const pdf = await renderDailyReport({
      school: { name: "PGV School", trustName: null, address: null, phone: null, email: null, motto: null },
      scope: "Whole school",
      date: "2026-12-11",
      totals: { students: 600, present: 450, absent: 150, classesMarked: 15, classes: 15 },
      classes: Array.from({ length: 15 }, (_, n) => ({ name: `${n + 1}-A`, total: 40, present: 30, absent: 10, markedAt: new Date(), markedBy: "Teacher" })),
      absentees: Array.from({ length: 150 }, (_, n) => ({ name: `Student ${n}`, className: "7-B", rollNo: n, status: "absent", reason: null, phone: "9800000000" })),
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(4);
  });

  it("low-attendance list: below the threshold only, worst first", async () => {
    const aarav = await placement("Aarav", "Patel");
    const ananya = await placement("Ananya", "Joshi");
    expect(await code(lowAttendance(admin, { below: 0 }))).toBe("invalid");
    expect(await code(lowAttendance(admin, { from: "2026-12-10", to: "2026-12-01" }))).toBe("invalid");
    expect(await code(lowAttendance(kavita))).toBe("forbidden");
    const r = await lowAttendance(admin, { from: todayIST(), to: todayIST(), classId: aarav.classId });
    const ids = r.students.map((s) => s.studentId);
    expect(ids).toContain(ananya.id);
    expect(ids).not.toContain(aarav.id);
    expect(r.students[0]).toMatchObject({ percent: 0, days: 1, absent: 1 });
    for (let n = 1; n < r.students.length; n++) expect(r.students[n].percent).toBeGreaterThanOrEqual(r.students[n - 1].percent);
    expect((await lowAttendance(admin, { from: todayIST(), to: todayIST(), classId: aarav.classId, below: 100 })).students.map((s) => s.studentId)).not.toContain(aarav.id);
    const x = await lowAttendanceXlsx(admin, { below: 80 });
    expect(x.fileName).toMatch(/^low-attendance-below-80-/);
  });

  it("student & guardian export: office only, guardians included, every export audited", async () => {
    expect(await code(studentsExportXlsx(kavita))).toBe("forbidden");
    expect(await code(studentsExportXlsx(rajesh))).toBe("forbidden");
    const aarav = await placement("Aarav", "Patel");
    const x = await studentsExportXlsx(admin, { classId: aarav.classId });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.data as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Students")!;
    expect(ws.rowCount).toBe(x.count + 1);
    const row = ws.getRows(2, x.count)!.find((r) => r.getCell(4).value === "Aarav")!;
    expect(row.getCell(1).value).toBe(aarav.admissionNo);
    const guardians = [row.getCell(11).value, row.getCell(15).value];
    expect(guardians).toContain("Rajesh Patel");
    const all = await studentsExportXlsx(admin);
    expect(all.count).toBeGreaterThan(x.count);
    const logged = await systemDb.execute(sql`select count(*)::int as n from audit_log where action = 'students.export'`);
    expect((logged.rows[0] as { n: number }).n).toBe(2);
  });
});

describe("operations", () => {
  it("health reports database, Redis, worker heartbeat and queue", async () => {
    await redis.del(WORKER_HEARTBEAT_KEY);
    const h = await checkHealth();
    expect(h).toMatchObject({ ok: true, db: true, redis: true, worker: { alive: false } });
    expect(h.queue).not.toBeNull();
    await redis.set(WORKER_HEARTBEAT_KEY, "2026-12-11T10:00:00.000Z", "EX", 60);
    expect((await checkHealth()).worker).toEqual({ alive: true, lastSeen: "2026-12-11T10:00:00.000Z" });
    await redis.del(WORKER_HEARTBEAT_KEY);
  });

  it("security headers: strict in production, dev tools allowed only in development", () => {
    const prod = Object.fromEntries(securityHeaders(true).map((h) => [h.key, h.value]));
    expect(prod["X-Content-Type-Options"]).toBe("nosniff");
    expect(prod["X-Frame-Options"]).toBe("DENY");
    expect(prod["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(prod["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(prod["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(prod["Content-Security-Policy"]).not.toContain("unsafe-eval");
    const dev = Object.fromEntries(securityHeaders(false).map((h) => [h.key, h.value]));
    expect(dev["Strict-Transport-Security"]).toBeUndefined();
    expect(contentSecurityPolicy(false)).toContain("'unsafe-eval'");
  });
});
