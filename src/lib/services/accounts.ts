/**
 * Accounts (office only): create logins, reset passwords, deactivate, print login slips.
 *
 * Passwords: the office never chooses or sees a permanent password. New accounts get a random
 * temporary password; it is shown ONCE (on screen or on a printed login slip) and the user must
 * change it at first login. Only scrypt hashes are stored.
 */
import { and, asc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { classes, schools, studentGuardians, students, users, type Language, type Role } from "@/db/schema";
import type { Tx, UserContext } from "@/lib/db";
import { parseIdentifier } from "@/lib/auth/identifier";
import { generateTempPassword, hashPassword } from "@/lib/auth/password";
import { revokeSessions } from "@/lib/auth/revoke";
import { audit, clean, ServiceError, staffTx } from "./common";

export const ROLES: Role[] = ["admin", "principal", "teacher", "parent"];

/** Normalise an Indian mobile number; throws a friendly error if it is not valid. */
export function normalizePhone(v: string | null | undefined, field = "phone"): string | null {
  const s = clean(v);
  if (!s) return null;
  const id = parseIdentifier(s);
  if (!id || !("phone" in id)) throw new ServiceError("invalid", `"${s}" is not a valid 10-digit mobile number.`, field);
  return id.phone;
}

export function normalizeEmail(v: string | null | undefined, field = "email"): string | null {
  const s = clean(v);
  if (!s) return null;
  const id = parseIdentifier(s);
  if (!id || !("email" in id)) throw new ServiceError("invalid", `"${s}" is not a valid email address.`, field);
  return id.email;
}

/** A hash nobody knows the password for: used until a login slip issues a real temporary password. */
async function unusableHash() {
  return hashPassword(`${generateTempPassword()}-${crypto.randomUUID()}`);
}

export type NewAccount = {
  role: Role;
  name: string;
  phone?: string | null;
  email?: string | null;
  title?: string | null;
  preferredLanguage?: Language;
};

/** Validates and inserts a user inside an existing office transaction. */
export async function insertAccount(tx: Tx, user: UserContext, input: NewAccount, opts: { withPassword: boolean }) {
  const name = clean(input.name);
  if (!name) throw new ServiceError("invalid", "Name is required.", "name");
  if (!ROLES.includes(input.role)) throw new ServiceError("invalid", "Unknown role.", "role");
  const phone = normalizePhone(input.phone);
  const email = normalizeEmail(input.email);
  if ((input.role === "parent" || input.role === "teacher") && !phone) {
    throw new ServiceError("invalid", "A mobile number is required: it is the login id for parents and teachers.", "phone");
  }
  if (!phone && !email) throw new ServiceError("invalid", "Enter a mobile number or an email to log in with.", "phone");

  const tempPassword = opts.withPassword ? generateTempPassword() : null;
  const [row] = await tx
    .insert(users)
    .values({
      schoolId: user.schoolId,
      role: input.role,
      name,
      phone,
      email,
      title: clean(input.title),
      preferredLanguage: input.preferredLanguage ?? "en",
      passwordHash: tempPassword ? await hashPassword(tempPassword) : await unusableHash(),
      mustChangePassword: true,
    })
    .returning({ id: users.id });
  await audit(tx, user, "account.create", "user", row.id, { role: input.role, name });
  return { id: row.id, tempPassword };
}

/** Create a login. Returns the temporary password to show once. */
export async function createAccount(user: UserContext, input: NewAccount) {
  return staffTx(user, (tx) => insertAccount(tx, user, input, { withPassword: true }));
}

/**
 * Find the parent account for a mobile number, or create one (without a usable password: the
 * office prints a login slip later). Used when adding students and by the import.
 * One mobile number = one account, so siblings are linked to the same parent automatically.
 */
export async function findOrCreateParent(
  tx: Tx,
  user: UserContext,
  input: { name: string; phone: string; preferredLanguage?: Language },
): Promise<{ id: string; created: boolean }> {
  const phone = normalizePhone(input.phone)!;
  const [existing] = await tx
    .select({ id: users.id, role: users.role, name: users.name })
    .from(users)
    .where(eq(users.phone, phone));
  if (existing) {
    if (existing.role !== "parent") {
      throw new ServiceError(
        "conflict",
        `Mobile ${phone} already belongs to a ${existing.role} account (${existing.name}). Use a different number for the parent.`,
        "phone",
      );
    }
    return { id: existing.id, created: false };
  }
  const { id } = await insertAccount(tx, user, { role: "parent", name: input.name, phone, preferredLanguage: input.preferredLanguage }, { withPassword: false });
  return { id, created: true };
}

async function targetUser(tx: Tx, id: string) {
  const [u] = await tx
    .select({ id: users.id, role: users.role, name: users.name, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, id));
  if (!u) throw new ServiceError("not_found", "Account not found.");
  return u;
}

export async function updateAccount(user: UserContext, id: string, patch: { name?: string; phone?: string | null; email?: string | null; title?: string | null }) {
  return staffTx(user, async (tx) => {
    const target = await targetUser(tx, id);
    const set: Partial<typeof users.$inferInsert> = {};
    if (patch.name !== undefined) {
      const name = clean(patch.name);
      if (!name) throw new ServiceError("invalid", "Name is required.", "name");
      set.name = name;
    }
    if (patch.phone !== undefined) {
      set.phone = normalizePhone(patch.phone);
      if (!set.phone && (target.role === "parent" || target.role === "teacher")) {
        throw new ServiceError("invalid", "A mobile number is required for parents and teachers.", "phone");
      }
    }
    if (patch.email !== undefined) set.email = normalizeEmail(patch.email);
    if (patch.title !== undefined) set.title = clean(patch.title);
    await tx.update(users).set(set).where(eq(users.id, id));
    await audit(tx, user, "account.update", "user", id, { fields: Object.keys(set) });
  });
}

/** Office password reset ("forgot password"): new temporary password, logged out everywhere. */
export async function resetPassword(user: UserContext, id: string) {
  const tempPassword = generateTempPassword();
  await staffTx(user, async (tx) => {
    const target = await targetUser(tx, id);
    if (!target.isActive) throw new ServiceError("invalid", "Activate the account before resetting its password.");
    await tx
      .update(users)
      .set({ passwordHash: await hashPassword(tempPassword), mustChangePassword: true })
      .where(eq(users.id, id));
    await audit(tx, user, "account.reset_password", "user", id);
  });
  await revokeSessions(id);
  return { tempPassword };
}

export async function setAccountActive(user: UserContext, id: string, active: boolean) {
  if (!active && id === user.id) throw new ServiceError("invalid", "You cannot deactivate your own account.");
  await staffTx(user, async (tx) => {
    await targetUser(tx, id);
    await tx.update(users).set({ isActive: active }).where(eq(users.id, id));
    await audit(tx, user, active ? "account.activate" : "account.deactivate", "user", id);
  });
  if (!active) await revokeSessions(id);
}

export async function forceLogout(user: UserContext, id: string) {
  await staffTx(user, async (tx) => {
    await targetUser(tx, id);
    await audit(tx, user, "account.force_logout", "user", id);
  });
  return revokeSessions(id);
}

export type AccountRow = {
  id: string;
  role: Role;
  name: string;
  phone: string | null;
  email: string | null;
  title: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
};

export async function listAccounts(user: UserContext, filter: { role?: Role; q?: string; limit?: number; offset?: number } = {}) {
  return staffTx(user, async (tx) => {
    const where: SQL[] = [];
    if (filter.role) where.push(eq(users.role, filter.role));
    const q = clean(filter.q);
    if (q) where.push(or(ilike(users.name, `%${q}%`), ilike(users.phone, `%${q}%`), ilike(users.email, `%${q}%`))!);
    const rows: AccountRow[] = await tx
      .select({
        id: users.id,
        role: users.role,
        name: users.name,
        phone: users.phone,
        email: users.email,
        title: users.title,
        isActive: users.isActive,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .where(where.length ? and(...where) : undefined)
      .orderBy(asc(users.role), asc(users.name))
      .limit(filter.limit ?? 200)
      .offset(filter.offset ?? 0);
    return rows;
  });
}

export async function getAccount(user: UserContext, id: string) {
  return staffTx(user, async (tx) => {
    const [u] = await tx
      .select({
        id: users.id,
        role: users.role,
        name: users.name,
        phone: users.phone,
        email: users.email,
        title: users.title,
        isActive: users.isActive,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        preferredLanguage: users.preferredLanguage,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, id));
    if (!u) throw new ServiceError("not_found", "Account not found.");
    const children = await tx
      .select({ id: students.id, firstName: students.firstName, lastName: students.lastName, relation: studentGuardians.relation, grade: classes.grade, section: classes.section })
      .from(studentGuardians)
      .innerJoin(students, eq(students.id, studentGuardians.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(eq(studentGuardians.userId, id));
    return { ...u, children };
  });
}

// ---------- Login slips ----------

export type LoginSlip = {
  userId: string;
  name: string;
  role: Role;
  loginId: string;
  /** null when the account is already in use (it was not changed) */
  tempPassword: string | null;
  children: string[];
};

/**
 * Prepare printable login slips. Accounts that have never logged in get a NEW temporary password
 * (printing again invalidates the previous slip). Accounts already in use are listed without a
 * password and left untouched: use "Reset password" for those.
 */
export async function issueLoginSlips(user: UserContext, target: { userIds?: string[]; classId?: string }) {
  return staffTx(user, async (tx) => {
    let ids = target.userIds ?? [];
    if (target.classId) {
      const rows = await tx
        .select({ id: studentGuardians.userId })
        .from(studentGuardians)
        .innerJoin(students, eq(students.id, studentGuardians.studentId))
        .where(and(eq(students.classId, target.classId), eq(students.status, "active")));
      ids = [...new Set([...ids, ...rows.map((r) => r.id)])];
    }
    if (!ids.length) return { school: await schoolInfo(tx, user), slips: [] as LoginSlip[] };

    const people = await tx
      .select({ id: users.id, name: users.name, role: users.role, phone: users.phone, email: users.email, lastLoginAt: users.lastLoginAt, isActive: users.isActive })
      .from(users)
      .where(inArray(users.id, ids))
      .orderBy(asc(users.name));

    const kids = await tx
      .select({ userId: studentGuardians.userId, firstName: students.firstName, lastName: students.lastName, grade: classes.grade, section: classes.section })
      .from(studentGuardians)
      .innerJoin(students, eq(students.id, studentGuardians.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(and(inArray(studentGuardians.userId, ids), eq(students.status, "active")));

    const slips: LoginSlip[] = [];
    for (const p of people) {
      if (!p.isActive) continue;
      let tempPassword: string | null = null;
      if (!p.lastLoginAt) {
        tempPassword = generateTempPassword();
        await tx
          .update(users)
          .set({ passwordHash: await hashPassword(tempPassword), mustChangePassword: true })
          .where(and(eq(users.id, p.id), isNull(users.lastLoginAt)));
      }
      slips.push({
        userId: p.id,
        name: p.name,
        role: p.role,
        loginId: p.phone ?? p.email ?? "",
        tempPassword,
        children: kids.filter((k) => k.userId === p.id).map((k) => `${k.firstName} ${k.lastName} (${k.grade}-${k.section})`),
      });
    }
    await audit(tx, user, "account.login_slips", "user", null, {
      count: slips.length,
      newPasswords: slips.filter((s) => s.tempPassword).length,
      classId: target.classId ?? null,
    });
    return { school: await schoolInfo(tx, user), slips };
  });
}

async function schoolInfo(tx: Tx, user: UserContext) {
  const [s] = await tx.select({ name: schools.name, phone: schools.phone }).from(schools).where(eq(schools.id, user.schoolId));
  return s;
}

/** Count of accounts that have never logged in (for the office dashboard). */
export async function pendingFirstLogins(user: UserContext) {
  return staffTx(user, async (tx) => {
    const [r] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(isNull(users.lastLoginAt), eq(users.isActive, true)));
    return r.n;
  });
}
