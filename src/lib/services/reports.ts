/**
 * Office dashboard figures, search, student attendance history (+PDF) and exports (Excel).
 * Everything runs through withUser(): staff see the whole school; teachers and parents only what
 * RLS allows (e.g. a parent's own child's attendance history).
 */
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import {
  attendanceRecords,
  attendanceSessions,
  classes,
  houses,
  schools,
  staffAttendance,
  studentGuardians,
  students,
  users,
} from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { inCurrentYear } from "@/lib/year";
import { renderAttendanceReport } from "@/lib/pdf/attendance-report";
import { renderDailyReport } from "@/lib/pdf/daily-report";
import { assertStaff, audit, ServiceError, staffTx } from "./common";
import { className } from "./classes";
import { currentYear } from "./school";

const PRESENT = sql`${attendanceRecords.status} in ('present','late')`;
const ABSENT = sql`${attendanceRecords.status} in ('absent','leave')`;

/** KPI cards + house-wise bars + chronic absentees for a day (default today). */
export async function dashboard(user: UserContext, date = todayIST()) {
  assertStaff(user);
  return withUser(user, async (tx) => {
    const perClass = await tx
      .select({
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        total: sql<number>`(select count(*)::int from students s where s.class_id = "classes"."id" and s.status = 'active')`,
        markedAt: attendanceSessions.markedAt,
        present: sql<number>`count(${attendanceRecords.id}) filter (where ${PRESENT})::int`,
        absent: sql<number>`count(${attendanceRecords.id}) filter (where ${ABSENT})::int`,
      })
      .from(classes)
      .leftJoin(attendanceSessions, and(eq(attendanceSessions.classId, classes.id), eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0)))
      .leftJoin(attendanceRecords, eq(attendanceRecords.sessionId, attendanceSessions.id))
      .where(inCurrentYear())
      .groupBy(classes.id, attendanceSessions.markedAt)
      .orderBy(asc(classes.sortOrder), asc(classes.section));
    const students_ = perClass.reduce((a, c) => a + c.total, 0);
    const present = perClass.reduce((a, c) => a + c.present, 0);
    const absent = perClass.reduce((a, c) => a + c.absent, 0);
    const marked = perClass.filter((c) => c.markedAt);
    const lastMarked = marked.map((c) => c.markedAt!).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

    const houseWise = await tx
      .select({
        houseId: houses.id,
        name: houses.name,
        color: houses.color,
        present: sql<number>`count(*) filter (where ${PRESENT})::int`,
        absent: sql<number>`count(*) filter (where ${ABSENT})::int`,
      })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .innerJoin(students, eq(students.id, attendanceRecords.studentId))
      .innerJoin(houses, eq(houses.id, students.houseId))
      .where(eq(attendanceSessions.date, date))
      .groupBy(houses.id, houses.name, houses.color, houses.sortOrder)
      .orderBy(asc(houses.sortOrder));

    const monthStart = `${date.slice(0, 7)}-01`;
    const chronic = await tx
      .select({ studentId: students.id, firstName: students.firstName, lastName: students.lastName, grade: classes.grade, section: classes.section, absences: sql<number>`count(*)::int` })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .innerJoin(students, eq(students.id, attendanceRecords.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(and(gte(attendanceSessions.date, monthStart), lte(attendanceSessions.date, date), sql`${attendanceRecords.status} = 'absent'`, eq(students.status, "active")))
      .groupBy(students.id, students.firstName, students.lastName, classes.grade, classes.section)
      .having(sql`count(*) >= 3`)
      .orderBy(desc(sql`count(*)`));

    // Staff present today (DSH-11): marked by the office in staff attendance.
    const staffRows = await tx
      .select({ role: users.role, status: staffAttendance.status })
      .from(users)
      .leftJoin(staffAttendance, and(eq(staffAttendance.userId, users.id), eq(staffAttendance.date, date)))
      .where(and(eq(users.schoolId, user.schoolId), eq(users.isActive, true), sql`${users.role} in ('teacher', 'admin', 'principal')`));
    const teachers = staffRows.filter((r) => r.role === "teacher");

    return {
      date,
      kpis: {
        students: students_,
        present,
        absent,
        presentPercent: present + absent ? Math.round((present / (present + absent)) * 1000) / 10 : null,
        classesMarked: marked.length,
        classes: perClass.length,
        lastMarkedAt: lastMarked,
        teachers: teachers.length,
        teachersMarked: teachers.filter((t) => t.status).length,
        teachersPresent: teachers.filter((t) => t.status === "present" || t.status === "half_day").length,
      },
      classes: perClass.map((c) => ({ ...c, name: className(c) })),
      houses: houseWise,
      chronicAbsentees: chronic.map((c) => ({ ...c, className: className(c) })),
    };
  });
}

/** Global search: students (name, admission no.), classes, teachers. */
export async function search(user: UserContext, q: string) {
  assertStaff(user);
  const term = q.trim();
  if (term.length < 2) return { students: [], classes: [], teachers: [] };
  const like = `%${term}%`;
  return withUser(user, async (tx) => {
    const st = await tx
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName, admissionNo: students.admissionNo, rollNo: students.rollNo, grade: classes.grade, section: classes.section, status: students.status })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(or(ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, like), ilike(students.admissionNo, like)))
      .orderBy(asc(students.firstName))
      .limit(20);
    const cls = (await tx.select({ id: classes.id, grade: classes.grade, section: classes.section }).from(classes).where(inCurrentYear())).filter((c) => className(c).toLowerCase().includes(term.toLowerCase()));
    const t = await tx
      .select({ id: users.id, name: users.name, phone: users.phone, title: users.title })
      .from(users)
      .where(and(eq(users.role, "teacher"), or(ilike(users.name, like), ilike(users.phone, like))))
      .limit(10);
    return { students: st.map((s) => ({ ...s, className: className(s) })), classes: cls.map((c) => ({ ...c, name: className(c) })), teachers: t };
  });
}

