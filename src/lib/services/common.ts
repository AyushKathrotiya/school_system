import { auditLog } from "@/db/schema";
import { withUser, type Tx, type UserContext } from "@/lib/db";

export type ServiceErrorCode = "forbidden" | "not_found" | "invalid" | "conflict";

/** An expected failure with a message that is safe to show to office staff. */
export class ServiceError extends Error {
  constructor(
    public code: ServiceErrorCode,
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

export const isStaff = (role: string) => role === "admin" || role === "principal";

export function assertStaff(user: UserContext) {
  if (!isStaff(user.role)) throw new ServiceError("forbidden", "Only the office can do this.");
}

/**
 * Run an office operation: checks the role on the server, then runs inside withUser() so Row Level
 * Security applies as well (defence in depth). Postgres errors are turned into ServiceErrors.
 */
export async function staffTx<T>(user: UserContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  assertStaff(user);
  return mapPgErrors(() => withUser(user, fn));
}

type PgError = { code?: string; constraint?: string; cause?: unknown };

function pgError(e: unknown): PgError | null {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i++) {
    const c = cur as PgError;
    if (typeof c.code === "string" && /^[0-9A-Z]{5}$/.test(c.code)) return c;
    cur = c.cause;
  }
  return null;
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  users_phone_unique: "This mobile number already has an account.",
  users_email_unique: "This email already has an account.",
  students_school_admission: "A student with this admission number already exists.",
  classes_year_grade_section: "This class already exists.",
  teacher_assignments_unique: "This teacher is already assigned to that class and subject.",
  holidays_school_date: "There is already a holiday on this date.",
};

export async function mapPgErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    const pg = pgError(e);
    if (pg?.code === "23505") {
      throw new ServiceError("conflict", CONSTRAINT_MESSAGES[pg.constraint ?? ""] ?? "This already exists.");
    }
    if (pg?.code === "23503") throw new ServiceError("conflict", "This is still in use, so it cannot be removed.");
    if (pg?.code === "42501") throw new ServiceError("forbidden", "You are not allowed to do this.");
    throw e;
  }
}

/** Append to the general audit log (as the acting user, so RLS checks actor and school). */
export async function audit(
  tx: Tx,
  user: UserContext,
  action: string,
  entity?: string,
  entityId?: string | null,
  data?: Record<string, unknown>,
) {
  await tx.insert(auditLog).values({ schoolId: user.schoolId, actorId: user.id, action, entity, entityId: entityId ?? null, data });
}

/** Trim; empty strings become null. */
export const clean = (v: string | null | undefined) => {
  const s = (v ?? "").trim();
  return s.length ? s : null;
};
