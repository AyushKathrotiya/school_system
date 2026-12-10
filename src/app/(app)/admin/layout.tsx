import Link from "next/link";
import type { ReactNode } from "react";

const NAV = [
  ["/admin", "Dashboard"],
  ["/admin/attendance", "Attendance"],
  ["/admin/students", "Students"],
  ["/admin/classes", "Classes & teachers"],
  ["/admin/accounts", "Accounts & logins"],
  ["/admin/import", "Import"],
  ["/admin/settings", "Settings"],
  ["/admin/audit", "Audit log"],
] as const;

/** Office area. Management screens are plain HTML for now (backend-first; see docs/DECISIONS.md D-012). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="office min-h-dvh">
      <nav className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line bg-white px-6 py-2 text-sm">
        <b className="mr-2 text-primary">PGV Office</b>
        {NAV.map(([href, label]) => (
          <Link key={href} href={href}>
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
