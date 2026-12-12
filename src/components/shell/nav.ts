/** Navigation for the parent and teacher app. Shared by the phone tab bar and the tablet/desktop sidebar. */
export type NavKey =
  | "home"
  | "attendance"
  | "materials"
  | "notices"
  | "profile"
  | "results"
  | "events"
  | "alerts"
  | "students"
  | "marks";

export type NavItem = { key: NavKey; href: string; tab: boolean };

export function navFor(role: "teacher" | "parent"): NavItem[] {
  if (role === "teacher")
    return [
      { key: "home", href: "/teacher", tab: true },
      { key: "attendance", href: "/teacher/attendance", tab: true },
      { key: "students", href: "/teacher/students", tab: false },
      { key: "materials", href: "/teacher/materials", tab: true },
      { key: "notices", href: "/teacher/notices", tab: true },
      { key: "marks", href: "/teacher/marks", tab: false },
      { key: "events", href: "/teacher/events", tab: false },
      { key: "profile", href: "/teacher/profile", tab: true },
    ];
  return [
    { key: "home", href: "/parent", tab: true },
    { key: "attendance", href: "/parent/attendance", tab: true },
    { key: "materials", href: "/parent/materials", tab: true },
    { key: "notices", href: "/parent/notices", tab: true },
    { key: "results", href: "/parent/results", tab: false },
    { key: "events", href: "/parent/events", tab: false },
    { key: "alerts", href: "/parent/notifications", tab: false },
    { key: "profile", href: "/parent/profile", tab: true },
  ];
}

export function isActive(pathname: string, href: string, home: string) {
  return href === home ? pathname === home : pathname === href || pathname.startsWith(href + "/");
}
