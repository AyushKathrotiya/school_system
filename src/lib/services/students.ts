/**
 * Students and their guardians.
 * Reads go through withUser() so RLS decides what each role sees (parents: own children only;
 * teachers: their classes; office: everyone). Writes are office only.
 */
import { and, asc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";
import { classes, houses, studentGuardians, students, users, type Language } from "@/db/schema";
import { withUser, type Tx, type UserContext } from "@/lib/db";
import { audit, clean, ServiceError, staffTx } from "./common";
import { findOrCreateParent } from "./accounts";
import { className } from "./classes";

export const RELATIONS = ["father", "mother", "guardian"] as const;
export type Relation = (typeof RELATIONS)[number];
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export type GuardianInput = { relation: Relation; name: string; phone: string; preferredLanguage?: Language };

export type StudentInput = {
  admissionNo: string;
  rollNo: number | string;
  firstName: string;
  lastName: string;
  classId: string;
  houseId?: string | null;
  dob?: string | null;
  bloodGroup?: string | null;
  address?: string | null;
  publicPhotoConsent?: boolean;
};

/** Validate/normalise student fields. Shared by the form and the import. */
export function cleanStudent(input: StudentInput) {
  const admissionNo = clean(input.admissionNo);
  const firstName = clean(input.firstName);
  const lastName = clean(input.lastName);
  const rollNo = typeof input.rollNo === "number" ? input.rollNo : parseInt(String(input.rollNo ?? "").trim(), 10);
  if (!admissionNo) throw new ServiceError("invalid", "Admission number is required.", "admissionNo");
  if (!firstName) throw new ServiceError("invalid", "First name is required.", "firstName");
  if (!lastName) throw new ServiceError("invalid", "Last name (surname) is required.", "lastName");
  if (!Number.isInteger(rollNo) || rollNo < 1 || rollNo > 999) throw new ServiceError("invalid", "Roll number must be a whole number from 1 to 999.", "rollNo");
  if (!input.classId) throw new ServiceError("invalid", "Class is required.", "classId");
  const dob = clean(input.dob);
  if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob)))) throw new ServiceError("invalid", "Date of birth must be a valid date.", "dob");
  const bloodGroup = clean(input.bloodGroup)?.toUpperCase().replace(/\s/g, "") ?? null;
  if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) throw new ServiceError("invalid", "Unknown blood group.", "bloodGroup");
  return {
    admissionNo,
    rollNo,
    firstName,
    lastName,
    classId: input.classId,
    houseId: input.houseId || null,
    dob,
    bloodGroup,
    address: clean(input.address),
    publicPhotoConsent: input.publicPhotoConsent ?? false,
  };
}

async function assertRollFree(tx: Tx, classId: string, rollNo: number, exceptId?: string) {
  const where = [eq(students.classId, classId), eq(students.rollNo, rollNo), eq(students.status, "active")];
  if (exceptId) where.push(ne(students.id, exceptId));
  const [dup] = await tx.select({ firstName: students.firstName, lastName: students.lastName }).from(students).where(and(...where));
  if (dup) throw new ServiceError("conflict", `Roll ${rollNo} is already used by ${dup.firstName} ${dup.lastName} in this class.`, "rollNo");
}

export async function listStudents(
  user: UserContext,
  filter: { classId?: string; houseId?: string; q?: string; status?: "active" | "left" | "all" } = {},
) {
  return withUser(user, async (tx) => {
    const where: SQL[] = [];
    if (filter.classId) where.push(eq(students.classId, filter.classId));
    if (filter.houseId) where.push(eq(students.houseId, filter.houseId));
    if (filter.status !== "all") where.push(eq(students.status, filter.status ?? "active"));
    const q = clean(filter.q);
    if (q) {
      const n = parseInt(q, 10);
      const parts: SQL[] = [
        ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, `%${q}%`),
        ilike(students.admissionNo, `%${q}%`),
      ];
      if (String(n) === q) parts.push(eq(students.rollNo, n));
      where.push(or(...parts)!);
    }
    const rows = await tx
      .select({
        id: students.id,
        admissionNo: students.admissionNo,
        rollNo: students.rollNo,
        firstName: students.firstName,
        lastName: students.lastName,
        status: students.status,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
        house: houses.name,
        houseColor: houses.color,
      })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(houses, eq(houses.id, students.houseId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(asc(classes.sortOrder), asc(classes.section), asc(students.rollNo))
      .limit(1000);
    return rows.map((r) => ({ ...r, name: `${r.firstName} ${r.lastName}`, className: className(r) }));
  });
}

export async function getStudent(user: UserContext, id: string) {
  return withUser(user, async (tx) => {
    const [s] = await tx
      .select({
        id: students.id,
        admissionNo: students.admissionNo,
        rollNo: students.rollNo,
        firstName: students.firstName,
        lastName: students.lastName,
        dob: students.dob,
        bloodGroup: students.bloodGroup,
        address: students.address,
        publicPhotoConsent: students.publicPhotoConsent,
        status: students.status,
        classId: students.classId,
        houseId: students.houseId,
        grade: classes.grade,
        section: classes.section,
        house: houses.name,
        houseColor: houses.color,
      })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(houses, eq(houses.id, students.houseId))
      .where(eq(students.id, id));
    if (!s) return null;
    const guardians = await tx
      .select({
        userId: users.id,
        name: users.name,
        phone: users.phone,
        relation: studentGuardians.relation,
        isPrimary: studentGuardians.isPrimary,
        lastLoginAt: users.lastLoginAt,
        isActive: users.isActive,
      })
      .from(studentGuardians)
      .innerJoin(users, eq(users.id, studentGuardians.userId))
      .where(eq(studentGuardians.studentId, id))
      .orderBy(asc(studentGuardians.relation));
    return { ...s, name: `${s.firstName} ${s.lastName}`, className: className(s), guardians };
  });
}

/** Link a guardian (found or created by mobile) to a student, inside an office transaction. */
export async function linkGuardianTx(tx: Tx, user: UserContext, studentId: string, g: GuardianInput) {
  if (!RELATIONS.includes(g.relation)) throw new ServiceError("invalid", "Relation must be father, mother or guardian.", "relation");
  if (!clean(g.name)) throw new ServiceError("invalid", `Enter the ${g.relation}'s name.`, "guardianName");
  const parent = await findOrCreateParent(tx, user, { name: g.name, phone: g.phone, preferredLanguage: g.preferredLanguage });
  const [existingPrimary] = await tx
    .select({ userId: studentGuardians.userId })
    .from(studentGuardians)
    .where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.isPrimary, true)));
  const linked = await tx
    .insert(studentGuardians)
    .values({ studentId, userId: parent.id, relation: g.relation, isPrimary: !existingPrimary })
    .onConflictDoUpdate({ target: [studentGuardians.studentId, studentGuardians.userId], set: { relation: g.relation } })
    .returning({ userId: studentGuardians.userId });
  await audit(tx, user, "guardian.link", "student", studentId, { userId: parent.id, relation: g.relation, newAccount: parent.created });
  return { userId: linked[0].userId, createdAccount: parent.created };
}

