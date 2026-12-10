import { eq } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { redis } from "@/lib/redis";
import { sessions } from "@/db/schema";

/**
 * Log a user out on every device (office password reset, deactivation, "log out everywhere").
 * Works outside a request (no cookies needed), so services and tests can call it.
 * `keepSessionId` is the sha256 id of a session to keep (the caller's own).
 */
export async function revokeSessions(userId: string, keepSessionId?: string | null): Promise<number> {
  const rows = await systemDb.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId));
  const ids = rows.map((r) => r.id).filter((id) => id !== keepSessionId);
  for (const id of ids) await systemDb.delete(sessions).where(eq(sessions.id, id));
  if (ids.length) await redis.del(...ids.map((id) => `sess:${id}`));
  return ids.length;
}