/** One student's attendance for the current year: month-wise counts and every absence. */
export async function studentAttendance(user: UserContext, studentId: string) {
  return withUser(user, async (tx) => {
    const [st] = await tx
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName, rollNo: students.rollNo, admissionNo: students.admissionNo, grade: classes.grade, section: classes.section })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(eq(students.id, studentId));
    if (!st) throw new ServiceError("not_found", "Student not found.");
    const year = await currentYear(tx, user.schoolId);
    const recs = await tx
      .select({ date: attendanceSessions.date, status: attendanceRecords.status, reason: attendanceRecords.reason })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .where(and(eq(attendanceRecords.studentId, studentId), gte(attendanceSessions.date, year.startDate), lte(attendanceSessions.date, year.endDate)))
      .orderBy(asc(attendanceSessions.date));
    const months = new Map<string, { month: string; present: number; absent: number }>();
    for (const r of recs) {
      const m = r.date.slice(0, 7);
      const e = months.get(m) ?? { month: m, present: 0, absent: 0 };
      if (r.status === "present" || r.status === "late") e.present++;
      else e.absent++;
      months.set(m, e);
    }
    const present = recs.filter((r) => r.status === "present" || r.status === "late").length;
    return {
      student: { ...st, className: className(st) },
      year,
      present,
      absent: recs.length - present,
      percent: recs.length ? Math.round((present / recs.length) * 1000) / 10 : null,
      months: [...months.values()],
      absences: recs.filter((r) => r.status !== "present").reverse(),
    };
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const REASON: Record<string, string> = { sick: "Sick leave", informed: "Informed", not_informed: "Not informed" };

export async function studentAttendancePdf(user: UserContext, studentId: string) {
  const a = await studentAttendance(user, studentId);
  const [school] = await withUser(user, (tx) => tx.select().from(schools).where(eq(schools.id, user.schoolId)));
  const pdf = await renderAttendanceReport({
    school: { name: school.name, trustName: school.trustName, address: school.address, phone: school.phone, email: school.email, motto: school.motto },
    yearName: a.year.name,
    student: { name: `${a.student.firstName} ${a.student.lastName}`, className: a.student.className, rollNo: a.student.rollNo, admissionNo: a.student.admissionNo },
    months: a.months.map((m) => ({ label: `${MONTHS[Number(m.month.slice(5)) - 1]} ${m.month.slice(2, 4)}`, present: m.present, absent: m.absent })),
    absences: a.absences.map((x) => ({ date: x.date, status: x.status, reason: x.reason ? REASON[x.reason] : null })),
  });
  return { pdf, fileName: `attendance-${a.student.firstName}-${a.student.lastName}-${a.year.name}.pdf`.replace(/\s+/g, "-") };
}

/** Monthly register for a class as Excel: one row per student, one column per school day. */
export async function monthlyRegisterXlsx(user: UserContext, classId: string, month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new ServiceError("invalid", "Month must look like 2026-12.");
  return staffTx(user, async (tx) => {
    const [cls] = await tx.select().from(classes).where(eq(classes.id, classId));
    if (!cls) throw new ServiceError("not_found", "Class not found.");
    const kids = await tx.select().from(students).where(and(eq(students.classId, classId), eq(students.status, "active"))).orderBy(asc(students.rollNo));
    const sessions = await tx
      .select()
      .from(attendanceSessions)
      .where(and(eq(attendanceSessions.classId, classId), gte(attendanceSessions.date, `${month}-01`), lte(attendanceSessions.date, `${month}-31`), eq(attendanceSessions.period, 0)))
      .orderBy(asc(attendanceSessions.date));
    const recs = sessions.length ? await tx.select().from(attendanceRecords).where(inArray(attendanceRecords.sessionId, sessions.map((s) => s.id))) : [];
    const code: Record<string, string> = { present: "P", absent: "A", late: "L", leave: "LV" };
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`${className(cls)} ${month}`);
    ws.addRow(["Roll", "Name", ...sessions.map((s) => Number(s.date.slice(8))), "Present", "Absent", "%"]).font = { bold: true };
    for (const k of kids) {
      const row = sessions.map((s) => code[recs.find((r) => r.sessionId === s.id && r.studentId === k.id)?.status ?? ""] ?? "");
      const p = row.filter((c) => c === "P" || c === "L").length;
      const a = row.filter((c) => c === "A" || c === "LV").length;
      ws.addRow([k.rollNo, `${k.firstName} ${k.lastName}`, ...row, p, a, p + a ? Math.round((p / (p + a)) * 100) : ""]);
    }
    ws.getColumn(2).width = 24;
    return { data: Buffer.from(await wb.xlsx.writeBuffer()), fileName: `register-${className(cls)}-${month}.xlsx` };
  });
}

