import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { SchoolBadge } from "@/components/ui/school-badge";
import { LoginForm } from "./login-form";
import { LanguageSwitch } from "./language-switch";

export const metadata: Metadata = { title: "Login" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));

  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(c) ? c : "en";
  const t = getT(locale, "login");
  const tc = getT(locale, "common");

  return (
    <div lang={locale} className="flex flex-1 flex-col">
      <LanguageSwitch current={locale} labels={{ en: "English", hi: "हिंदी", gu: "ગુજરાતી" }} />
      <div className="mt-8 flex flex-col items-center text-center">
        <SchoolBadge size={72} />
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">{tc("trust")}</p>
        <h1 className="mt-1 text-xl font-bold text-primary">{tc("schoolName")}</h1>
        <p className="mt-1 text-sm italic text-muted">“{tc("motto")}”</p>
      </div>

      <div className="mt-8 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-lg font-semibold">{t("title")}</h2>
        <p className="mb-4 text-sm text-muted">{t("subtitle")}</p>
        <LoginForm
          labels={{
            identifier: t("identifier"),
            identifierHint: t("identifierHint"),
            password: t("password"),
            submit: t("submit"),
            submitting: t("submitting"),
          }}
        />
      </div>
      <p className="mt-5 px-2 text-center text-sm text-muted">{t("forgot")}</p>
    </div>
  );
}
