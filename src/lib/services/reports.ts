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
  students,
  users,
} from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { inCurrentYear } from "@/lib/year";
import { renderAttendanceReport } from "@/lib/pdf/attendance-report";
import { assertStaff, ServiceError, staffTx } from "./common";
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

