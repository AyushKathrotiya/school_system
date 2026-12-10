/** Emails to the school office and to users (D-019). Kept small and plain-text. */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { passwordHelpRequests, schools, users } from "@/db/schema";
import type { DB } from "@/lib/db";
import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { formatSetupCode } from "@/lib/auth/password";
import { setupUrl } from "@/lib/auth/setup-message";
import { sendMail, type Mail } from "@/lib/mail";
import type { Language } from "@/db/schema";

type Send = (m: Mail) => Promise<boolean>;

/** Tell the office staff (admin + principal with an email) that someone asked for password help. */
export async function mailOfficeHelpRequest(db: DB, requestId: string, send: Send = sendMail) {
  const [r] = await db
    .select({ schoolId: passwordHelpRequests.schoolId, name: users.name, role: users.role, phone: users.phone, email: users.email, createdAt: passwordHelpRequests.createdAt, resolvedAt: passwordHelpRequests.resolvedAt })
    .from(passwordHelpRequests)
    .innerJoin(users, eq(users.id, passwordHelpRequests.userId))
    .where(eq(passwordHelpRequests.id, requestId));
  if (!r || r.resolvedAt) return { sent: 0 };
  const staff = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.schoolId, r.schoolId), inArray(users.role, ["admin", "principal"]), eq(users.isActive, true), isNotNull(users.email)));
  const to = staff.map((s) => s.email!).filter(Boolean);
  if (!to.length) return { sent: 0 };
  const [school] = await db.select({ name: schools.name }).from(schools).where(eq(schools.id, r.schoolId));
  const when = r.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const ok = await send({
    to,
    subject: `Password help request: ${r.name}`,
    text: [
      `${r.name} (${r.role}, ${r.phone ?? r.email}) tapped "Forgot password?" on ${when}.`,
      "",
      "Please call them on their registered mobile number to check it is really them, then give a new setup code:",
      `${env.APP_URL.replace(/\/$/, "")}/admin/accounts`,
      "",
      `${school?.name ?? "School"} app`,
    ].join("\n"),
  });
  return { sent: ok ? to.length : 0 };
}

/** Email a setup code to the person's own registered address, in their language. */
export async function mailSetupCode(
  i: { email: string | null; code: string; preferredLanguage: Language },
  send: Send = sendMail,
): Promise<boolean> {
  if (!i.email) return false;
  const t = getT(i.preferredLanguage, "setup");
  const school = getT(i.preferredLanguage, "common")("schoolName");
  return send({
    to: i.email,
    subject: t("emailSubject", { school }),
    text: t("whatsapp", { school, code: formatSetupCode(i.code), url: setupUrl() }),
  });
}
