/**
 * Generic alerts (results, notices, homework, events, fee reminders): write one `notifications`
 * row per user with a dedupe key (so a retried job never alerts twice), then send web push.
 */
import { notificationDeliveries, notifications } from "@/db/schema";
import type { DB } from "@/lib/db";
import { sendPushToUser, type PushPayload } from "./push";

export type Alert = {
  schoolId: string;
  userId: string;
  studentId?: string | null;
  type: string;
  title: string;
  body: string;
  url: string;
  dedupeKey: string;
  data?: Record<string, unknown>;
};
export type PushSender = (db: DB, userId: string, payload: PushPayload) => Promise<{ sent: number; failed: number; subscriptions: number; error?: string }>;

export async function deliverAlerts(db: DB, alerts: Alert[], send: PushSender = sendPushToUser) {
  let created = 0;
  let pushed = 0;
  for (const a of alerts) {
    const [n] = await db
      .insert(notifications)
      .values({ schoolId: a.schoolId, userId: a.userId, studentId: a.studentId ?? null, type: a.type, title: a.title, body: a.body, url: a.url, data: a.data, dedupeKey: a.dedupeKey })
      .onConflictDoNothing({ target: notifications.dedupeKey })
      .returning({ id: notifications.id });
    if (!n) continue;
    created++;
    const res = await send(db, a.userId, { title: a.title, body: a.body, url: a.url, tag: a.dedupeKey.slice(0, 60) });
    await db.insert(notificationDeliveries).values({
      notificationId: n.id,
      channel: "push",
      status: res.subscriptions === 0 ? "skipped" : res.sent > 0 ? "sent" : "failed",
      error: res.subscriptions === 0 ? "no push subscription" : res.error ?? null,
    });
    if (res.sent > 0) pushed++;
  }
  return { created, pushed };
}