/** Add a student with their parents. Parents are matched by mobile, so siblings share one login. */
export async function createStudent(user: UserContext, input: StudentInput & { guardians: GuardianInput[] }) {
  const data = cleanStudent(input);
  const guardians = input.guardians.filter((g) => clean(g.phone));
  if (!guardians.length) throw new ServiceError("invalid", "Add at least one parent mobile number so they get attendance alerts.", "guardians");
  return staffTx(user, async (tx) => {
    await assertRollFree(tx, data.classId, data.rollNo);
    const [s] = await tx.insert(students).values({ ...data, schoolId: user.schoolId }).returning({ id: students.id });
    await audit(tx, user, "student.create", "student", s.id, { admissionNo: data.admissionNo, name: `${data.firstName} ${data.lastName}` });
    const links = [];
    for (const g of guardians) links.push(await linkGuardianTx(tx, user, s.id, g));
    return { id: s.id, newParentAccounts: links.filter((l) => l.createdAccount).map((l) => l.userId) };
  });
}

export async function updateStudent(user: UserContext, id: string, input: StudentInput) {
  const data = cleanStudent(input);
  return staffTx(user, async (tx) => {
    const [before] = await tx.select().from(students).where(eq(students.id, id));
    if (!before) throw new ServiceError("not_found", "Student not found.");
    await assertRollFree(tx, data.classId, data.rollNo, id);
    await tx.update(students).set(data).where(eq(students.id, id));
    const changed = Object.keys(data).filter((k) => String(before[k as keyof typeof before] ?? "") !== String(data[k as keyof typeof data] ?? ""));
    await audit(tx, user, before.classId !== data.classId ? "student.transfer" : "student.update", "student", id, {
      changed,
      ...(before.classId !== data.classId ? { fromClass: before.classId, toClass: data.classId } : {}),
    });
  });
}

/** Mark a student as having left (kept for records; hidden from attendance) or re-admit. */
export async function setStudentStatus(user: UserContext, id: string, status: "active" | "left") {
  return staffTx(user, async (tx) => {
    const [s] = await tx.select({ classId: students.classId, rollNo: students.rollNo }).from(students).where(eq(students.id, id));
    if (!s) throw new ServiceError("not_found", "Student not found.");
    if (status === "active") await assertRollFree(tx, s.classId, s.rollNo, id);
    await tx.update(students).set({ status }).where(eq(students.id, id));
    await audit(tx, user, status === "left" ? "student.left" : "student.readmit", "student", id);
  });
}

export async function linkGuardian(user: UserContext, studentId: string, g: GuardianInput) {
  return staffTx(user, async (tx) => {
    const [s] = await tx.select({ id: students.id }).from(students).where(eq(students.id, studentId));
    if (!s) throw new ServiceError("not_found", "Student not found.");
    return linkGuardianTx(tx, user, studentId, g);
  });
}

export async function unlinkGuardian(user: UserContext, studentId: string, guardianUserId: string) {
  return staffTx(user, async (tx) => {
    const others = await tx.select({ userId: studentGuardians.userId }).from(studentGuardians).where(eq(studentGuardians.studentId, studentId));
    if (others.length <= 1) throw new ServiceError("invalid", "A student must keep at least one parent or guardian.");
    const r = await tx
      .delete(studentGuardians)
      .where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.userId, guardianUserId)))
      .returning({ isPrimary: studentGuardians.isPrimary });
    if (!r.length) throw new ServiceError("not_found", "That parent is not linked to this student.");
    if (r[0].isPrimary) {
      const next = others.find((o) => o.userId !== guardianUserId)!;
      await tx.update(studentGuardians).set({ isPrimary: true }).where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.userId, next.userId)));
    }
    await audit(tx, user, "guardian.unlink", "student", studentId, { userId: guardianUserId });
  });
}

export async function setPrimaryGuardian(user: UserContext, studentId: string, guardianUserId: string) {
  return staffTx(user, async (tx) => {
    await tx.update(studentGuardians).set({ isPrimary: sql`${studentGuardians.userId} = ${guardianUserId}` }).where(eq(studentGuardians.studentId, studentId));
    await audit(tx, user, "guardian.primary", "student", studentId, { userId: guardianUserId });
  });
}

