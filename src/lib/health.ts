/** Health of the moving parts (OPS-05): database, Redis, background worker and the job queue. */
import { sql } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { redis } from "@/lib/redis";
import { notificationsQueue } from "@/lib/queue";

export const WORKER_HEARTBEAT_KEY = "worker:heartbeat";

async function timed<T>(fn: () => Promise<T>, ms = 3000): Promise<T> {
  return Promise.race([fn(), new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

export async function checkHealth() {
  const db = await timed(() => systemDb.execute(sql`select 1`)).then(() => true, () => false);
  const cache = await timed(() => redis.ping()).then((r) => r === "PONG", () => false);
  let worker: { alive: boolean; lastSeen: string | null } = { alive: false, lastSeen: null };
  let queue: { waiting: number; failed: number; delayed: number } | null = null;
  if (cache) {
    const seen = await redis.get(WORKER_HEARTBEAT_KEY).catch(() => null);
    worker = { alive: !!seen, lastSeen: seen };
    queue = await timed(() => notificationsQueue().getJobCounts("waiting", "failed", "delayed"))
      .then((c) => ({ waiting: c.waiting ?? 0, failed: c.failed ?? 0, delayed: c.delayed ?? 0 }))
      .catch(() => null);
  }
  // The site works without the worker (alerts wait in the queue), so only db + Redis decide "ok".
  return { ok: db && cache, db, redis: cache, worker, queue, at: new Date().toISOString() };
}
