import Image from "next/image";
import type { Language } from "@/db/schema";
import { getT } from "@/lib/i18n";

/**
 * Frame for login, setup code, forgot password and change password.
 * Phones: deep-blue band with the school's name, the form card overlapping it.
 * Wide screens: deep-blue panel with the full logo on the left, the form on the right.
 */
export function AuthFrame({ locale, top, children }: { locale: Language; top?: React.ReactNode; children: React.ReactNode }) {
  const t = getT(locale, "common");
  const tl = getT(locale, "login");
  return (
    <div lang={locale} className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="sb-header flex flex-col px-5 pb-20 pt-5 lg:sticky lg:top-0 lg:h-dvh lg:justify-between lg:border-b-0 lg:px-12 lg:py-10 lg:shadow-[inset_-4px_0_0_var(--sb-gold)]">
        {top && <div className="mx-auto w-full max-w-md lg:mx-0 lg:max-w-xs">{top}</div>}
        <div className="mx-auto mt-6 flex w-full max-w-md items-center gap-4 lg:mx-0 lg:mt-0 lg:max-w-lg lg:flex-col lg:items-start lg:gap-6">
          <span className="shrink-0 rounded-2xl bg-white p-2 shadow-lg lg:p-4">
            <Image src="/logo-emblem.png" alt="" width={56} height={56} priority className="h-14 w-14 object-contain lg:hidden" />
            <Image src="/logo.png" alt="" width={200} height={171} priority className="hidden h-auto w-[200px] object-contain lg:block" />
          </span>
          <div>
            <p className="text-sm text-white/75">{t("trust")}</p>
            <h1 className="font-head text-2xl font-bold leading-tight text-white lg:text-5xl">{t("schoolName")}</h1>
            <p className="mt-1 text-sm text-white/75 lg:text-base">{tl("place")}</p>
            <p className="mt-6 hidden font-head text-xl font-semibold italic text-gold lg:block">{t("motto")}</p>
            <p className="mt-3 hidden max-w-sm text-white/85 lg:block">{tl("welcome")}</p>
          </div>
        </div>
        <p className="hidden text-xs text-white/60 lg:block">022 2811 0819 · pgvoraschool@gmail.com</p>
      </aside>
      <main className="relative -mt-14 px-4 pb-10 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:px-12 lg:py-10">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}

/** White card that holds an auth form. */
export function AuthCard({ title, subtitle, children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-7">
      {title && <h2 className="font-head text-2xl font-bold text-primary-dark">{title}</h2>}
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      <div className={title || subtitle ? "mt-5" : ""}>{children}</div>
    </div>
  );
}
