"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/components/ui/cn";
import {
  IconAward,
  IconBook,
  IconChart,
  IconCheck,
  IconClipboard,
  IconHome,
  IconImage,
  IconLogout,
  IconMegaphone,
  IconMenu,
  IconSettings,
  IconUpload,
  IconUser,
  IconUsers,
  IconX,
} from "@/components/ui/icons";

type Item = { href: string; label: string; icon: (p: { className?: string }) => React.ReactElement };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Today",
    items: [
      { href: "/admin", label: "Dashboard", icon: IconHome },
      { href: "/admin/attendance", label: "Student attendance", icon: IconCheck },
      { href: "/admin/staff", label: "Staff attendance", icon: IconUser },
    ],
  },
  {
    title: "Share with parents",
    items: [
      { href: "/admin/notices", label: "Notices", icon: IconMegaphone },
      { href: "/admin/events", label: "Events & photos", icon: IconImage },
      { href: "/admin/results", label: "Exams & results", icon: IconAward },
      { href: "/admin/materials", label: "Study materials", icon: IconBook },
    ],
  },
  {
    title: "School records",
    items: [
      { href: "/admin/students", label: "Students", icon: IconUsers },
      { href: "/admin/classes", label: "Classes & teachers", icon: IconClipboard },
      { href: "/admin/accounts", label: "Accounts & logins", icon: IconUser },
      { href: "/admin/reports", label: "Reports", icon: IconChart },
      { href: "/admin/import", label: "Import", icon: IconUpload },
      { href: "/admin/settings", label: "Settings", icon: IconSettings },
      { href: "/admin/audit", label: "Audit log", icon: IconClipboard },
    ],
  },
];

const active = (path: string, href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));

function Links({ path, onPick }: { path: string; onPick?: () => void }) {
  return (
    <div className="space-y-5">
      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className="px-3 pb-1.5 text-xs font-medium text-white/55">{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const on = active(path, i.href);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    onClick={onPick}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                      on ? "bg-white text-primary-dark shadow-sm" : "text-white/85 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <i.icon className={cn("h-[18px] w-[18px] shrink-0", on && "text-primary")} />
                    <span className="truncate">{i.label}</span>
                    {on && <span aria-hidden className="ml-auto h-4 w-1 rounded-full bg-gold" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Brand() {
  return (
    <Link href="/admin" className="flex items-center gap-3 px-2">
      <span className="shrink-0 rounded-xl bg-white p-1">
        <Image src="/logo-emblem.png" alt="" width={34} height={34} className="h-[34px] w-[34px] object-contain" />
      </span>
      <span className="leading-tight">
        <span className="block font-head text-[15px] font-bold">PGV School</span>
        <span className="block text-xs text-white/65">Office</span>
      </span>
    </Link>
  );
}

function Logout() {
  return (
    <form action={logoutAction} className="px-1">
      <button type="submit" className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white">
        <IconLogout className="h-[18px] w-[18px]" /> Log out
      </button>
    </form>
  );
}

/** Office navigation: fixed sidebar from laptop width, a top bar with a slide-out menu below that. */
export function OfficeNav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);
  return (
    <>
      <aside className="sb-header no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-b-0 px-3 py-5 shadow-[inset_-3px_0_0_var(--sb-gold)] lg:flex">
        <Brand />
        <nav aria-label="Office" className="mt-6 flex-1 overflow-y-auto pr-1">
          <Links path={path} />
        </nav>
        <Logout />
      </aside>

      <header className="sb-header no-print sticky top-0 z-30 flex items-center gap-3 px-4 py-3 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10">
          <IconMenu className="h-6 w-6" />
        </button>
        <Brand />
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <div className="sb-header absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-b-0 px-3 py-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <Brand />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10">
                <IconX className="h-6 w-6" />
              </button>
            </div>
            <nav aria-label="Office" className="mt-5 flex-1 overflow-y-auto">
              <Links path={path} onPick={() => setOpen(false)} />
            </nav>
            <Logout />
          </div>
        </div>
      )}
    </>
  );
}