/** Fee collection export (all invoices of the year). */
export async function feeCollectionXlsx(user: UserContext) {
  const { listInvoices } = await import("./fees");
  const rows = await listInvoices(user);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Fees");
  ws.addRow(["Class", "Roll", "Student", "Fee", "Amount (Rs.)", "Due date", "Status", "Paid on", "Receipt no."]).font = { bold: true };
  for (const r of rows) {
    ws.addRow([r.className, r.rollNo, `${r.firstName} ${r.lastName}`, r.title, r.amountPaise / 100, r.dueDate, r.status === "pending" && r.overdue ? "overdue" : r.status, r.paidAt ? r.paidAt.toISOString().slice(0, 10) : "", r.receiptNo ?? ""]);
  }
  ws.getColumn(3).width = 24;
  ws.getColumn(4).width = 22;
  return { data: Buffer.from(await wb.xlsx.writeBuffer()), fileName: `fees-${todayIST()}.xlsx` };
}


// ---------------------------------------------------------------------------------------------
// Daily attendance report (REP-01), low-attendance list (REP-04), student & guardian export (REP-08)
// ---------------------------------------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** First phone number of a student's guardians, primary guardian first. */
const GUARDIAN_PHONE = sql<string | null>`(select u.phone from student_guardians sg join users u on u.id = sg.user_id where sg.student_id = "students"."id" order by sg.is_primary desc, u.name limit 1)`;

