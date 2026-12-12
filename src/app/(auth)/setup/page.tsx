import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { AuthCard, AuthFrame } from "@/components/shell/auth-frame";
import { SetupForm } from "./form";

export const metadata: Metadata = { title: "Set up your account" };

export default async function SetupPage() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(c) ? c : "en";
  const t = getT(locale, "setup");
  const tl = getT(locale, "login");
  return (
    <AuthFrame locale={locale}>
      <AuthCard title={t("title")} subtitle={t("subtitle")}>
        <SetupForm
          labels={{
            identifier: tl("identifier"),
            code: t("code"),
            codeHint: t("codeHint"),
            new: t("new"),
            confirm: t("confirm"),
            rules: t("rules"),
            submit: t("submit"),
            submitting: t("submitting"),
          }}
        />
      </AuthCard>
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-semibold text-primary underline">
          {t("back")}
        </Link>
      </p>
    </AuthFrame>
  );
}
