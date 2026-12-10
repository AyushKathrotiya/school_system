/**
 * Accounts (office only): create logins, reset passwords, deactivate, print login slips.
 *
 * Passwords (D-015): the office never chooses or sees anyone's password. New accounts start with no
 * usable password; the office gives a one-time 6-digit SETUP CODE (screen, printed slip or WhatsApp),
 * and the user picks their own password with it on /setup. Forgot password works the same way.
 * Only scrypt hashes are stored.
 */
import { and, asc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { classes, passwordHelpRequests, schools, studentGuardians, students, users, type Language, type Role } from "@/db/schema";
import type { Tx, UserContext } from "@/lib/db";
import { parseIdentifier } from "@/lib/auth/identifier";
import { hashPassword, randomSecret } from "@/lib/auth/password";
import { issueSetupCode } from "@/lib/auth/setup-code";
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

/** A hash nobody knows the password for: the account can only be opened with a setup code. */
async function unusableHash() {
  return hashPassword(randomSecret());
}

export type NewAccount = {
  role: Role;
  name: string;
  phone?: string | null;
  email?: string | null;
  title?: string | null;
  preferredLanguage?: Language;
};

/** Validates and inserts a user inside an existing office transaction (optionally with a setup code). */
export async function insertAccount(tx: Tx, user: UserContext, input: NewAccount, opts: { withCode: boolean }) {
  const name = clean(input.name);
  if (!name) throw new ServiceError("invalid", "Name is required.", "name");
  if (!ROLES.includes(input.role)) throw new ServiceError("invalid", "Unknown role.", "role");
  const phone = normalizePhone(input.phone);
  const email = normalizeEmail(input.email);
  if ((input.role === "parent" || input.role === "teacher") && !phone) {
    throw new ServiceError("invalid", "A mobile number is required: it is the login id for parents and teachers.", "phone");
  }
  if (!phone && !email) throw new ServiceError("invalid", "Enter a mobile number or an email to log in with.", "phone");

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
      passwordHash: await unusableHash(),
      mustChangePassword: false,
    })
    .returning({ id: users.id });
  await audit(tx, user, "account.create", "user", row.id, { role: input.role, name });
  const setup = opts.withCode ? await issueSetupCode(tx, row.id) : null;
  return { id: row.id, setup };
}

