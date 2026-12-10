/** Postgres Row Level Security: a parent must never see another child's data (SEC-01, SEC-02). */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, systemDb, withUser } from "@/lib/db";
import { attendanceRecords, students, studentGuardians, users } from "@/db/schema";
import { userByEmail, userByPhone } from "./helpers";

afterAll(closeDb);

describe("RLS", () => {
  it("parent sees only their own children", async () => {
    const rajesh = await userByPhone("9800000011");
    const rows = await withUser(rajesh, (tx) => tx.select({ first: students.firstName, last: students.lastName }).from(students));
    expect(rows.map((r) => `${r.first} ${r.last}`).sort()).toEqual(["Aarav Patel", "Riya Patel"]);
  });

  it("parent cannot read another child even by id", async () => {
    const rajesh = await userByPhone("9800000011");
    const [other] = await systemDb.select({ id: students.id }).from(students).where(eq(students.firstName, "Ananya"));
    const rows = await withUser(rajesh, (tx) => tx.select().from(students).where(eq(students.id, other.id)));
    expect(rows).toHaveLength(0);
    const recs = await withUser(rajesh, (tx) => tx.select().from(attendanceRecords).where(eq(attendanceRecords.studentId, other.id)));
    expect(recs).toHaveLength(0);
  });

  it("parent cannot see other parents' contact details", async () => {
    const rajesh = await userByPhone("9800000011");
    const rows = await withUser(rajesh, (tx) => tx.select({ role: users.role, name: users.name }).from(users));
    expect(rows.every((r) => r.role === "teacher" || r.name === "Rajesh Patel")).toBe(true);
  });

  it("app role can never read password hashes", async () => {
    const rajesh = await userByPhone("9800000011");
    await expect(withUser(rajesh, (tx) => tx.select({ h: users.passwordHash }).from(users))).rejects.toThrow();
  });

  it("teacher sees only students of assigned classes", async () => {
    const kavita = await userByPhone("9800000001"); // 7-B, 9-A, 6-C, 7-A
    const rows = await withUser(kavita, (tx) => tx.select({ id: students.id }).from(students));
    expect(rows).toHaveLength(40 + 34 + 32 + 36);
    const vaishali = await userByPhone("9800000003"); // 3-A, 4-A
    const v = await withUser(vaishali, (tx) => tx.select({ id: students.id }).from(students));
    expect(v).toHaveLength(60);
  });

  it("teacher sees guardians only for their own students", async () => {
    const vaishali = await userByPhone("9800000003");
    const links = await withUser(vaishali, (tx) => tx.select().from(studentGuardians));
    expect(links.length).toBe(61); // 60 students, Riya has two parents
  });

  it("office admin sees the whole school", async () => {
    const admin = await userByEmail("admin@pgvora.test");
    const rows = await withUser(admin, (tx) => tx.select({ id: students.id }).from(students));
    const all = await systemDb.select({ id: students.id }).from(students).where(eq(students.schoolId, admin.schoolId));
    expect(rows).toHaveLength(all.length); // every student in the school (202 in the seed)
    expect(all.length).toBeGreaterThanOrEqual(202);
  });

  it("without a user context nothing is visible", async () => {
    const rows = await systemDb.transaction(async (tx) => {
      await tx.execute(`SET LOCAL ROLE school_app` as never);
      return tx.select().from(students);
    });
    expect(rows).toHaveLength(0);
  });
});