/** One day's attendance for the whole school, or one class: class-wise counts and who was absent. */
export async function dailyAttendance(user: UserContext, date = todayIST(), classId?: string) {
  if (!DATE.test(date) || Number.isNaN(Date.parse(date))) throw new ServiceError("invalid", "Date is not valid.");
  const day = await dashboard(user, date);
  const list = classId ? day.classes.filter((c) => c.classId === classId) : day.classes;
  if (classId && !list.length) throw new ServiceError("not_found", "Class not found.");
  return staffTx(user, async (tx) => {
    const sessions = list.length
      ? await tx
          .select({ classId: attendanceSessions.classId, markedBy: users.name })
          .from(attendanceSessions)
          .leftJoin(users, eq(users.id, attendanceSessions.markedBy))
          .where(and(eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0), inArray(attendanceSessions.classId, list.map((c) => c.classId))))
      : [];
    const absentees = list.length
      ? await tx
          .select({
            studentId: students.id,
            firstName: students.firstName,
            lastName: students.lastName,
            grade: classes.grade,
            section: classes.section,
            rollNo: students.rollNo,
            status: attendanceRecords.status,
            reason: attendanceRecords.reason,
            phone: GUARDIAN_PHONE,
          })
          .from(attendanceRecords)
          .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
          .innerJoin(students, eq(students.id, attendanceRecords.studentId))
          .innerJoin(classes, eq(classes.id, attendanceSessions.classId))
          .where(and(eq(attendanceSessions.date, date), eq(attendanceSessions.period, 0), inArray(attendanceSessions.classId, list.map((c) => c.classId)), ABSENT))
          .orderBy(asc(classes.sortOrder), asc(classes.section), asc(students.rollNo))
      : [];
    const by = new Map(sessions.map((s) => [s.classId, s.markedBy]));
    const classesOut = list.map((c) => ({ classId: c.classId, name: c.name, total: c.total, present: c.present, absent: c.absent, markedAt: c.markedAt, markedBy: by.get(c.classId) ?? null }));
    const sum = (k: "total" | "present" | "absent") => classesOut.reduce((a, c) => a + c[k], 0);
    return {
      date,
      scope: classId ? `Class ${list[0].name}` : "Whole school",
      totals: { students: sum("total"), present: sum("present"), absent: sum("absent"), classesMarked: classesOut.filter((c) => c.markedAt).length, classes: classesOut.length },
      classes: classesOut,
      absentees: absentees.map((a) => ({
        studentId: a.studentId,
        name: `${a.firstName} ${a.lastName}`,
        className: className(a),
        rollNo: a.rollNo,
        status: a.status,
        reason: a.reason ? REASON[a.reason] : null,
        phone: a.phone,
      })),
    };
  });
}

export async function dailyAttendancePdf(user: UserContext, date = todayIST(), classId?: string) {
  const d = await dailyAttendance(user, date, classId);
  const [school] = await withUser(user, (tx) => tx.select().from(schools).where(eq(schools.id, user.schoolId)));
  const pdf = await renderDailyReport({
    school: { name: school.name, trustName: school.trustName, address: school.address, phone: school.phone, email: school.email, motto: school.motto },
    ...d,
  });
  return { pdf, fileName: `attendance-${classId ? d.classes[0].name : "school"}-${date}.pdf` };
}

