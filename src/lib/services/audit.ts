/** Read the general audit log (office only; RLS also limits it to staff of the school). */
import { and, desc, eq, like, type SQL } from "drizzle-orm";
import { auditLog, users } from "@/db/schema";
import type { UserContext } from "@/lib/db";
import { staffTx } from "./common";

export async function listAuditLog(user: UserContext, filter: { action?: string; entityId?: string; limit?: number } = {}) {
  return staffTx(user, async (tx) => {
    const where: SQL[] = [];
    if (filter.action) where.push(like(auditLog.action, `${filter.action.replace(/[%_]/g, "")}%`));
    if (filter.entityId) where.push(eq(auditLog.entityId, filter.entityId));
    return tx
      .select({
        id: auditLog.id,
        createdAt: auditLog.createdAt,
        action: auditLog.action,
        entity: auditLog.entity,
        entityId: auditLog.entityId,
        data: auditLog.data,
        actor: users.name,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(auditLog.createdAt))
      .limit(Math.min(filter.limit ?? 200, 1000));
  });
}
