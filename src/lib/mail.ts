/**
 * Email (D-019). Development: Mailpit from docker compose catches everything (http://localhost:8025).
 * Production: any SMTP provider via SMTP_URL. With SMTP_URL empty, email is switched off and
 * sends are skipped (logged), so the app works without it.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";

export type Mail = { to: string | string[]; subject: string; text: string; html?: string };

const g = globalThis as unknown as { mailer?: Transporter | null };

function transporter(): Transporter | null {
  if (g.mailer === undefined) g.mailer = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
  return g.mailer;
}

export function mailEnabled() {
  return Boolean(env.SMTP_URL);
}

/** Send one email. Returns false when email is switched off. Throws on SMTP errors. */
export async function sendMail(m: Mail): Promise<boolean> {
  const t = transporter();
  if (!t) {
    console.warn(`[mail] SMTP_URL not set, skipped: ${m.subject}`);
    return false;
  }
  await t.sendMail({ from: env.MAIL_FROM, to: m.to, subject: m.subject, text: m.text, html: m.html });
  return true;
}