export async function dailyAttendanceXlsx(user: UserContext, date = todayIST(), classId?: string) {
  const d = await dailyAttendance(user, date, classId);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Class-wise");
  ws.addRow([`Daily attendance ${date}`, d.scope]).font = { bold: true };
  ws.addRow(["Class", "Students", "Present", "Absent", "%", "Marked at", "Marked by"]).font = { bold: true };
  for (const c of d.classes)
    ws.addRow([
      c.name,
      c.total,
      c.markedAt ? c.present : "",
      c.markedAt ? c.absent : "",
      c.markedAt && c.present + c.absent ? Math.round((c.present / (c.present + c.absent)) * 1000) / 10 : "",
      c.markedAt ? c.markedAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "Not marked",
      c.markedBy ?? "",
    ]);
  ws.addRow(["Total", d.totals.students, d.totals.present, d.totals.absent]).font = { bold: true };
  const ab = wb.addWorksheet("Absent");
  ab.addRow(["Student", "Class", "Roll", "Status", "Reason", "Parent phone"]).font = { bold: true };
  for (const a of d.absentees) ab.addRow([a.name, a.className, a.rollNo, a.status, a.reason ?? "", a.phone ?? ""]);
  ws.getColumn(7).width = 20;
  ab.getColumn(1).width = 24;
  ab.getColumn(6).width = 14;
  return { data: Buffer.from(await wb.xlsx.writeBuffer()), fileName: `attendance-${classId ? d.classes[0].name : "school"}-${date}.xlsx` };
}

/**
 * Students whose attendance is below `below` % between two dates (default: this academic year so
 * far). Only day-wise attendance counts; days a class was not marked are left out.
 */
