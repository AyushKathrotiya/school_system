import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getT, isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { SchoolBadge } from "@/components/ui/school-badge";
import { ForgotForm } from "./form";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(c) ? c : "en";
  const t = getT(locale, "forgot");
  const tl = getT(locale, "login");
  return (
    <div lang={locale}>
      <div className="flex flex-col items-center text-center">
        <SchoolBadge size={56} />
        <h1 className="mt-4 font-head text-2xl font-bold text-primary-dark">{t("title")}</h1>
        <p className="mt-1 text-sm text-muted">{t("body")}</p>
      </div>
      <div className="mt-6 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
        <ForgotForm labels={{ identifier: tl("identifier"), submit: t("submit") }} />
      </div>
      <p className="mt-5 text-center text-sm">
        <Link href="/login" className="font-semibold text-primary underline">
          {t("back")}
        </Link>
      </p>
    </div>
  );
}
