import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/actions/auth";
import type { CurrentUser } from "@/lib/auth/session";
import { getT } from "@/lib/i18n";
import { Avatar } from "@/components/ui/avatar";
import { IconChevronLeft, IconLogout } from "@/components/ui/icons";
import { navFor, type NavKey } from "./nav";
import { SideNavLinks, TabBar } from "./tab-bar";

/**
 * App frame for teacher and parent screens, in the user's language.
 * Phones: content + bottom tab bar. Tablets and up: deep-blue sidebar with every section; content centred.
 */
export function MobileShell({ user, children, hideTabs }: { user: CurrentUser; children: React.ReactNode; hideTabs?: boolean }) {
  const L = user.preferredLanguage;
  const t = getT(L, "tabs");
  const tc = getT(L, "common");
  const role = user.role === "teacher" ? "teacher" : "parent";
  const items = navFor(role);
  const home = `/${role}`;
  const labels = Object.fromEntries(items.map((i) => [i.key, t(i.key)])) as Record<NavKey, string>;

  return (
    <div lang={L} className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="sb-header sticky top-0 hidden h-dvh flex-col border-b-0 px-3 py-5 shadow-[inset_-3px_0_0_var(--sb-gold)] md:flex">
        <Link href={home} className="flex items-center gap-3 px-2">
          <span className="shrink-0 rounded-xl bg-white p-1">
            <Image src="/logo-emblem.png" alt="" width={36} height={36} className="h-9 w-9 object-contain" />
          </span>
          <span className="font-head text-[15px] font-bold leading-tight">{tc("schoolName")}</span>
        </Link>
        <nav aria-label={t("menu")} className="mt-7 flex-1 overflow-y-auto">
          <SideNavLinks items={items} home={home} labels={labels} />
        </nav>
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/10 p-2.5">
          <Avatar name={user.name} size={36} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{user.name}</span>
          <form action={logoutAction}>
            <button type="submit" title={tc("logout")} aria-label={tc("logout")} className="grid h-9 w-9 place-items-center rounded-lg text-white/85 hover:bg-white/15">
              <IconLogout className="h-5 w-5" />
            </button>
          </form>
        </div>
      </aside>
      <div className={hideTabs ? "pb-6" : "pb-24 md:pb-10"}>
        <div className="mx-auto w-full max-w-3xl">{children}</div>
      </div>
      {!hideTabs && <TabBar items={items} home={home} labels={labels} />}
    </div>
  );
}

/** Home-screen header: deep signboard blue with the notebook ruling and gold edge, like the website hero. */
export function ScreenHeader({ children }: { children: React.ReactNode }) {
  return (
    <header className="sb-header px-5 pb-16 pt-8 md:mx-6 md:mt-6 md:rounded-[var(--radius-panel)] md:border-b-[3px] md:px-7 [&_h1]:font-head [&_h1]:tracking-normal">
      {children}
    </header>
  );
}

/** Inner screens: white bar like the website's navigation, title in the heading font. */
export function SubHeader({
  title,
  subtitle,
  back,
  action,
}: {
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
  action?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-4 pb-3 pt-4 backdrop-blur md:static md:border-b-0 md:bg-transparent md:px-6 md:pt-8 md:backdrop-blur-none">
      {back && (
        <Link href={back.href} className="-ml-1 mb-1 inline-flex min-h-8 items-center gap-0.5 text-sm font-medium text-accent">
          <IconChevronLeft className="h-4 w-4" /> {back.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-head text-xl font-bold text-primary-dark md:text-[28px]">{title}</h1>
          {subtitle && <p className="text-xs text-muted md:text-sm">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}

/** Standard padding for the body of a screen. */
export function ScreenBody({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`space-y-4 px-4 pt-4 md:px-6 ${className}`}>{children}</div>;
}
