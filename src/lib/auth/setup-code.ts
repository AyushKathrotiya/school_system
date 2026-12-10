/**
 * One-time setup codes (D-015). The office gives a 6-digit code on a login slip (or by phone /
 * WhatsApp); the user enters mobile + code and chooses their own password. A code works once,
 * expires after 30 days and is voided after 10 wrong tries. Only a scrypt hash is stored.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { auditLog, passwordHelpRequests, users } from "@/db/schema";
import { systemDb, type Tx } from "@/lib/db";
import { generateSetupCode, hashPassword, isStrongEnough, verifyPassword } from "./password";
import { parseIdentifier } from "./identifier";
import { revokeSessions } from "./revoke";
import { redis } from "@/lib/redis";

export const SETUP_CODE_DAYS = 30;
export const MAX_CODE_ATTEMPTS = 10;

/** Issue a fresh code for a user (replaces any earlier code). `tx` may be an office withUser() tx. */
export async function issueSetupCode(tx: Tx, userId: string): Promise<{ code: string; expiresAt: Date }> {
  const code = generateSetupCode();
  const expiresAt = new Date(Date.now() + SETUP_CODE_DAYS * 86400_000);
  await tx
    .update(users)
    .set({ setupCodeHash: await hashPassword(code), setupCodeExpiresAt: expiresAt, setupCodeAttempts: 0 })
    .where(eq(users.id, userId));
  return { code, expiresAt };
}

export type RedeemError = "invalid" | "weak" | "locked" | "inactive";
export type RedeemResult = { ok: true; userId: string; role: string; schoolId: string; preferredLanguage: string } | { ok: false; error: RedeemError; minutes?: number };

const ipKey = (ip: string) => `setup:fail:ip:${ip}`;
const IP_LIMIT = 20;
const IP_WINDOW = 3600;

/** Check mobile/email + code and set the user's own password. Runs on the owner connection (no session yet). */
export async function redeemSetupCode(identifier: string, rawCode: string, newPassword: string, ip: string): Promise<RedeemResult> {
  if (Number(await redis.get(ipKey(ip))) >= IP_LIMIT) return { ok: false, error: "locked", minutes: Math.ceil(Math.max(await redis.ttl(ipKey(ip)), 60) / 60) };
  const id = parseIdentifier(identifier);
  const code = rawCode.replace(/\D/g, "");
  const fail = async () => {
    await redis.multi().incr(ipKey(ip)).expire(ipKey(ip), IP_WINDOW, "NX").exec();
    return { ok: false as const, error: "invalid" as const };
  };
  if (!id || code.length !== 6) return fail();

  const [u] = await systemDb
    .select({
      id: users.id,
      role: users.role,
      schoolId: users.schoolId,
      phone: users.phone,
      isActive: users.isActive,
      preferredLanguage: users.preferredLanguage,
      hash: users.setupCodeHash,
      expiresAt: users.setupCodeExpiresAt,
      attempts: users.setupCodeAttempts,
    })
    .from(users)
    .where("phone" in id ? eq(users.phone, id.phone) : sql`lower(${users.email}) = ${id.email}`);
  if (!u || !u.hash || !u.expiresAt || u.expiresAt < new Date()) return fail();
  if (!u.isActive) return { ok: false, error: "inactive" };

  if (!(await verifyPassword(code, u.hash))) {
    const attempts = u.attempts + 1;
    await systemDb
      .update(users)
      .set(attempts >= MAX_CODE_ATTEMPTS ? { setupCodeAttempts: attempts, setupCodeHash: null, setupCodeExpiresAt: null } : { setupCodeAttempts: attempts })
      .where(eq(users.id, u.id));
    return fail();
  }
  // Code is right: check the new password only now, so the code is not used up by a weak password.
  if (!isStrongEnough(newPassword, { phone: u.phone })) return { ok: false, error: "weak" };

  // Single use: clear the code in the same statement that sets the password (guards double submits).
  const done = await systemDb
    .update(users)
    .set({
      passwordHash: await hashPassword(newPassword),
      passwordSetAt: new Date(),
      mustChangePassword: false,
      setupCodeHash: null,
      setupCodeExpiresAt: null,
      setupCodeAttempts: 0,
    })
    .where(and(eq(users.id, u.id), eq(users.setupCodeHash, u.hash)))
    .returning({ id: users.id });
  if (!done.length) return fail();

  await revokeSessions(u.id); // any old sessions (e.g. a lost phone) end now
  await systemDb
    .update(passwordHelpRequests)
    .set({ resolvedAt: new Date(), resolution: "password_set" })
    .where(and(eq(passwordHelpRequests.userId, u.id), isNull(passwordHelpRequests.resolvedAt)));
  await systemDb.insert(auditLog).values({ schoolId: u.schoolId, actorId: u.id, action: "auth.password_set_with_code", data: { ip } });
  return { ok: true, userId: u.id, role: u.role, schoolId: u.schoolId, preferredLanguage: u.preferredLanguage };
}

const helpIpKey = (ip: string) => `pwhelp:ip:${ip}`;

/**
 * "Forgot password" from the login screen. Always answers the same way (so nobody can find out
 * which numbers have accounts); a request is stored only for an active account, at most one open
 * request per account.
 */
export async function requestPasswordHelp(identifier: string, ip: string, onCreated: (requestId: string) => Promise<void> = async () => {}): Promise<void> {
  const n = await redis.incr(helpIpKey(ip));
  if (n === 1) await redis.expire(helpIpKey(ip), 3600);
  if (n > 5) return;
  const id = parseIdentifier(identifier);
  if (!id) return;
  const [u] = await systemDb
    .select({ id: users.id, schoolId: users.schoolId, isActive: users.isActive })
    .from(users)
    .where("phone" in id ? eq(users.phone, id.phone) : sql`lower(${users.email}) = ${id.email}`);
  if (!u || !u.isActive) return;
  const [open] = await systemDb
    .select({ id: passwordHelpRequests.id })
    .from(passwordHelpRequests)
    .where(and(eq(passwordHelpRequests.userId, u.id), isNull(passwordHelpRequests.resolvedAt)));
  if (open) return;
  const [row] = await systemDb.insert(passwordHelpRequests).values({ schoolId: u.schoolId, userId: u.id, ip }).returning({ id: passwordHelpRequests.id });
  await onCreated(row.id).catch((e) => console.error("password help: could not queue office email", e));
}
