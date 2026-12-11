/** Exams → marks → results → report cards → publish (D-018), and year-end promotion (D-017). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, systemDb, withUser, type UserContext } from "@/lib/db";
import {
  academicYears,
  classes,
  examResults,
  notifications,
  schools,
  studentEnrollments,
  studentGuardians,
  students,
  subjects,
  users,
} from "@/db/schema";
import { getFile } from "@/lib/storage";
import { computeOutcome, rankStudents, rules } from "@/lib/services/grading";
import {
  computeResults,
  createExam,
  getExam,
  getMarkSheet,
  listResults,
  marksProgress,
  myMarkSheets,
  myResults,
  parseMarkCell,
  publishExam,
  saveMarks,
  setExamStatus,
} from "@/lib/services/exams";
import { resultAlerts } from "@/lib/notifications/alerts";
import { assignRollNumbers, getPromotionPlan, nextGrade, prepareNextYear, promotionOverview, savePromotion, setNextRollNo, startNewYear } from "@/lib/services/promotion";
import { createStudent } from "@/lib/services/students";
import { ServiceError } from "@/lib/services/common";
import { classId, userByEmail, userByPhone } from "./helpers";

const fakeSend = async () => ({ sent: 1, failed: 0, subscriptions: 1 });
let admin: UserContext, kavita: UserContext, nilesh: UserContext, vaishali: UserContext, rajesh: UserContext;

beforeAll(async () => {
  admin = await userByEmail("admin@pgvora.test");
  kavita = await userByPhone("9800000001");
  nilesh = await userByPhone("9800000002");
  vaishali = await userByPhone("9800000003");
  rajesh = await userByPhone("9800000011");
});
afterAll(closeDb);

async function code(p: Promise<unknown>) {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof ServiceError ? e.code : String((e as Error).message);
  }
}

describe("grading rules", () => {
  const r = rules(null);
  it("pass = 35% in every subject; absent fails; exempt is left out", () => {
    const o = computeOutcome(
      [
        { subjectId: "a", maxMarks: 100, marks: 92, status: "scored" },
        { subjectId: "b", maxMarks: 50, marks: 17.5, status: "scored" },
        { subjectId: "c", maxMarks: 50, marks: null, status: "exempt" },
      ],
      r,
    );
    expect(o).toMatchObject({ total: 109.5, maxTotal: 150, percentage: 73, grade: "B1", passed: true });
    expect(o.subjects.map((s) => s.grade)).toEqual(["A1", "D", "EX"]);
    const f = computeOutcome([{ subjectId: "a", maxMarks: 100, marks: 34, status: "scored" }, { subjectId: "b", maxMarks: 100, marks: 99, status: "scored" }], r);
    expect(f.passed).toBe(false);
    const ab = computeOutcome([{ subjectId: "a", maxMarks: 100, marks: null, status: "absent" }], r);
    expect(ab).toMatchObject({ passed: false, total: 0 });
    expect(ab.subjects[0].grade).toBe("AB");
  });
  it("ranks ties together and skips students who did not pass", () => {
    const ranks = rankStudents([
      { studentId: "a", percentage: 90, passed: true },
      { studentId: "b", percentage: 95, passed: true },
      { studentId: "c", percentage: 90, passed: true },
      { studentId: "d", percentage: 99, passed: false },
      { studentId: "e", percentage: 80, passed: true },
    ]);
    expect(Object.fromEntries(ranks)).toEqual({ b: 1, a: 2, c: 2, e: 4, d: null });
  });
  it("parses what teachers type", () => {
    expect(parseMarkCell("45", 50)).toEqual({ marks: 45, status: "scored" });
    expect(parseMarkCell("12.5", 50)).toEqual({ marks: 12.5, status: "scored" });
    expect(parseMarkCell("ab", 50)).toEqual({ marks: null, status: "absent" });
    expect(parseMarkCell("EX", 50)).toEqual({ marks: null, status: "exempt" });
    expect(parseMarkCell("", 50)).toBeNull();
    expect(parseMarkCell("51", 50)).toBe("invalid");
    expect(parseMarkCell("12.3", 50)).toBe("invalid");
  });
});

describe("exam → marks → results → publish", () => {
  let examId: string;
  let ex: Awaited<ReturnType<typeof getExam>>;
  const sid = (name: string) => ex.subjects.find((s) => s.name === name)!.id;

  beforeAll(async () => {
    const subs = await systemDb.select().from(subjects);
    const id = (n: string) => subs.find((s) => s.name === n)!.id;
    examId = await createExam(admin, { grade: "7", name: "Annual", isAnnual: true, subjects: [{ subjectId: id("English"), maxMarks: 50 }, { subjectId: id("Maths"), maxMarks: 50 }, { subjectId: id("Science"), maxMarks: 50 }] });
    ex = await getExam(admin, examId);
  });

  it("only the office creates exams; duplicate names are refused", async () => {
    const subs = await systemDb.select().from(subjects);
    expect(await code(createExam(kavita, { grade: "7", name: "X", subjects: [{ subjectId: subs[0].id, maxMarks: 10 }] }))).toBe("forbidden");
    expect(await code(createExam(admin, { grade: "7", name: "Annual", subjects: [{ subjectId: subs[0].id, maxMarks: 10 }] }))).toBe("conflict");
    expect(await code(createExam(admin, { grade: "12", name: "Y", subjects: [{ subjectId: subs[0].id, maxMarks: 10 }] }))).toBe("invalid");
    expect(ex.classes.map((c) => c.name)).toEqual(["7-A", "7-B"]);
  });

  it("teachers can enter marks only while open, only for their own class and subject", async () => {
    const b = await classId("7-B");
    const sheet = await getMarkSheet(kavita, sid("English"), b);
    expect(sheet.rows).toHaveLength(40);
    expect(await code(saveMarks(kavita, sid("English"), b, [{ studentId: sheet.rows[0].id, marks: 40, status: "scored" }]))).toBe("invalid"); // draft
    await setExamStatus(admin, examId, "open");

    const mine = await myMarkSheets(nilesh);
    expect(mine.map((m) => `${m.className} ${m.subject}`).sort()).toEqual(["7-A English", "7-A Maths", "7-A Science", "7-B Maths"]); // class teacher of 7-A, Maths in 7-B
    const err = await saveMarks(nilesh, sid("English"), b, [{ studentId: sheet.rows[0].id, marks: 40, status: "scored" }]).catch((e) => e);
    expect(err.code).toBe("forbidden");
    expect(await code(saveMarks(vaishali, sid("Maths"), b, [{ studentId: sheet.rows[0].id, marks: 40, status: "scored" }]))).toBe("forbidden");
    expect(await code(saveMarks(kavita, sid("English"), b, [{ studentId: sheet.rows[0].id, marks: 51, status: "scored" }]))).toBe("invalid");
    expect(await code(saveMarks(rajesh, sid("English"), b, []))).toBe("forbidden");

    // Kavita: English for 7-B; one absent, one weak.
    await saveMarks(kavita, sid("English"), b, sheet.rows.map((r, i) => (i === 0 ? { studentId: r.id, marks: null, status: "absent" as const } : { studentId: r.id, marks: i === 1 ? 10 : 30 + (i % 20), status: "scored" as const })));
    const again = await getMarkSheet(kavita, sid("English"), b);
    expect(again.rows[0].status).toBe("absent");
    expect(again.rows[2].marks).toBe(32);
  });

  it("refuses to compute while open or with missing marks, then computes everything", async () => {
    expect(await code(computeResults(admin, examId))).toBe("invalid"); // still open
    await setExamStatus(admin, examId, "locked");
    await expect(computeResults(admin, examId)).rejects.toThrow(/mark\(s\) are missing/);

    await setExamStatus(admin, examId, "open");
    for (const c of ex.classes) {
      for (const s of ex.subjects) {
        const sh = await getMarkSheet(admin, s.id, c.id);
        const todo = sh.rows.filter((r) => r.status === null);
        if (todo.length) await saveMarks(admin, s.id, c.id, todo.map((r, i) => ({ studentId: r.id, marks: 25 + (i % 25), status: "scored" as const })));
      }
    }
    const progress = await marksProgress(admin, examId);
    expect(progress.every((p) => p.subjects.every((s) => s.entered === p.students))).toBe(true);
    await setExamStatus(admin, examId, "locked");
    const res = await computeResults(admin, examId);
    expect(res.students).toBe(76); // 7-A (36) + 7-B (40)
    expect(res.failed).toBeGreaterThanOrEqual(2); // the absent one and the one with 10/50

    const rows = await listResults(admin, examId, await classId("7-B"));
    expect(rows).toHaveLength(40);
    expect(rows.filter((r) => r.rank === 1).length).toBeGreaterThanOrEqual(1);
    const [r0] = await systemDb.select().from(examResults).where(eq(examResults.examId, examId)).limit(1);
    const pdf = await getFile(r0.fileKey!);
    expect(pdf!.body.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("parents see results only after publishing, and only their own children", async () => {
    const ofExam = async () => (await myResults(rajesh)).filter((m) => m.examId === examId);
    expect(await ofExam()).toHaveLength(0);
    const peek = await withUser(rajesh, (tx) => tx.select().from(examResults).where(eq(examResults.examId, examId)));
    expect(peek).toHaveLength(0);
    expect(await code(publishExam(kavita, examId))).toBe("forbidden");
    await publishExam(admin, examId);

    const mine = await ofExam();
    expect(mine.map((m) => m.firstName)).toEqual(["Aarav"]); // Riya (3-A) has no Std 7 exam
    const all = await withUser(rajesh, (tx) => tx.select({ id: examResults.studentId }).from(examResults).where(eq(examResults.examId, examId)));
    expect(all).toHaveLength(1);

    const sent = await resultAlerts(systemDb, examId, fakeSend);
    expect(sent.created).toBeGreaterThanOrEqual(76);
    expect((await resultAlerts(systemDb, examId, fakeSend)).created).toBe(0); // idempotent
    const [n] = await systemDb.select().from(notifications).where(and(eq(notifications.userId, rajesh.id), eq(notifications.type, "result")));
    expect(n.title).toBe("📄 Aarav's result is out");
  });

  it("teachers cannot change marks after locking", async () => {
    const b = await classId("7-B");
    const sh = await getMarkSheet(kavita, sid("English"), b);
    expect(sh.editable).toBe(false);
    expect(await code(saveMarks(kavita, sid("English"), b, [{ studentId: sh.rows[1].id, marks: 49, status: "scored" }]))).toBe("invalid");
  });
});

// ---------------------------------------------------------------------------------------------
// Promotion runs in its own school so switching the year does not affect other tests.
describe("year-end promotion", () => {
  let office: UserContext;
  let yearId: string;
  const cls: Record<string, string> = {};
  const kid: Record<string, string> = {};
  let parentId: string;

  beforeAll(async () => {
    const [school] = await systemDb.insert(schools).values({ name: "Promo Test School", shortName: "PTS" }).returning();
    const [y] = await systemDb.insert(academicYears).values({ schoolId: school.id, name: "2026-27", startDate: "2026-06-08", endDate: "2027-04-30", isCurrent: true }).returning();
    yearId = y.id;
    const [a] = await systemDb.insert(users).values({ schoolId: school.id, role: "admin", name: "Promo Admin", email: "promo-admin@test", passwordHash: "x" }).returning();
    office = { id: a.id, role: "admin", schoolId: school.id };
    for (const [g, s] of [["Sr. KG", "A"], ["9", "A"], ["10", "A"], ["10", "B"]]) {
      const [c] = await systemDb.insert(classes).values({ schoolId: school.id, academicYearId: y.id, grade: g, section: s }).returning();
      cls[`${g}-${s}`] = c.id;
    }
    const mk = async (first: string, last: string, c: string, roll: number, phone: string) =>
      (kid[first] = (await createStudent(office, { admissionNo: `P-${first}`, rollNo: roll, firstName: first, lastName: last, classId: cls[c], guardians: [{ relation: "father", name: `${first} Father`, phone }] })).id);
    await mk("Zara", "Shah", "9-A", 1, "9600000001");
    await mk("Amit", "Rao", "9-A", 2, "9600000002");
    await mk("Neel", "Bose", "9-A", 3, "9600000003");
    await mk("Tara", "Iyer", "10-A", 1, "9600000004");
    await mk("Kiran", "Das", "Sr. KG-A", 1, "9600000005");
    [{ id: parentId }] = await systemDb.select({ id: users.id }).from(users).where(eq(users.phone, "9600000004"));
  });

  it("knows the next standard", () => {
    expect(nextGrade("Nursery")).toBe("Jr. KG");
    expect(nextGrade("Sr. KG")).toBe("1");
    expect(nextGrade("9")).toBe("10");
    expect(nextGrade("10")).toBeNull();
  });

  it("every student has an enrolment for the current year", async () => {
    const e = await systemDb.select().from(studentEnrollments).where(eq(studentEnrollments.academicYearId, yearId));
    expect(e).toHaveLength(5);
  });

  it("prepares next year with the same classes (idempotent)", async () => {
    expect(await code(getPromotionPlan(office, cls["9-A"]))).toBe("invalid");
    const r = await prepareNextYear(office);
    expect(r).toMatchObject({ nextYearName: "2027-28", classesCreated: 4 });
    expect((await prepareNextYear(office)).classesCreated).toBe(0);
    const ov = await promotionOverview(office);
    expect(ov.nextClasses.map((c) => c.name).sort()).toEqual(["10-A", "10-B", "9-A", "Sr. KG-A"]);
  });

  it("suggests Promoted to the next standard; Std 10 passes out; KG moves to Std 1 when it exists", async () => {
    const plan = await getPromotionPlan(office, cls["9-A"]);
    expect(plan.class.nextGrade).toBe("10");
    expect(plan.rows.every((r) => r.outcome === "promoted")).toBe(true);
    const ten = plan.nextClasses.find((c) => c.name === "10-A")!.id;
    expect(plan.rows.every((r) => r.targetClassId === ten)).toBe(true);
    const p10 = await getPromotionPlan(office, cls["10-A"]);
    expect(p10.rows[0]).toMatchObject({ outcome: "passed_out", targetClassId: null });
    const kg = await getPromotionPlan(office, cls["Sr. KG-A"]);
    expect(kg.rows[0].targetClassId).toBeNull(); // no Std 1 next year yet: office must create it
  });

  it("checks decisions: right standard, every student, Std 10 cannot be promoted", async () => {
    const plan = await getPromotionPlan(office, cls["9-A"]);
    const n = (name: string) => plan.nextClasses.find((c) => c.name === name)!.id;
    expect(await code(savePromotion(office, cls["9-A"], plan.rows.slice(1).map((r) => ({ studentId: r.studentId, outcome: "promoted", targetClassId: n("10-A") }))))).toBe("invalid");
    expect(await code(savePromotion(office, cls["9-A"], plan.rows.map((r) => ({ studentId: r.studentId, outcome: "promoted", targetClassId: n("9-A") }))))).toBe("invalid");
    expect(await code(savePromotion(office, cls["10-A"], [{ studentId: kid.Tara, outcome: "promoted", targetClassId: n("10-A") }]))).toBe("invalid");
    expect(await code(savePromotion({ ...office, role: "teacher" }, cls["9-A"], []))).toBe("forbidden");
  });

  it("saves a mixed class: promoted to 10-B, detained, left", async () => {
    const plan = await getPromotionPlan(office, cls["9-A"]);
    const n = (name: string) => plan.nextClasses.find((c) => c.name === name)!.id;
    await savePromotion(office, cls["9-A"], [
      { studentId: kid.Zara, outcome: "promoted", targetClassId: n("10-B") },
      { studentId: kid.Amit, outcome: "detained", targetClassId: n("9-A") },
      { studentId: kid.Neel, outcome: "left" },
    ]);
    const again = await getPromotionPlan(office, cls["9-A"]);
    expect(again.rows.every((r) => r.saved)).toBe(true);
    expect(again.rows.find((r) => r.studentId === kid.Zara)!.targetClassId).toBe(n("10-B"));
    await savePromotion(office, cls["10-A"], [{ studentId: kid.Tara, outcome: "passed_out" }]);
  });

  it("refuses to start the new year while a class is undecided", async () => {
    await expect(startNewYear(office)).rejects.toThrow(/Sr\. KG-A \(1\)/);
  });

  it("takes new admissions into next year's classes, numbers rolls A–Z, and switches the year", async () => {
    const ov = await promotionOverview(office);
    const n = (name: string) => ov.nextClasses.find((c) => c.name === name)!.id;
    // Std 1 did not exist: create it in next year, then decide Sr. KG.
    const [std1] = await systemDb.insert(classes).values({ schoolId: office.schoolId, academicYearId: ov.next!.id, grade: "1", section: "A" }).returning();
    await savePromotion(office, cls["Sr. KG-A"], [{ studentId: kid.Kiran, outcome: "promoted", targetClassId: std1.id }]);
    // New admission straight into next year's 10-B.
    kid.Bela = (await createStudent(office, { admissionNo: "P-Bela", rollNo: 99, firstName: "Bela", lastName: "Ahuja", classId: n("10-B"), guardians: [{ relation: "mother", name: "Bela Mother", phone: "9600000006" }] })).id;
    expect(await assignRollNumbers(office, n("10-B"))).toBe(2);
    const rolls = await systemDb.select({ s: studentEnrollments.studentId, r: studentEnrollments.rollNo }).from(studentEnrollments).where(eq(studentEnrollments.classId, n("10-B")));
    expect(Object.fromEntries(rolls.map((x) => [x.s, x.r]))).toEqual({ [kid.Bela]: 1, [kid.Zara]: 2 }); // Ahuja before Shah
    expect(await code(setNextRollNo(office, kid.Zara, 1))).toBe("conflict");
    await setNextRollNo(office, kid.Zara, 5);

    const r = await startNewYear(office);
    expect(r).toMatchObject({ year: "2027-28", moved: 4, left: 2, parentsDeactivated: 2 });
    const s = Object.fromEntries((await systemDb.select().from(students).where(eq(students.schoolId, office.schoolId))).map((x) => [x.firstName, x]));
    expect(s.Zara).toMatchObject({ classId: n("10-B"), rollNo: 5, status: "active" });
    expect(s.Amit.classId).toBe(n("9-A"));
    expect(s.Neel.status).toBe("left");
    expect(s.Tara.status).toBe("left");
    expect(s.Kiran.classId).toBe(std1.id);
    const [tp] = await systemDb.select({ a: users.isActive }).from(users).where(eq(users.id, parentId));
    expect(tp.a).toBe(false); // Tara's father: no child left in the school
    const [cur] = await systemDb.select().from(academicYears).where(and(eq(academicYears.schoolId, office.schoolId), eq(academicYears.isCurrent, true)));
    expect(cur.name).toBe("2027-28");
    // history kept
    const hist = await systemDb.select().from(studentEnrollments).where(eq(studentEnrollments.studentId, kid.Zara));
    expect(hist.map((h) => h.outcome ?? "running").sort()).toEqual(["promoted", "running"]);
  });

  it("parents keep seeing their child's previous class", async () => {
    const [p] = await systemDb.select({ id: users.id }).from(users).where(eq(users.phone, "9600000001"));
    const parent = { id: p.id, role: "parent", schoolId: office.schoolId };
    const seen = await withUser(parent, (tx) => tx.execute(sql`select count(*)::int as n from classes`));
    expect((seen.rows[0] as { n: number }).n).toBe(2); // 9-A (last year) and 10-B (now)
    const links = await systemDb.select().from(studentGuardians).where(eq(studentGuardians.userId, p.id));
    expect(links).toHaveLength(1);
  });
});
