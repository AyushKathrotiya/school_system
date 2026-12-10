/**
 * Milestone 2 backend: office management services (accounts, classes, students, import,
 * login slips, attendance corrections) and the database rules behind them.
 * Each test works on its own class ("8-T…") and its own mobile numbers so other test files are
 * not affected.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";

vi.mock("@/lib/dates", async (orig) => ({
  ...(await orig<typeof import("@/lib/dates")>()),
  todayIST: () => "2026-12-10", // a Thursday
}));

import { closeDb, systemDb, withUser, type UserContext } from "@/lib/db";
import {
  attendanceAudit,
  attendanceRecords,
  auditLog,
  classes,
  sessions,
  studentGuardians,
  students,
  users,
} from "@/db/schema";
import { verifyPassword } from "@/lib/auth/password";
import { redeemSetupCode, requestPasswordHelp } from "@/lib/auth/setup-code";
import { redis } from "@/lib/redis";
import { ServiceError } from "@/lib/services/common";
import {
  createAccount,
  forceLogout,
  dismissHelpRequest,
  issueCode,
  issueLoginSlips,
  listAccounts,
  listHelpRequests,
  setAccountActive,
  updateAccount,
} from "@/lib/services/accounts";
import { addAssignment, createClass, deleteClass, gradeSortKey, listAssignments } from "@/lib/services/classes";
import { createStudent, getStudent, listStudents, setStudentStatus, unlinkGuardian, updateStudent } from "@/lib/services/students";
import { commitImport, parseDate, parseSheet, previewImport, templateCsv } from "@/lib/services/importer";
import { getClassAttendance, getAttendanceHistory, saveClassAttendance, setAbsenceReasons } from "@/lib/services/attendance-office";
import { addHoliday, addSubject, getSchoolSetup, updateSettings } from "@/lib/services/school";
import { notifyAttendanceSession } from "@/lib/notifications/attendance";
import ExcelJS from "exceljs";
import { userByEmail, userByPhone } from "./helpers";

let admin: UserContext;
let principal: UserContext;
let kavita: UserContext;
let rajesh: UserContext;

beforeAll(async () => {
  admin = await userByEmail("admin@pgvora.test");
  principal = await userByEmail("principal@pgvora.test");
  kavita = await userByPhone("9800000001");
  rajesh = await userByPhone("9800000011");
});
afterAll(closeDb);

async function expectError(p: Promise<unknown>, code: ServiceError["code"], msg?: RegExp) {
  const e = await p.then(
    () => null,
    (err) => err,
  );
  expect(e, "expected the call to fail").toBeInstanceOf(ServiceError);
  expect((e as ServiceError).code).toBe(code);
  if (msg) expect((e as ServiceError).message).toMatch(msg);
}

const guardian = (relation: "father" | "mother", name: string, phone: string) => ({ relation, name, phone });

async function sessionCount(userId: string) {
  const [r] = await systemDb.select({ n: sql<number>`count(*)::int` }).from(sessions).where(eq(sessions.userId, userId));
  return r.n;
}

// ---------------------------------------------------------------------------------------------
describe("database rules for office writes", () => {
  it("a teacher cannot add students, even by calling the database directly", async () => {
    const [cls] = await systemDb.select({ id: classes.id }).from(classes).limit(1);
    await expect(
      withUser(kavita, (tx) =>
        tx.insert(students).values({ schoolId: kavita.schoolId, admissionNo: "X1", rollNo: 99, firstName: "A", lastName: "B", classId: cls.id }),
      ),
    ).rejects.toThrow();
  });

  it("a parent can change their language but not their name, phone or password", async () => {
    await withUser(rajesh, (tx) => tx.update(users).set({ preferredLanguage: "hi" }).where(eq(users.id, rajesh.id)));
    await expect(withUser(rajesh, (tx) => tx.update(users).set({ phone: "9999999999" }).where(eq(users.id, rajesh.id)))).rejects.toThrow();
    await expect(withUser(rajesh, (tx) => tx.update(users).set({ passwordHash: "x" }).where(eq(users.id, rajesh.id)))).rejects.toThrow();
    await systemDb.update(users).set({ preferredLanguage: "en" }).where(eq(users.id, rajesh.id));
  });

  it("services refuse non-office users before touching the database", async () => {
    await expectError(createAccount(kavita, { role: "parent", name: "X", phone: "9700000001" }), "forbidden");
    await expectError(listAccounts(rajesh), "forbidden");
  });
});

// ---------------------------------------------------------------------------------------------
describe("accounts", () => {
  it("creates a teacher with a one-time setup code (no password anyone knows)", async () => {
    const res = await createAccount(admin, { role: "teacher", name: "Mrs. Test Teacher", phone: "+91 97000 00010", title: "Science" });
    expect(res.code).toMatch(/^\d{6}$/);
    expect(res.loginId).toBe("9700000010");
    const [u] = await systemDb.select().from(users).where(eq(users.id, res.id));
    expect(u.phone).toBe("9700000010");
    expect(u.passwordSetAt).toBeNull();
    expect(await verifyPassword(res.code, u.setupCodeHash!)).toBe(true);
    expect(await verifyPassword(res.code, u.passwordHash)).toBe(false);
    expect(u.setupCodeExpiresAt!.getTime() - Date.now()).toBeGreaterThan(29 * 86400_000);
    const [log] = await systemDb.select().from(auditLog).where(and(eq(auditLog.action, "account.create"), eq(auditLog.entityId, res.id)));
    expect(log.actorId).toBe(admin.id);
  });

  it("rejects duplicate mobiles, bad numbers and teachers without a mobile", async () => {
    await expectError(createAccount(admin, { role: "teacher", name: "Dup", phone: "9700000010" }), "conflict", /already has an account/);
    await expectError(createAccount(admin, { role: "parent", name: "Bad", phone: "12345" }), "invalid", /mobile/);
    await expectError(createAccount(admin, { role: "teacher", name: "No phone", email: "t@x.test" }), "invalid", /mobile/);
  });

  it("office gives a new setup code; the old password works until the code is used", async () => {
    const { id, code: first } = await createAccount(admin, { role: "parent", name: "Reset Parent", phone: "9700000011" });
    expect((await redeemSetupCode("9700000011", first, "mango7", "10.0.0.1")).ok).toBe(true);
    await systemDb.insert(sessions).values([
      { id: "test-sess-1", userId: id, expiresAt: new Date(Date.now() + 86400_000) },
      { id: "test-sess-2", userId: id, expiresAt: new Date(Date.now() + 86400_000) },
    ]);
    const issued = await issueCode(principal, id);
    expect(issued.loginId).toBe("9700000011");
    let [u] = await systemDb.select().from(users).where(eq(users.id, id));
    expect(await verifyPassword("mango7", u.passwordHash)).toBe(true); // still works
    expect(await sessionCount(id)).toBe(2);
    expect((await redeemSetupCode("9700000011", first, "other7", "10.0.0.1")).ok).toBe(false); // old code is dead
    expect((await redeemSetupCode("97000 00011", issued.code, "papaya9", "10.0.0.1")).ok).toBe(true);
    [u] = await systemDb.select().from(users).where(eq(users.id, id));
    expect(await verifyPassword("papaya9", u.passwordHash)).toBe(true);
    expect(await sessionCount(id)).toBe(0); // using a code logs out other phones
  });

  it("deactivating logs out and blocks; staff cannot deactivate themselves", async () => {
    const { id } = await createAccount(admin, { role: "parent", name: "Leaving Parent", phone: "9700000012" });
    await systemDb.insert(sessions).values({ id: "test-sess-3", userId: id, expiresAt: new Date(Date.now() + 86400_000) });
    await setAccountActive(admin, id, false);
    expect(await sessionCount(id)).toBe(0);
    const [u] = await systemDb.select({ isActive: users.isActive }).from(users).where(eq(users.id, id));
    expect(u.isActive).toBe(false);
    await expectError(setAccountActive(admin, admin.id, false), "invalid");
    await expectError(issueCode(admin, id), "invalid", /Activate/);
    await setAccountActive(admin, id, true);
  });

  it("force logout and edit details", async () => {
    const { id } = await createAccount(admin, { role: "parent", name: "Edit Parent", phone: "9700000013" });
    await systemDb.insert(sessions).values({ id: "test-sess-4", userId: id, expiresAt: new Date(Date.now() + 86400_000) });
    expect(await forceLogout(admin, id)).toBe(1);
    await updateAccount(admin, id, { name: "Edited Parent", phone: "9700000014" });
    const list = await listAccounts(admin, { q: "Edited Parent" });
    expect(list.map((l) => l.phone)).toEqual(["9700000014"]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("classes, students and guardians", () => {
  let classA: string;
  let classB: string;

  beforeAll(async () => {
    classA = await createClass(admin, { grade: "8", section: "t" });
    classB = await createClass(admin, { grade: "8", section: "U" });
  });

  it("creates classes in school order and refuses duplicates", async () => {
    const [c] = await systemDb.select().from(classes).where(eq(classes.id, classA));
    expect(c.section).toBe("T");
    expect(c.sortOrder).toBe(gradeSortKey("8"));
    expect(gradeSortKey("Nursery")).toBeLessThan(gradeSortKey("Sr. KG"));
    expect(gradeSortKey("Sr. KG")).toBeLessThan(gradeSortKey("1"));
    expect(gradeSortKey("2")).toBeLessThan(gradeSortKey("10"));
    await expectError(createClass(admin, { grade: "8", section: "T" }), "conflict", /already exists/);
  });

  it("adds a student with both parents; a sibling reuses the same parent login", async () => {
    const first = await createStudent(admin, {
      admissionNo: "T-001",
      rollNo: 1,
      firstName: "Tara",
      lastName: "Kapoor",
      classId: classA,
      dob: "2013-04-02",
      bloodGroup: "o +",
      guardians: [guardian("father", "Vikram Kapoor", "9700000101"), guardian("mother", "Neha Kapoor", "9700000102")],
    });
    expect(first.newParentAccounts).toHaveLength(2);
    const sibling = await createStudent(admin, {
      admissionNo: "T-002",
      rollNo: 1,
      firstName: "Ved",
      lastName: "Kapoor",
      classId: classB,
      guardians: [guardian("father", "Vikram Kapoor", "97000 00101")],
    });
    expect(sibling.newParentAccounts).toHaveLength(0);
    const [father] = await systemDb.select().from(users).where(eq(users.phone, "9700000101"));
    const kids = await systemDb.select().from(studentGuardians).where(eq(studentGuardians.userId, father.id));
    expect(kids).toHaveLength(2);
    // the father (a parent) sees exactly his two children through RLS
    const seen = await listStudents({ id: father.id, role: "parent", schoolId: father.schoolId });
    expect(seen.map((s) => s.name).sort()).toEqual(["Tara Kapoor", "Ved Kapoor"]);
    const tara = await getStudent(admin, first.id);
    expect(tara?.bloodGroup).toBe("O+");
    expect(tara?.guardians.find((g) => g.relation === "father")?.isPrimary).toBe(true);
  });

  it("refuses a used roll number, a teacher's mobile as parent, and a student without parents", async () => {
    await expectError(
      createStudent(admin, { admissionNo: "T-003", rollNo: 1, firstName: "X", lastName: "Y", classId: classA, guardians: [guardian("father", "Z", "9700000103")] }),
      "conflict",
      /Roll 1 is already used by Tara Kapoor/,
    );
    await expectError(
      createStudent(admin, { admissionNo: "T-003", rollNo: 2, firstName: "X", lastName: "Y", classId: classA, guardians: [guardian("father", "Z", "9800000001")] }),
      "conflict",
      /teacher account/,
    );
    await expectError(createStudent(admin, { admissionNo: "T-003", rollNo: 2, firstName: "X", lastName: "Y", classId: classA, guardians: [] }), "invalid");
    await expectError(
      createStudent(admin, { admissionNo: "T-001", rollNo: 5, firstName: "X", lastName: "Y", classId: classA, guardians: [guardian("father", "Z", "9700000104")] }),
      "conflict",
      /admission number/,
    );
  });

  it("transfers, marks as left, and keeps at least one guardian", async () => {
    const [ved] = await systemDb.select().from(students).where(eq(students.admissionNo, "T-002"));
    await updateStudent(admin, ved.id, { admissionNo: "T-002", rollNo: 2, firstName: "Ved", lastName: "Kapoor", classId: classA });
    const [log] = await systemDb.select().from(auditLog).where(and(eq(auditLog.action, "student.transfer"), eq(auditLog.entityId, ved.id)));
    expect(log.data).toMatchObject({ fromClass: classB, toClass: classA });

    const [father] = await systemDb.select().from(users).where(eq(users.phone, "9700000101"));
    await expectError(unlinkGuardian(admin, ved.id, father.id), "invalid", /at least one/);

    await setStudentStatus(admin, ved.id, "left");
    expect((await listStudents(admin, { classId: classA })).map((s) => s.firstName)).toEqual(["Tara"]);
    expect(await listStudents(admin, { classId: classA, status: "left" })).toHaveLength(1);
  });

  it("class with students cannot be deleted; empty class can", async () => {
    await expectError(deleteClass(admin, classA), "conflict");
    const empty = await createClass(admin, { grade: "8", section: "V" });
    await deleteClass(admin, empty);
  });

  it("assigns subject teachers", async () => {
    const [sci] = (await getSchoolSetup(admin)).subjects.filter((s) => s.name === "Science");
    await addAssignment(admin, { teacherId: kavita.id, classId: classB, subjectId: sci.id, startsAt: "10:15" });
    await expectError(addAssignment(admin, { teacherId: kavita.id, classId: classB, subjectId: sci.id }), "conflict");
    await expectError(addAssignment(admin, { teacherId: rajesh.id, classId: classB }), "invalid", /teacher/);
    const list = await listAssignments(admin, { classId: classB });
    expect(list.map((a) => [a.teacherName, a.subject])).toEqual([["Mrs. Kavita Shah", "Science"]]);
    // remove again so Kavita's day in other tests is unchanged
    const { removeAssignment } = await import("@/lib/services/classes");
    await removeAssignment(admin, list[0].id);
  });
});

// ---------------------------------------------------------------------------------------------
describe("login slips", () => {
  it("issues setup codes only to accounts not set up yet, one slip per parent", async () => {
    const cls = await createClass(admin, { grade: "8", section: "W" });
    await createStudent(admin, { admissionNo: "W-1", rollNo: 1, firstName: "Om", lastName: "Jain", classId: cls, guardians: [guardian("father", "Sunil Jain", "9700000201")] });
    await createStudent(admin, { admissionNo: "W-2", rollNo: 2, firstName: "Pia", lastName: "Jain", classId: cls, guardians: [guardian("father", "Sunil Jain", "9700000201")] });
    await createStudent(admin, { admissionNo: "W-3", rollNo: 3, firstName: "Raj", lastName: "Rao", classId: cls, guardians: [guardian("mother", "Lata Rao", "9700000202")] });
    const [lata] = await systemDb.select().from(users).where(eq(users.phone, "9700000202"));
    await systemDb.update(users).set({ passwordSetAt: new Date() }).where(eq(users.id, lata.id));

    const { slips } = await issueLoginSlips(admin, { classId: cls });
    expect(slips).toHaveLength(2);
    const sunil = slips.find((s) => s.loginId === "9700000201")!;
    expect(sunil.children.sort()).toEqual(["Om Jain (8-W)", "Pia Jain (8-W)"]);
    const [u] = await systemDb.select().from(users).where(eq(users.phone, "9700000201"));
    expect(await verifyPassword(sunil.setupCode!, u.setupCodeHash!)).toBe(true);

    const lataSlip = slips.find((s) => s.loginId === "9700000202")!;
    expect(lataSlip.setupCode).toBeNull();
    const [lataAfter] = await systemDb.select().from(users).where(eq(users.id, lata.id));
    expect(lataAfter.passwordHash).toBe(lata.passwordHash);
    expect(lataAfter.setupCodeHash).toBe(lata.setupCodeHash);
  });
});

// ---------------------------------------------------------------------------------------------
describe("import (CSV / Excel)", () => {
  let cls: string;
  beforeAll(async () => {
    cls = await createClass(admin, { grade: "8", section: "X" });
    await addSubject(admin, "Drawing");
  });

  const csv = (rows: string[][]) =>
    Buffer.from(
      ["admission_no,roll_no,first_name,last_name,class,house,dob,blood_group,address,father_name,father_mobile,mother_name,mother_mobile,guardian_name,guardian_mobile,language", ...rows.map((r) => r.join(","))].join("\n"),
    );

  it("the template parses and dates are read day-first", async () => {
    const rows = await parseSheet(Buffer.from(templateCsv("students")), "t.csv");
    expect(rows[0].admission_no).toBe("PGV/2026/101");
    expect(parseDate("21/08/2014")).toBe("2014-08-21");
    expect(parseDate("2014-08-21")).toBe("2014-08-21");
    expect(() => parseDate("31/02/2014")).toThrow();
  });

  it("reports every problem with its line number and refuses to save", async () => {
    const rows = await parseSheet(
      csv([
        ["X-1", "1", "Asha", "Nair", "8-X", "Blue", "01/01/2014", "", "", "Ravi Nair", "9700000301", "", "", "", "", "en"],
        ["X-1", "2", "Bina", "Nair", "8-X", "Purple", "", "", "", "", "", "", "", "", "", ""],
        ["X-3", "1", "Chetan", "Das", "9-Z", "", "99/99/2014", "", "", "Kiran Das", "123", "", "", "", "", "fr"],
      ]),
      "s.csv",
    );
    const p = await previewImport(admin, "students", rows);
    expect(p.token).toBeNull();
    expect(p.errorCount).toBe(2);
    const line3 = p.rows.find((r) => r.line === 3)!.errors.join(" | ");
    expect(line3).toMatch(/repeated/);
    expect(line3).toMatch(/House "Purple"/);
    expect(line3).toMatch(/parent mobile/);
    const line4 = p.rows.find((r) => r.line === 4)!.errors.join(" | ");
    expect(line4).toMatch(/Class "9-Z"/);
    expect(line4).toMatch(/not a real date/);
    expect(line4).toMatch(/valid 10-digit/);
    expect(line4).toMatch(/Language/);
  });

  it("imports a clean file in one go, links siblings, and the token works only once", async () => {
    const rows = await parseSheet(
      csv([
        ["X-1", "1", "Asha", "Nair", "8-x", "blue", "01/01/2014", "B+", "Mira Road", "Ravi Nair", "9700000301", "Sita Nair", "9700000302", "", "", "Gujarati"],
        ["X-2", "2", "Bina", "Nair", "8-X", "Red House", "", "", "", "Ravi Nair", "9700000301", "", "", "", "", "gu"],
        ["X-3", "3", "Chetan", "Das", "8-X", "", "", "", "", "", "", "", "", "Kiran Das", "9700000303", "hi"],
      ]),
      "s.csv",
    );
    const p = await previewImport(admin, "students", rows);
    expect(p.errorCount).toBe(0);
    expect(p.creates).toBe(3);
    expect(p.newParents).toBe(3);
    expect(p.rows[1].notes.join()).toMatch(/sibling/);

    await expectError(commitImport(principal, p.token!), "forbidden");
    // the failed attempt above consumed the token (GETDEL); preview again as admin
    const p2 = await previewImport(admin, "students", rows);
    const res = await commitImport(admin, p2.token!);
    expect(res).toMatchObject({ created: 3, updated: 0, newAccounts: 3 });
    await expectError(commitImport(admin, p2.token!), "invalid", /expired|already saved/);

    const [ravi] = await systemDb.select().from(users).where(eq(users.phone, "9700000301"));
    expect(ravi.preferredLanguage).toBe("gu");
    expect(await systemDb.select().from(studentGuardians).where(eq(studentGuardians.userId, ravi.id))).toHaveLength(2);
    const [kiran] = await systemDb.select().from(users).where(eq(users.phone, "9700000303"));
    const [link] = await systemDb.select().from(studentGuardians).where(eq(studentGuardians.userId, kiran.id));
    expect(link.relation).toBe("guardian");
  });

  it("re-importing updates existing students by admission number (no duplicates)", async () => {
    const rows = await parseSheet(csv([["X-3", "4", "Chetan", "Dash", "8-X", "Green", "", "", "", "", "", "", "", "Kiran Das", "9700000303", "hi"]]), "s.csv");
    const p = await previewImport(admin, "students", rows);
    expect(p.updates).toBe(1);
    const res = await commitImport(admin, p.token!);
    expect(res).toMatchObject({ created: 0, updated: 1, newAccounts: 0 });
    const list = await listStudents(admin, { classId: cls });
    expect(list.find((s) => s.admissionNo === "X-3")).toMatchObject({ lastName: "Dash", rollNo: 4, houseColor: "green" });
    expect(list).toHaveLength(3);
  });

  it("reads Excel files, including real date cells", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Students");
    ws.addRow(["Admission No", "Roll No", "First Name", "Last Name", "Class", "House", "DOB", "Blood Group", "Address", "Father Name", "Father Mobile"]);
    ws.addRow(["X-10", 10, "Dev", "Iyer", "8-X", "Yellow", new Date(Date.UTC(2014, 6, 9)), "A+", "", "Mohan Iyer", 9700000310]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const rows = await parseSheet(buf, "students.xlsx");
    expect(rows[0]).toMatchObject({ admission_no: "X-10", roll_no: "10", dob: "2014-07-09", father_mobile: "9700000310" });
    const p = await previewImport(admin, "students", rows);
    expect(p.errorCount).toBe(0);
  });

  it("imports teachers with class-teacher and subject assignments", async () => {
    const buf = Buffer.from(
      "name,mobile,email,subject,class_teacher_of,teaches\n" +
        "Ms. Import Teacher,9700000401,import.t@pgvora.test,Drawing,8-X,8-X:Drawing; 8-T:Drawing\n" +
        "Bad Teacher,9800000011,,,,\n",
    );
    const bad = await previewImport(admin, "teachers", await parseSheet(buf, "t.csv"));
    expect(bad.rows[1].errors.join()).toMatch(/parent account/);

    const good = await previewImport(admin, "teachers", await parseSheet(Buffer.from(buf.toString().split("\n").slice(0, 2).join("\n")), "t.csv"));
    const res = await commitImport(admin, good.token!);
    expect(res).toMatchObject({ created: 1 });
    const [t] = await systemDb.select().from(users).where(eq(users.phone, "9700000401"));
    expect(t.role).toBe("teacher");
    const [c] = await systemDb.select().from(classes).where(eq(classes.id, cls));
    expect(c.classTeacherId).toBe(t.id);
    expect(await listAssignments(admin, { teacherId: t.id })).toHaveLength(2);

    // same file again: no duplicate assignments
    const again = await previewImport(admin, "teachers", await parseSheet(Buffer.from(buf.toString().split("\n").slice(0, 2).join("\n")), "t.csv"));
    await commitImport(admin, again.token!);
    expect(await listAssignments(admin, { teacherId: t.id })).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------------------------
describe("office attendance: mark on behalf, past-day corrections, reasons", () => {
  let cls: string;
  let ids: string[];
  let teacher: UserContext;

  beforeAll(async () => {
    const t = await createAccount(admin, { role: "teacher", name: "Mr. Class Teacher", phone: "9700000501" });
    teacher = { id: t.id, role: "teacher", schoolId: admin.schoolId };
    cls = await createClass(admin, { grade: "8", section: "Y", classTeacherId: t.id });
    for (let i = 1; i <= 3; i++) {
      await createStudent(admin, {
        admissionNo: `Y-${i}`,
        rollNo: i,
        firstName: `Kid${i}`,
        lastName: "Y",
        classId: cls,
        guardians: [guardian("mother", `Mother ${i}`, `970000060${i}`)],
      });
    }
    ids = (await listStudents(admin, { classId: cls })).map((s) => s.id);
  });

  it("refuses future dates, Sundays and holidays", async () => {
    await expectError(saveClassAttendance(admin, { classId: cls, date: "2026-12-11", records: [] }), "invalid", /future/);
    await expectError(saveClassAttendance(admin, { classId: cls, date: "2026-12-06", records: [], note: "x" }), "invalid", /Sunday/);
    await addHoliday(admin, { date: "2026-12-04", name: "Test Holiday" });
    await expectError(saveClassAttendance(admin, { classId: cls, date: "2026-12-04", records: [], note: "x" }), "invalid", /holiday/);
  });

  it("office marks a missed past day; a note is required", async () => {
    await expectError(saveClassAttendance(admin, { classId: cls, date: "2026-12-08", records: [] }), "invalid", /note/);
    const res = await saveClassAttendance(admin, {
      classId: cls,
      date: "2026-12-08",
      records: [{ studentId: ids[1], status: "absent", reason: "sick" }],
      note: "Teacher on leave; copied from paper register",
    });
    expect(res).toMatchObject({ created: true, changed: 3 });
    const view = await getClassAttendance(admin, cls, "2026-12-08");
    expect(view.rows.map((r) => r.status)).toEqual(["present", "absent", "present"]);
    expect(view.rows[1]).toMatchObject({ reason: "sick", note: "Teacher on leave; copied from paper register" });
    expect(view.isPast).toBe(true);
  });

  it("a correction changes only what changed and is audited with who and why", async () => {
    const res = await saveClassAttendance(admin, {
      classId: cls,
      date: "2026-12-08",
      records: [
        { studentId: ids[1], status: "absent", reason: "sick" },
        { studentId: ids[2], status: "late" },
      ],
      note: "Kid3 came at 9:10, register updated",
    });
    expect(res).toMatchObject({ created: false, changed: 1 });
    const history = await getAttendanceHistory(admin, res.sessionId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ firstName: "Kid3", oldStatus: "present", newStatus: "late", note: "Kid3 came at 9:10, register updated", changedBy: "Office Admin" });

    // the class teacher can read the history of their class (RLS) but cannot edit a past day
    expect(await getAttendanceHistory(teacher, res.sessionId)).toHaveLength(1);
    await expectError(setAbsenceReasons(teacher, res.sessionId, [{ studentId: ids[1], reason: "informed" }]), "forbidden", /past day/);
    // other teachers don't even see it
    await expectError(setAbsenceReasons(kavita, res.sessionId, [{ studentId: ids[1], reason: "informed" }]), "not_found");
  });

  it("teacher sets absence reasons the same day; present students cannot get a reason", async () => {
    const today = await saveClassAttendance(admin, { classId: cls, date: "2026-12-10", records: [{ studentId: ids[0], status: "absent" }] });
    const r = await setAbsenceReasons(teacher, today.sessionId, [
      { studentId: ids[0], reason: "informed" },
      { studentId: ids[1], reason: "sick" }, // present today: ignored
    ]);
    expect(r.changed).toBe(1);
    const rec = await systemDb.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, today.sessionId));
    expect(rec.find((x) => x.studentId === ids[0])?.reason).toBe("informed");
    expect(rec.find((x) => x.studentId === ids[1])?.reason).toBeNull();
    const audits = await systemDb.select().from(attendanceAudit).where(and(eq(attendanceAudit.sessionId, today.sessionId), eq(attendanceAudit.studentId, ids[0])));
    expect(audits.map((a) => a.newReason)).toContain("informed");
  });

  it("parents are told which day changed, never 'today', for a past-day correction", async () => {
    const [session] = await systemDb.execute<{ id: string }>(sql`SELECT id FROM attendance_sessions WHERE class_id = ${cls} AND date = '2026-12-08'`).then((r) => r.rows);
    const sent: string[] = [];
    await notifyAttendanceSession(systemDb, session.id, async (_db, _u, p) => {
      sent.push(`${p.title} | ${p.body}`);
      return { sent: 1, failed: 0, subscriptions: 1 };
    });
    expect(sent).toHaveLength(3);
    expect(sent.every((s) => !/today/i.test(s))).toBe(true);
    expect(sent.find((s) => s.includes("Kid3"))).toMatch(/8 Dec.*Late/);
  });
});

// ---------------------------------------------------------------------------------------------
describe("school settings", () => {
  it("switches to absent-only alerts; period-wise is not offered yet", async () => {
    const next = await updateSettings(principal, { notifyMode: "absent_only" });
    expect(next.notifyMode).toBe("absent_only");
    expect((await getSchoolSetup(kavita)).school.settings.notifyMode).toBe("absent_only");
    await expectError(updateSettings(principal, { attendanceMode: "period" }), "invalid");
    await updateSettings(principal, { notifyMode: "all" });
  });
});

// ---------------------------------------------------------------------------------------------
describe("setup codes and forgot password (D-015)", () => {
  const ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

  it("a weak password is refused without using up the code; a strong one logs in", async () => {
    const { id, code } = await createAccount(admin, { role: "parent", name: "Setup Parent", phone: "9700000901", preferredLanguage: "hi" });
    const a = ip();
    expect(await redeemSetupCode("9700000901", code, "123456", a)).toEqual({ ok: false, error: "weak" });
    expect(await redeemSetupCode("9700000901", code, "9700000901x", a)).toEqual({ ok: false, error: "weak" }); // contains mobile
    expect(await redeemSetupCode("9700000901", code, "aaaaaaa", a)).toEqual({ ok: false, error: "weak" });
    const r = await redeemSetupCode("9700000901", `${code.slice(0, 3)} ${code.slice(3)}`, "rose12", a);
    expect(r).toMatchObject({ ok: true, userId: id, role: "parent", preferredLanguage: "hi" });
    const [u] = await systemDb.select().from(users).where(eq(users.id, id));
    expect(u.passwordSetAt).not.toBeNull();
    expect(u.setupCodeHash).toBeNull();
    expect(await verifyPassword("rose12", u.passwordHash)).toBe(true);
    // single use
    expect(await redeemSetupCode("9700000901", code, "rose34", a)).toEqual({ ok: false, error: "invalid" });
    const logs = await systemDb.select().from(auditLog).where(and(eq(auditLog.action, "auth.password_set_with_code"), eq(auditLog.actorId, id)));
    expect(logs).toHaveLength(1);
  });

  it("expired codes and codes for another number do not work", async () => {
    const { id, code } = await createAccount(admin, { role: "parent", name: "Expired Parent", phone: "9700000902" });
    expect((await redeemSetupCode("9700000903", code, "rose12", ip())).ok).toBe(false);
    await systemDb.update(users).set({ setupCodeExpiresAt: new Date(Date.now() - 1000) }).where(eq(users.id, id));
    expect(await redeemSetupCode("9700000902", code, "rose12", ip())).toEqual({ ok: false, error: "invalid" });
  });

  it("10 wrong tries void the code; deactivated accounts cannot use one", async () => {
    const { id, code } = await createAccount(admin, { role: "parent", name: "Guess Parent", phone: "9700000904" });
    for (let i = 0; i < 10; i++) expect((await redeemSetupCode("9700000904", wrong(code), "rose12", ip())).ok).toBe(false);
    const [u] = await systemDb.select().from(users).where(eq(users.id, id));
    expect(u.setupCodeHash).toBeNull();
    expect((await redeemSetupCode("9700000904", code, "rose12", ip())).ok).toBe(false); // even the right code

    const fresh = await issueCode(admin, id);
    await setAccountActive(admin, id, false);
    const [d] = await systemDb.select().from(users).where(eq(users.id, id));
    expect(d.setupCodeHash).toBeNull(); // deactivating clears the code
    expect((await redeemSetupCode("9700000904", fresh.code, "rose12", ip())).ok).toBe(false);
  });

  it("one address is slowed down after 20 wrong tries", async () => {
    const a = ip();
    for (let i = 0; i < 20; i++) await redeemSetupCode("9700000999", "000000", "rose12", a);
    expect(await redeemSetupCode("9700000999", "000000", "rose12", a)).toMatchObject({ ok: false, error: "locked" });
    await redis.del(`setup:fail:ip:${a}`);
  });

  it("forgot password: one open request per person, unknown numbers silently ignored, code closes it", async () => {
    const { id } = await createAccount(admin, { role: "parent", name: "Forgetful Parent", phone: "9700000905" });
    const a = ip();
    await requestPasswordHelp("9700000905", a);
    await requestPasswordHelp("+91 97000 00905", a);
    await requestPasswordHelp("9700009999", a); // no such account: nothing stored, no error
    let open = (await listHelpRequests(admin)).filter((h) => h.userId === id);
    expect(open).toHaveLength(1);
    await expectError(listHelpRequests(kavita), "forbidden");

    const { code } = await issueCode(admin, id);
    expect((await listHelpRequests(admin)).some((h) => h.userId === id)).toBe(false);
    expect((await redeemSetupCode("9700000905", code, "rose12", a)).ok).toBe(true);

    await requestPasswordHelp("9700000905", ip());
    open = (await listHelpRequests(admin)).filter((h) => h.userId === id);
    expect(open).toHaveLength(1);
    await dismissHelpRequest(admin, open[0].id);
    expect((await listHelpRequests(admin)).some((h) => h.userId === id)).toBe(false);
    await expectError(dismissHelpRequest(admin, open[0].id), "not_found");
  });

  it("parents cannot read setup code hashes or help requests through the app role", async () => {
    const err = await withUser(rajesh, (tx) => tx.execute(sql`select setup_code_hash from users limit 1`)).catch((e) => e);
    expect(String(err?.cause?.message ?? err)).toMatch(/permission denied/);
    await requestPasswordHelp("9800000011", ip()); // a request exists for Rajesh himself
    const rows = await withUser(rajesh, (tx) => tx.execute(sql`select id from password_help_requests`));
    expect(rows.rows).toHaveLength(0);
    expect((await listHelpRequests(admin)).some((h) => h.userId === rajesh.id)).toBe(true);
  });
});
