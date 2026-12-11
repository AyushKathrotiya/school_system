import { Queue } from "bullmq";
import IORedis from "ioredis";
import { env } from "@/lib/env";

export const NOTIFICATIONS_QUEUE = "notifications";

export type NotificationJobs = {
  "attendance.notify": { sessionId: string };
  /** carries only the request id: no secrets are ever put in Redis job data */
  "mail.help_request": { requestId: string };
  "alerts.result": { examId: string };
  "alerts.notice": { noticeId: string };
  "alerts.material": { materialId: string };
  "alerts.fee_paid": { invoiceId: string };
  "alerts.fee_reminder": { invoiceIds: string[]; stamp: string };
  /** remind teachers to mark attendance for these classes today (at most once per class per day) */
  "alerts.nudge": { date: string; targets: { classId: string; className: string; teacherIds: string[] }[] };
  /** repeatable: event reminders, scheduled notices */
  "cron.hourly": Record<string, never>;
  /** repeatable: overdue fee reminders (weekly per invoice), database backup */
  "cron.daily": Record<string, never>;
};

type JobName = keyof NotificationJobs;
/** Queue a job. `jobId` makes it idempotent (the same id is only queued once). */
export async function enqueue<N extends JobName>(name: N, data: NotificationJobs[N], jobId?: string) {
  await notificationsQueue().add(name, data, jobId ? { jobId } : undefined);
}

const g = globalThis as unknown as { notificationsQueue?: Queue };

function makeQueue() {
  const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
  return new Queue(NOTIFICATIONS_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 5_000 },
      removeOnComplete: { age: 7 * 86400, count: 5000 },
      removeOnFail: { age: 30 * 86400 },
    },
  });
}

export function notificationsQueue(): Queue {
  if (!g.notificationsQueue) g.notificationsQueue = makeQueue();
  return g.notificationsQueue;
}

/**
 * Queue parent alerts for an attendance session. Safe to call more than once: the worker
 * de-duplicates per student + record version, so parents never get the same alert twice.
 */
export async function enqueueAttendanceNotify(sessionId: string) {
  await notificationsQueue().add("attendance.notify", { sessionId } satisfies NotificationJobs["attendance.notify"]);
}

/** Email the office about a "forgot password" request (sent by the worker). */
export async function enqueueHelpRequestMail(requestId: string) {
  await notificationsQueue().add("mail.help_request", { requestId } satisfies NotificationJobs["mail.help_request"], { jobId: `help-${requestId}` });
}
