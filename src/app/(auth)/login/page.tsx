import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { SchoolLogo } from "@/components/ui/school-badge";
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
      <div className="mt-6 flex flex-col items-center text-center">
        <SchoolLogo width={180} />
        <h1 className="mt-3 font-head text-2xl font-bold text-primary-dark">{tc("schoolName")}</h1>
        <p className="mt-0.5 text-xs text-muted">{tc("trust")}</p>
      </div>

      <div className="mt-6 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
        <h2 className="font-head text-xl font-bold">{t("title")}</h2>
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
      <div className="mt-5 space-y-2 px-2 text-center text-sm">
        <p className="text-muted">
          {t("firstTime")}{" "}
          <Link href="/setup" className="font-semibold text-primary underline">
            {t("setupLink")}
          </Link>
        </p>
        <p>
          <Link href="/forgot" className="font-semibold text-primary underline">
            {t("forgotLink")}
          </Link>
        </p>
      </div>
    </div>
  );
}
