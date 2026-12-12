"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";
import { NAV_ICONS } from "./nav-icons";
import { isActive, type NavItem, type NavKey } from "./nav";

/** Phone bottom tab bar (hidden from tablet width up, where the sidebar takes over). */
export function TabBar({ items, home, labels }: { items: NavItem[]; home: string; labels: Record<NavKey, string> }) {
  const pathname = usePathname();
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur md:hidden">
      <ul className="mx-auto flex max-w-lg">
        {items
          .filter((i) => i.tab)
          .map(({ key, href }) => {
            const Icon = NAV_ICONS[key];
            const on = isActive(pathname, href, home);
            return (
              <li key={key} className="flex-1">
                <Link
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium",
                    on ? "font-semibold text-primary-dark before:absolute before:top-0 before:h-[3px] before:w-7 before:rounded-b before:bg-gold" : "text-muted",
                  )}
                >
                  <Icon className="h-6 w-6" />
                  <span className="max-w-full truncate px-1">{labels[key]}</span>
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}

/** Tablet/desktop sidebar links. */
export function SideNavLinks({ items, home, labels }: { items: NavItem[]; home: string; labels: Record<NavKey, string> }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-1">
      {items.map(({ key, href }) => {
        const Icon = NAV_ICONS[key];
        const on = isActive(pathname, href, home);
        return (
          <li key={key}>
            <Link
              href={href}
              aria-current={on ? "page" : undefined}
              title={labels[key]}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors",
                on ? "bg-white text-primary-dark shadow-sm" : "text-white/85 hover:bg-white/10 hover:text-white",
              )}
            >
              <Icon className={cn("h-5 w-5 shrink-0", on && "text-primary")} />
              <span className="truncate">{labels[key]}</span>
              {on && <span aria-hidden className="ml-auto h-5 w-1 rounded-full bg-gold" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
