import { createTranslator } from "next-intl";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";
import gu from "../../messages/gu.json";
import type { Language } from "@/db/schema";

export type Messages = typeof en;
export const LOCALES: Language[] = ["en", "hi", "gu"];
export const LOCALE_COOKIE = "pgv_locale";
export const TIMEZONE = "Asia/Kolkata";

const ALL: Record<Language, Messages> = { en, hi, gu };

export function isLocale(v: unknown): v is Language {
  return typeof v === "string" && (LOCALES as string[]).includes(v);
}

export function getMessages(locale: Language): Messages {
  return ALL[locale] ?? en;
}

/**
 * Translator usable in Server Components, server actions and the background worker.
 * The locale always comes from the user's saved preference (or the pre-login cookie),
 * never from the URL.
 */
export function getT<N extends keyof Messages>(locale: Language, namespace: N) {
  return createTranslator({ locale, messages: getMessages(locale), namespace, timeZone: TIMEZONE });
}

/** Format helpers that always use Indian time. */
export function formatTime(d: Date, locale: Language) {
  return new Intl.DateTimeFormat(`${locale}-IN`, { hour: "numeric", minute: "2-digit", timeZone: TIMEZONE }).format(d);
}
export function formatDate(d: Date | string, locale: Language, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  const date = typeof d === "string" ? new Date(`${d}T12:00:00+05:30`) : d;
  return new Intl.DateTimeFormat(`${locale}-IN`, { ...opts, timeZone: TIMEZONE }).format(date);
}
