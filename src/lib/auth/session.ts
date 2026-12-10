import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { and, eq, gt } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { redis } from "@/lib/redis";
import { sessions, users, type Language, type Role } from "@/db/schema";
import { env } from "@/lib/env";

export const SESSION_COOKIE = "pgv_session";
const SESSION_DAYS = 60; // phones stay logged in; renewed while in use
const CACHE_SECONDS = 300;

export type CurrentUser = {
  id: string;
  schoolId: string;
  role: Role;
  name: string;
  title: string | null;
  phone: string | null;
  preferredLanguage: Language;
  mustChangePassword: boolean;
};

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const cacheKey = (id: string) => `sess:${id}`;

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const id = hashToken(token);
  const h = await headers();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await systemDb.insert(sessions).values({
    id,
    userId,
    expiresAt,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    ip: clientIp(h),
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clientIp(h: Headers): string {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

async function loadUser(sessionId: string): Promise<CurrentUser | null> {
  const cached = await redis.get(cacheKey(sessionId));
  if (cached) return JSON.parse(cached) as CurrentUser;

  const [row] = await systemDb
    .select({
      id: users.id,
      schoolId: users.schoolId,
      role: users.role,
      name: users.name,
      title: users.title,
      phone: users.phone,
      preferredLanguage: users.preferredLanguage,
      mustChangePassword: users.mustChangePassword,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())));
  if (!row || !row.isActive) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { isActive, ...user } = row;
  await redis.set(cacheKey(sessionId), JSON.stringify(user), "EX", CACHE_SECONDS);
  return user;
}

/** The logged-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return loadUser(hashToken(token));
});

/**
 * Require a logged-in user (optionally with one of the given roles). Redirects to /login,
 * or to the forced password change screen when a temporary password is still in use.
 */
export async function requireUser(roles?: Role[], opts: { allowTempPassword?: boolean } = {}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword && !opts.allowTempPassword) redirect("/change-password");
  if (roles && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}

export function homeFor(role: Role): string {
  switch (role) {
    case "teacher":
      return "/teacher";
    case "parent":
    case "student":
      return "/parent";
    default:
      return "/admin";
  }
}

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const id = hashToken(token);
    await systemDb.delete(sessions).where(eq(sessions.id, id));
    await redis.del(cacheKey(id));
  }
  jar.delete(SESSION_COOKIE);
}

/** Log a user out everywhere (password change, office reset, deactivation). */
export async function destroyAllSessions(userId: string, exceptCurrent = false) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const keep = exceptCurrent && token ? hashToken(token) : null;
  const rows = await systemDb.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId));
  const toDelete = rows.map((r) => r.id).filter((id) => id !== keep);
  for (const id of toDelete) {
    await systemDb.delete(sessions).where(eq(sessions.id, id));
  }
  if (toDelete.length) await redis.del(...toDelete.map(cacheKey));
}

/** Drop the cached copy so changes (language, password flag) show immediately. */
export async function refreshCurrentSessionCache() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await redis.del(cacheKey(hashToken(token)));
}
