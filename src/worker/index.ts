/**
 * Background worker: processes BullMQ jobs (parent notifications now; PDFs, fee reminders,
 * backups later). Run with: npm run worker
 */
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { systemDb } from "@/lib/db";
import { env } from "@/lib/env";
import { NOTIFICATIONS_QUEUE, type NotificationJobs } from "@/lib/queue";
import { notifyAttendanceSession } from "@/lib/notifications/attendance";

const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

const worker = new Worker(
  NOTIFICATIONS_QUEUE,
  async (job) => {
    switch (job.name) {
      case "attendance.notify": {
        const { sessionId } = job.data as NotificationJobs["attendance.notify"];
        const res = await notifyAttendanceSession(systemDb, sessionId);
        console.log(`[attendance.notify] session=${sessionId} created=${res.created} pushed=${res.pushed} skipped=${res.skipped}`);
        return res;
      }
      default:
        throw new Error(`Unknown job ${job.name}`);
    }
  },
  { connection, concurrency: 4 },
);

worker.on("failed", (job, err) => console.error(`[worker] job ${job?.name} ${job?.id} failed:`, err.message));
worker.on("ready", () => console.log("[worker] ready, waiting for jobs"));

async function shutdown() {
  await worker.close();
  await connection.quit();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
