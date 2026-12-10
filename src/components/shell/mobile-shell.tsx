import type { CurrentUser } from "@/lib/auth/session";
import { getT } from "@/lib/i18n";
import { TabBar } from "./tab-bar";

/** Phone layout used by teacher and parent screens: content + bottom tab bar, in the user's language. */
export function MobileShell({ user, children, hideTabs }: { user: CurrentUser; children: React.ReactNode; hideTabs?: boolean }) {
  const t = getT(user.preferredLanguage, "tabs");
  const base = user.role === "teacher" ? "/teacher" : "/parent";
  return (
    <div lang={user.preferredLanguage} className="mx-auto min-h-dvh w-full max-w-md pb-24">
      {children}
      {!hideTabs && (
        <TabBar
          base={base}
          labels={{ home: t("home"), attendance: t("attendance"), materials: t("materials"), notices: t("notices"), profile: t("profile") }}
        />
      )}
    </div>
  );
}

/** Navy header block from the mockups. */
export function ScreenHeader({ children }: { children: React.ReactNode }) {
  return (
    <header className="rounded-b-[28px] bg-gradient-to-br from-primary to-primary-dark px-5 pb-16 pt-8 text-white">
      {children}
    </header>
  );
}

/** Simple white header with back link and title for inner screens. */
export function SubHeader({ title, subtitle, back }: { title: string; subtitle?: string; back?: { href: string; label: string } }) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-4 pb-3 pt-4 backdrop-blur">
      {back && (
        <a href={back.href} className="mb-1 inline-flex items-center gap-1 text-sm font-medium text-accent">
          ‹ {back.label}
        </a>
      )}
      <h1 className="text-lg font-bold text-primary">{title}</h1>
      {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
    </header>
  );
}
