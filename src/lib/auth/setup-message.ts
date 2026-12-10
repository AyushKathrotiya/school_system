import { env } from "@/lib/env";
import { getT } from "@/lib/i18n";
import { formatSetupCode } from "./password";
import type { Language } from "@/db/schema";

export type CodeSecret = { loginId: string; code: string; expiresAt: string; whatsapp: string | null };

export const setupUrl = () => `${env.APP_URL.replace(/\/$/, "")}/setup`;

/** The message the office sends (in the person's language), and a wa.me link that opens WhatsApp with it. */
export function codeSecret(i: { loginId: string; code: string; expiresAt: Date; phone: string | null; preferredLanguage: Language }): CodeSecret {
  const t = getT(i.preferredLanguage, "setup");
  const school = getT(i.preferredLanguage, "common")("schoolName");
  const text = t("whatsapp", { school, code: formatSetupCode(i.code), url: setupUrl() });
  return {
    loginId: i.loginId,
    code: formatSetupCode(i.code),
    expiresAt: i.expiresAt.toISOString(),
    whatsapp: i.phone ? `https://wa.me/91${i.phone}?text=${encodeURIComponent(text)}` : null,
  };
}
