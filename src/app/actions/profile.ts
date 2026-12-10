"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { isNull } from "drizzle-orm";
import { z } from "zod";
import { systemDb, withUser } from "@/lib/db";
import { notifications, pushSubscriptions, users } from "@/db/schema";
import { refreshCurrentSessionCache, requireUser } from "@/lib/auth/session";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { eq } from "drizzle-orm";

export async function setLanguageAction(locale: string) {
  const user = await requireUser();
  if (!isLocale(locale)) return;
  await withUser(user, (tx) => tx.update(users).set({ preferredLanguage: locale }).where(eq(users.id, user.id)));
  await refreshCurrentSessionCache();
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  revalidatePath("/", "layout");
}

const Prefs = z.object({
  notifyAttendance: z.boolean().optional(),
  notifyHomework: z.boolean().optional(),
  notifyNotices: z.boolean().optional(),
});

export async function setNotificationPrefsAction(prefs: z.infer<typeof Prefs>) {
  const user = await requireUser();
  const p = Prefs.parse(prefs);
  await withUser(user, (tx) => tx.update(users).set(p).where(eq(users.id, user.id)));
}

const Sub = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

/** Store this phone's push subscription (one user can have several phones). */
export async function savePushSubscriptionAction(raw: unknown) {
  const user = await requireUser();
  const sub = Sub.parse(raw);
  const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  // Owner connection on purpose: the same phone may previously have been registered to another
  // account (shared phone). The row is always (re)assigned to the logged-in user only.
  await systemDb.transaction((tx) =>
    tx
      .insert(pushSubscriptions)
      .values({ userId: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: ua })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth } }),
  );
  return { ok: true };
}

export async function markAllReadAction() {
  const user = await requireUser();
  await withUser(user, (tx) => tx.update(notifications).set({ readAt: new Date() }).where(isNull(notifications.readAt)));
}