export async function lowAttendance(user: UserContext, opts: { below?: number; from?: string; to?: string; classId?: string } = {}) {
  const below = opts.below ?? 75;
  if (!Number.isFinite(below) || below <= 0 || below > 100) throw new ServiceError("invalid", "Choose a percentage between 1 and 100.");
  for (const d of [opts.from, opts.to]) if (d && (!DATE.test(d) || Number.isNaN(Date.parse(d)))) throw new ServiceError("invalid", "Date is not valid.");
  return staffTx(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    const from = opts.from ?? year.startDate;
    const to = opts.to ?? (todayIST() < year.endDate ? todayIST() : year.endDate);
    if (from > to) throw new ServiceError("invalid", "The start date is after the end date.");
    const rows = await tx
      .select({
        studentId: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        rollNo: students.rollNo,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        present: sql<number>`count(*) filter (where ${PRESENT})::int`,
        days: sql<number>`count(*)::int`,
        phone: GUARDIAN_PHONE,
      })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .innerJoin(students, eq(students.id, attendanceRecords.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(
        and(
          gte(attendanceSessions.date, from),
          lte(attendanceSessions.date, to),
          eq(attendanceSessions.period, 0),
          eq(students.status, "active"),
          opts.classId ? eq(students.classId, opts.classId) : undefined,
        ),
      )
      .groupBy(students.id, students.firstName, students.lastName, students.rollNo, classes.id, classes.grade, classes.section, classes.sortOrder)
      .having(sql`count(*) filter (where ${PRESENT}) * 100.0 < ${below} * count(*)`)
      .orderBy(sql`count(*) filter (where ${PRESENT}) * 1.0 / count(*)`, asc(classes.sortOrder), asc(classes.section), asc(students.rollNo));
    return {
      below,
      from,
      to,
      students: rows.map((r) => ({
        studentId: r.studentId,
        name: `${r.firstName} ${r.lastName}`,
        classId: r.classId,
        className: className(r),
        rollNo: r.rollNo,
        present: r.present,
        absent: r.days - r.present,
        days: r.days,
        percent: Math.round((r.present / r.days) * 1000) / 10,
        phone: r.phone,
      })),
    };
  });
}

export async function lowAttendanceXlsx(user: UserContext, opts: Parameters<typeof lowAttendance>[1] = {}) {
  const r = await lowAttendance(user, opts);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Low attendance");
  ws.addRow([`Below ${r.below}% from ${r.from} to ${r.to}`]).font = { bold: true };
  ws.addRow(["Student", "Class", "Roll", "Present", "Absent", "Days", "%", "Parent phone"]).font = { bold: true };
  for (const s of r.students) ws.addRow([s.name, s.className, s.rollNo, s.present, s.absent, s.days, s.percent, s.phone ?? ""]);
  ws.getColumn(1).width = 24;
  ws.getColumn(8).width = 14;
  return { data: Buffer.from(await wb.xlsx.writeBuffer()), fileName: `low-attendance-below-${r.below}-${r.to}.xlsx` };
}

const RELATION: Record<string, string> = { father: "Father", mother: "Mother", guardian: "Guardian" };

/**
 * Student & guardian data export (REP-08), office only. Holds children's personal data (DPDP), so every
 * export is written to the audit log. Default: active students of the current year.
 */
export async function studentsExportXlsx(user: UserContext, opts: { classId?: string; includeLeft?: boolean } = {}) {
  const { rows, guardians } = await staffTx(user, async (tx) => {
    const rows = await tx
      .select({
        id: students.id,
        admissionNo: students.admissionNo,
        rollNo: students.rollNo,
        firstName: students.firstName,
        lastName: students.lastName,
        grade: classes.grade,
        section: classes.section,
        house: houses.name,
        dob: students.dob,
        bloodGroup: students.bloodGroup,
        address: students.address,
        status: students.status,
      })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(houses, eq(houses.id, students.houseId))
      .where(and(inCurrentYear(), opts.classId ? eq(students.classId, opts.classId) : undefined, opts.includeLeft ? undefined : eq(students.status, "active")))
      .orderBy(asc(classes.sortOrder), asc(classes.section), asc(students.rollNo));
    const guardians = rows.length
      ? await tx
          .select({ studentId: studentGuardians.studentId, relation: studentGuardians.relation, isPrimary: studentGuardians.isPrimary, name: users.name, phone: users.phone, email: users.email })
          .from(studentGuardians)
          .innerJoin(users, eq(users.id, studentGuardians.userId))
          .where(inArray(studentGuardians.studentId, rows.map((r) => r.id)))
          .orderBy(desc(studentGuardians.isPrimary), asc(users.name))
      : [];
    await audit(tx, user, "students.export", "student", opts.classId ?? "all", { rows: rows.length, includeLeft: !!opts.includeLeft });
    return { rows, guardians };
  });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Students");
  const g = (n: number) => [`Guardian ${n}`, `Relation ${n}`, `Phone ${n}`, `Email ${n}`];
  ws.addRow(["Admission no.", "Class", "Roll", "First name", "Last name", "House", "Date of birth", "Blood group", "Address", "Status", ...g(1), ...g(2)]).font = { bold: true };
  for (const r of rows) {
    const gs = guardians.filter((x) => x.studentId === r.id).slice(0, 2);
    ws.addRow([
      r.admissionNo,
      className(r),
      r.rollNo,
      r.firstName,
      r.lastName,
      r.house ?? "",
      r.dob ?? "",
      r.bloodGroup ?? "",
      r.address ?? "",
      r.status,
      ...gs.flatMap((x) => [x.name, RELATION[x.relation] ?? x.relation, x.phone ?? "", x.email ?? ""]),
    ]);
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
  [14, 8, 6, 14, 14, 10, 12, 8, 40, 8, 20, 10, 12, 22, 20, 10, 12, 22].forEach((w, n) => (ws.getColumn(n + 1).width = w));
  return { data: Buffer.from(await wb.xlsx.writeBuffer()), fileName: `students-${todayIST()}.xlsx`, count: rows.length };
}
