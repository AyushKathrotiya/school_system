"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";
import { IconBook, IconCheck, IconHome, IconMegaphone, IconUser } from "@/components/ui/icons";

const ICONS = { home: IconHome, attendance: IconCheck, materials: IconBook, notices: IconMegaphone, profile: IconUser };
export type TabKey = keyof typeof ICONS;

export function TabBar({ base, labels }: { base: string; labels: Record<TabKey, string> }) {
  const pathname = usePathname();
  const tabs: { key: TabKey; href: string }[] = [
    { key: "home", href: base },
    { key: "attendance", href: `${base}/attendance` },
    { key: "materials", href: `${base}/materials` },
    { key: "notices", href: `${base}/notices` },
    { key: "profile", href: `${base}/profile` },
  ];
  const active = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur">
      <ul className="mx-auto flex max-w-md">
        {tabs.map(({ key, href }) => {
          const Icon = ICONS[key];
          const on = active(href);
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
