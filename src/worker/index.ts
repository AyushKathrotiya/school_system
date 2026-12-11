/**
 * Background worker: processes BullMQ jobs (parent notifications and office emails now; PDFs, fee reminders,
 * backups later). Run with: npm run worker
 */
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { systemDb } from "@/lib/db";
import { env } from "@/lib/env";
import { WORKER_HEARTBEAT_KEY } from "@/lib/health";
import { NOTIFICATIONS_QUEUE, notificationsQueue, type NotificationJobs } from "@/lib/queue";
import { notifyAttendanceSession } from "@/lib/notifications/attendance";
import { mailOfficeHelpRequest } from "@/lib/notifications/office-mail";
import { eventReminders, feePaidAlerts, feeReminderAlerts, materialAlerts, noticeAlerts, nudgeAlerts, resultAlerts } from "@/lib/notifications/alerts";
import { runScheduledNotices } from "@/lib/services/notices";
import { dueFeeReminders } from "@/lib/services/fees";
import { runBackup } from "@/lib/backup";

const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

function log(name: string, res: unknown) {
  console.log(`[${name}]`, JSON.stringify(res));
  return res;
}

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
      case "mail.help_request": {
        const { requestId } = job.data as NotificationJobs["mail.help_request"];
        const res = await mailOfficeHelpRequest(systemDb, requestId);
        console.log(`[mail.help_request] request=${requestId} sent=${res.sent}`);
        return res;
      }
      case "alerts.result":
        return log(job.name, await resultAlerts(systemDb, (job.data as NotificationJobs["alerts.result"]).examId));
      case "alerts.notice":
        return log(job.name, await noticeAlerts(systemDb, (job.data as NotificationJobs["alerts.notice"]).noticeId));
      case "alerts.material":
        return log(job.name, await materialAlerts(systemDb, (job.data as NotificationJobs["alerts.material"]).materialId));
      case "alerts.fee_paid":
        if (!env.FEES_ENABLED) return log(job.name, { skipped: "fees on hold" });
        return log(job.name, await feePaidAlerts(systemDb, (job.data as NotificationJobs["alerts.fee_paid"]).invoiceId));
      case "alerts.fee_reminder": {
        if (!env.FEES_ENABLED) return log(job.name, { skipped: "fees on hold" });
        const d = job.data as NotificationJobs["alerts.fee_reminder"];
        return log(job.name, await feeReminderAlerts(systemDb, d.invoiceIds, d.stamp));
      }
      case "alerts.nudge": {
        const d = job.data as NotificationJobs["alerts.nudge"];
        return log(job.name, await nudgeAlerts(systemDb, d.date, d.targets));
      }
      case "cron.hourly":
        return log(job.name, { events: await eventReminders(systemDb), notices: await runScheduledNotices(systemDb) });
      case "cron.daily":
        return log(job.name, { fees: env.FEES_ENABLED ? await dueFeeReminders(systemDb) : "on hold", backup: await runBackup() });
      default:
        throw new Error(`Unknown job ${job.name}`);
    }
  },
  { connection, concurrency: 4 },
);

worker.on("failed", (job, err) => console.error(`[worker] job ${job?.name} ${job?.id} failed:`, err.message));
worker.on("ready", () => console.log("[worker] ready, waiting for jobs"));

// Heartbeat for /api/health: "worker alive" if seen in the last 2 minutes.
const beat = () => connection.set(WORKER_HEARTBEAT_KEY, new Date().toISOString(), "EX", 120).catch(() => {});
const heartbeat = setInterval(beat, 30_000);

// Repeatable jobs (BullMQ keeps one schedule per name, so restarts do not duplicate them).
// No top-level await: tsx runs this file as CommonJS.
async function start() {
  const q = notificationsQueue();
  await q.upsertJobScheduler("hourly", { pattern: "5 * * * *", tz: "Asia/Kolkata" }, { name: "cron.hourly", data: {} });
  await q.upsertJobScheduler("daily", { pattern: "30 2 * * *", tz: "Asia/Kolkata" }, { name: "cron.daily", data: {} });
  await beat();
}
start().catch((e) => {
  console.error("[worker] could not start", e);
  process.exit(1);
});

async function shutdown() {
  clearInterval(heartbeat);
  await worker.close();
  await connection.quit();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
