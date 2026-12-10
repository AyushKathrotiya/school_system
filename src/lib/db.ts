import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { env } from "@/lib/env";

export type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { pgPool?: Pool };

const pool =
  globalForDb.pgPool ?? new Pool({ connectionString: env.DATABASE_URL, max: 10 });
if (env.NODE_ENV !== "production") globalForDb.pgPool = pool;

/**
 * Owner connection: bypasses RLS. Use ONLY for login/session lookups, background jobs,
 * migrations and seeding, never for queries made on behalf of a user.
 */
export const systemDb: DB = drizzle(pool, { schema });

export type UserContext = { id: string; role: string; schoolId: string };

/**
 * Run queries on behalf of a logged-in user. Inside the transaction the connection switches to
 * the restricted `school_app` role, so Postgres Row Level Security filters every row
 * (e.g. a parent can only ever read their own children).
 *
 * Note: school_app cannot read users.password_hash, so always select explicit columns from users.
 */
export async function withUser<T>(user: UserContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return systemDb.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL ROLE school_app`);
    await tx.execute(
      sql`SELECT set_config('app.user_id', ${user.id}, true),
                 set_config('app.role', ${user.role}, true),
                 set_config('app.school_id', ${user.schoolId}, true)`,
    );
    return fn(tx);
  });
}

export async function closeDb() {
  await pool.end();
}
