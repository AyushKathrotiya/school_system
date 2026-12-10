import webpush from "web-push";
import { eq } from "drizzle-orm";
import { pushSubscriptions } from "@/db/schema";
import type { DB } from "@/lib/db";
import { env } from "@/lib/env";

let configured = false;
function configure() {
  if (configured) return true;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
  return true;
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

export type PushResult = { sent: number; failed: number; subscriptions: number; error?: string };

/** Send a web push to every device of a user; removes subscriptions the browser has expired. */
export async function sendPushToUser(db: DB, userId: string, payload: PushPayload): Promise<PushResult> {
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  if (subs.length === 0) return { sent: 0, failed: 0, subscriptions: 0 };
  if (!configure()) return { sent: 0, failed: subs.length, subscriptions: subs.length, error: "VAPID keys not configured" };

  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 12 * 3600, urgency: "high" },
      );
      sent++;
    } catch (e: unknown) {
      failed++;
      const status = (e as { statusCode?: number }).statusCode;
      lastError = `push ${status ?? "error"}`;
      if (status === 404 || status === 410) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      }
    }
  }
  return { sent, failed, subscriptions: subs.length, error: lastError };
}