/** Create a login. Returns the one-time setup code to give to the person. */
export async function createAccount(user: UserContext, input: NewAccount): Promise<IssuedCode & { id: string }> {
  return staffTx(user, async (tx) => {
    const r = await insertAccount(tx, user, input, { withCode: true });
    const phone = normalizePhone(input.phone);
    return {
      id: r.id,
      code: r.setup!.code,
      expiresAt: r.setup!.expiresAt,
      name: clean(input.name)!,
      loginId: phone ?? normalizeEmail(input.email) ?? "",
      phone,
      email: normalizeEmail(input.email),
      preferredLanguage: input.preferredLanguage ?? "en",
    };
  });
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
  const { id } = await insertAccount(tx, user, { role: "parent", name: input.name, phone, preferredLanguage: input.preferredLanguage }, { withCode: false });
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

export type IssuedCode = { code: string; expiresAt: Date; name: string; loginId: string; phone: string | null; email: string | null; preferredLanguage: Language };

/**
 * Give someone a new one-time setup code: first login, lost slip, or forgotten password.
 * Their current password keeps working until they use the code. Closes open "forgot password"
 * requests for that person.
 */
export async function issueCode(user: UserContext, id: string): Promise<IssuedCode> {
  return staffTx(user, async (tx) => {
    const [t] = await tx
      .select({ id: users.id, name: users.name, phone: users.phone, email: users.email, isActive: users.isActive, preferredLanguage: users.preferredLanguage })
      .from(users)
      .where(eq(users.id, id));
    if (!t) throw new ServiceError("not_found", "Account not found.");
    if (!t.isActive) throw new ServiceError("invalid", "Activate the account before giving a setup code.");
    const { code, expiresAt } = await issueSetupCode(tx, id);
    await tx
      .update(passwordHelpRequests)
      .set({ resolvedAt: new Date(), resolvedBy: user.id, resolution: "code_issued" })
      .where(and(eq(passwordHelpRequests.userId, id), isNull(passwordHelpRequests.resolvedAt)));
    await audit(tx, user, "account.setup_code", "user", id);
    return { code, expiresAt, name: t.name, loginId: t.phone ?? t.email ?? "", phone: t.phone, email: t.email, preferredLanguage: t.preferredLanguage };
  });
}

/** Open "forgot password" requests from the login screen. */
export async function listHelpRequests(user: UserContext) {
  return staffTx(user, async (tx) =>
    tx
      .select({ id: passwordHelpRequests.id, createdAt: passwordHelpRequests.createdAt, userId: users.id, name: users.name, phone: users.phone, email: users.email, role: users.role })
      .from(passwordHelpRequests)
      .innerJoin(users, eq(users.id, passwordHelpRequests.userId))
      .where(isNull(passwordHelpRequests.resolvedAt))
      .orderBy(asc(passwordHelpRequests.createdAt)),
  );
}

export async function dismissHelpRequest(user: UserContext, requestId: string) {
  return staffTx(user, async (tx) => {
    const r = await tx
      .update(passwordHelpRequests)
      .set({ resolvedAt: new Date(), resolvedBy: user.id, resolution: "dismissed" })
      .where(and(eq(passwordHelpRequests.id, requestId), isNull(passwordHelpRequests.resolvedAt)))
      .returning({ userId: passwordHelpRequests.userId });
    if (!r.length) throw new ServiceError("not_found", "Request not found or already handled.");
    await audit(tx, user, "account.help_dismissed", "user", r[0].userId);
  });
}

export async function setAccountActive(user: UserContext, id: string, active: boolean) {
  if (!active && id === user.id) throw new ServiceError("invalid", "You cannot deactivate your own account.");
  await staffTx(user, async (tx) => {
    await targetUser(tx, id);
    await tx.update(users).set(active ? { isActive: true } : { isActive: false, setupCodeHash: null, setupCodeExpiresAt: null }).where(eq(users.id, id));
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
  passwordSetAt: Date | null;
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
        passwordSetAt: users.passwordSetAt,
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
        passwordSetAt: users.passwordSetAt,
        setupCodeExpiresAt: users.setupCodeExpiresAt,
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
  /** null when the person already chose their own password (nothing was changed) */
  setupCode: string | null;
  expiresAt: Date | null;
  children: string[];
};

/**
 * Prepare printable login slips. People who have not chosen a password yet get a NEW setup code
 * (printing again voids the code on the earlier slip). People already using the app are listed
 * without a code and left untouched: use "Give setup code" if they forgot their password.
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
      .select({ id: users.id, name: users.name, role: users.role, phone: users.phone, email: users.email, passwordSetAt: users.passwordSetAt, isActive: users.isActive })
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
      const issued = p.passwordSetAt ? null : await issueSetupCode(tx, p.id);
      slips.push({
        userId: p.id,
        name: p.name,
        role: p.role,
        loginId: p.phone ?? p.email ?? "",
        setupCode: issued?.code ?? null,
        expiresAt: issued?.expiresAt ?? null,
        children: kids.filter((k) => k.userId === p.id).map((k) => `${k.firstName} ${k.lastName} (${k.grade}-${k.section})`),
      });
    }
    await audit(tx, user, "account.login_slips", "user", null, {
      count: slips.length,
      newCodes: slips.filter((s) => s.setupCode).length,
      classId: target.classId ?? null,
    });
    return { school: await schoolInfo(tx, user), slips };
  });
}

async function schoolInfo(tx: Tx, user: UserContext) {
  const [s] = await tx.select({ name: schools.name, phone: schools.phone }).from(schools).where(eq(schools.id, user.schoolId));
  return s;
}

/** Count of active accounts that have not chosen a password yet (for the office dashboard). */
export async function pendingFirstLogins(user: UserContext) {
  return staffTx(user, async (tx) => {
    const [r] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(isNull(users.passwordSetAt), eq(users.isActive, true)));
    return r.n;
  });
}
