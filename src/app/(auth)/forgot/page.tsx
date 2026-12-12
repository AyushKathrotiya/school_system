import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { AuthCard, AuthFrame } from "@/components/shell/auth-frame";
import { ForgotForm } from "./form";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(c) ? c : "en";
  const t = getT(locale, "forgot");
  const tl = getT(locale, "login");
  return (
    <AuthFrame locale={locale}>
      <AuthCard title={t("title")} subtitle={t("body")}>
        <ForgotForm labels={{ identifier: tl("identifier"), submit: t("submit") }} />
      </AuthCard>
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-semibold text-primary underline">
          {t("back")}
        </Link>
      </p>
    </AuthFrame>
  );
}
