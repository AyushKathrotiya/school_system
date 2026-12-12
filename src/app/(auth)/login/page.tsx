import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { AuthCard, AuthFrame } from "@/components/shell/auth-frame";
import { LoginForm } from "./login-form";
import { LanguageSwitch } from "./language-switch";

export const metadata: Metadata = { title: "Login" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));

  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(c) ? c : "en";
  const t = getT(locale, "login");

  return (
    <AuthFrame locale={locale} top={<LanguageSwitch current={locale} labels={{ en: "English", hi: "हिंदी", gu: "ગુજરાતી" }} />}>
      <AuthCard>
        <LoginForm
          labels={{
            as: t("as"),
            parentTab: t("asParent"),
            teacherTab: t("asTeacher"),
            parent: {
              title: t("parentTitle"),
              subtitle: t("parentSubtitle"),
              identifier: t("parentIdentifier"),
              hint: t("parentHint"),
            },
            teacher: {
              title: t("teacherTitle"),
              subtitle: t("teacherSubtitle"),
              identifier: t("teacherIdentifier"),
              hint: t("teacherHint"),
            },
            password: t("password"),
            show: t("showPassword"),
            hide: t("hidePassword"),
            submit: t("submit"),
            submitting: t("submitting"),
          }}
        />
      </AuthCard>
      <div className="mt-6 space-y-3 text-center text-sm">
        <p className="text-muted">
          {t("firstTime")}{" "}
          <Link href="/setup" className="font-semibold text-primary underline underline-offset-2">
            {t("setupLink")}
          </Link>
        </p>
        <p>
          <Link href="/forgot" className="font-semibold text-primary underline underline-offset-2">
            {t("forgotLink")}
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}
