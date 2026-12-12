"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { auditLog, users } from "@/db/schema";
import { hashPassword, isStrongEnough, verifyPassword } from "@/lib/auth/password";
import { parseIdentifier } from "@/lib/auth/identifier";
import { clearFailures, lockedFor, recordFailure } from "@/lib/auth/rate-limit";
import {
  clientIp,
  createSession,
  destroyAllSessions,
  destroyCurrentSession,
  getCurrentUser,
  homeFor,
  refreshCurrentSessionCache,
} from "@/lib/auth/session";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { redeemSetupCode, requestPasswordHelp } from "@/lib/auth/setup-code";
import { enqueueHelpRequestMail } from "@/lib/queue";
import type { Language } from "@/db/schema";

/** `values` echoes what was typed (not passwords), so the form keeps it after an error. */
export type FormState =
  | {
      error?: string;
      ok?: boolean;
      redirectTo?: string;
      message?: string;
      values?: Record<string, string>;
    }
  | undefined;

async function preLoginLocale(): Promise<Language> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : "en";
}

// A fixed hash so a login with an unknown number takes as long as a wrong password.
const DUMMY_HASH = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==";

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = await preLoginLocale();
  const t = getT(locale, "login");
  const rawId = String(form.get("identifier") ?? "");
  const password = String(form.get("password") ?? "");
  const id = parseIdentifier(rawId);
  // Two doors: "parent" accepts parent accounts only, "teacher" accepts teachers and office staff.
  const as = form.get("as") === "teacher" ? "teacher" : "parent";
  const values = { identifier: rawId, as };
  if (!id || !password) return { error: t("errors.required"), values };

  const key = "phone" in id ? id.phone : id.email;
  const ip = clientIp(await headers());
  const wait = await lockedFor(key, ip);
  if (wait > 0) return { error: t("errors.locked", { minutes: Math.ceil(wait / 60) }), values };

  const [user] = await systemDb
    .select({
      id: users.id,
      role: users.role,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
      schoolId: users.schoolId,
      preferredLanguage: users.preferredLanguage,
    })
    .from(users)
    .where("phone" in id ? eq(users.phone, id.phone) : sql`lower(${users.email}) = ${id.email}`);

  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    await recordFailure(key, ip);
    return { error: t("errors.invalid"), values };
  }
  if (!user.isActive) return { error: t("errors.inactive"), values };
  // The password was right, so saying which door to use leaks nothing.
  if (as === "parent" && user.role !== "parent") return { error: t("errors.useTeacher"), values };
  if (as === "teacher" && user.role === "parent") return { error: t("errors.useParent"), values };

  await clearFailures(key);
  await createSession(user.id);
  await systemDb.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await systemDb
    .insert(auditLog)
    .values({ schoolId: user.schoolId, actorId: user.id, action: "auth.login", data: { ip } });
  (await cookies()).set(LOCALE_COOKIE, user.preferredLanguage, {
    path: "/",
    maxAge: 365 * 86400,
    sameSite: "lax",
  });
  redirect(homeFor(user.role));
}

export async function logoutAction() {
  await destroyCurrentSession();
  redirect("/login");
}

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  const t = getT(me.preferredLanguage, "changePassword");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("new") ?? "");
  const confirm = String(form.get("confirm") ?? "");

  if (!isStrongEnough(next)) return { error: t("errors.weak") };
  if (next !== confirm) return { error: t("errors.mismatch") };

  const [row] = await systemDb
    .select({ passwordHash: users.passwordHash, phone: users.phone })
    .from(users)
    .where(eq(users.id, me.id));
  if (row && !isStrongEnough(next, { phone: row.phone })) return { error: t("errors.weak") };
  if (!row || !(await verifyPassword(current, row.passwordHash)))
    return { error: t("errors.current") };
  if (current === next) return { error: t("errors.same") };

  await systemDb
    .update(users)
    .set({
      passwordHash: await hashPassword(next),
      mustChangePassword: false,
      passwordSetAt: new Date(),
    })
    .where(eq(users.id, me.id));
  await destroyAllSessions(me.id, true); // log out other phones
  await refreshCurrentSessionCache();
  await systemDb
    .insert(auditLog)
    .values({ schoolId: me.schoolId, actorId: me.id, action: "auth.password_changed" });
  // Navigate from the browser (fresh request): a server-side redirect here would render the next
  // page with this request's memoised user, which still has mustChangePassword = true.
  return { ok: true, redirectTo: homeFor(me.role) };
}

/** Language switch on the login screen (before anyone is logged in). */
export async function setPreLoginLocale(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
}

/** First login / after "forgot password": mobile + one-time setup code + own new password (D-015). */
export async function setupAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = await preLoginLocale();
  const t = getT(locale, "setup");
  const identifier = String(form.get("identifier") ?? "");
  const code = String(form.get("code") ?? "");
  const next = String(form.get("new") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const values = { identifier, code };
  if (!identifier.trim() || !code.trim() || !next) return { error: t("errors.required"), values };
  if (next !== confirm) return { error: t("errors.mismatch"), values };

  const ip = clientIp(await headers());
  const r = await redeemSetupCode(identifier, code, next, ip);
  if (!r.ok)
    return {
      error:
        r.error === "locked"
          ? t("errors.locked", { minutes: r.minutes ?? 60 })
          : t(`errors.${r.error}`),
      values,
    };

  await createSession(r.userId);
  await systemDb.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, r.userId));
  (await cookies()).set(LOCALE_COOKIE, r.preferredLanguage, {
    path: "/",
    maxAge: 365 * 86400,
    sameSite: "lax",
  });
  return { ok: true, redirectTo: homeFor(r.role as Parameters<typeof homeFor>[0]) };
}

/** "Forgot password": tells the office. Always shows the same answer. */
export async function forgotPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = await preLoginLocale();
  const t = getT(locale, "forgot");
  const identifier = String(form.get("identifier") ?? "");
  if (identifier.trim()) await requestPasswordHelp(identifier, clientIp(await headers()), enqueueHelpRequestMail);
  return { ok: true, message: t("done") };
}
