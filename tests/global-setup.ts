/** Recreates the test database schema, applies migrations and loads the seed data once per run. */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import Redis from "ioredis";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://school:school@localhost:5432/school_test";
  if (!/_test\b/.test(url)) throw new Error(`Refusing to wipe a non-test database: ${url}`);
  rmSync(".data/test-files", { recursive: true, force: true });
  const redisUrl = process.env.TEST_REDIS_URL ?? "redis://localhost:6379/15";
  if (!/\/(1[0-5])$/.test(redisUrl)) throw new Error(`Refusing to empty a Redis database not reserved for tests: ${redisUrl}`);
  const redis = new Redis(redisUrl);
  await redis.flushdb();
  redis.disconnect();
  const pool = new Pool({ connectionString: url });
  await pool.query("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS app CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
  await migrate(drizzle(pool), { migrationsFolder: "src/db/migrations" });
  await pool.end();
  execFileSync("npx", ["tsx", "src/db/seed.ts"], { env: { ...process.env, DATABASE_URL: url }, stdio: "ignore" });
}
