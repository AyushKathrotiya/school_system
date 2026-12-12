import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getParentHome } from "@/lib/parent";
import { dueThisWeek } from "@/lib/services/materials";
import { listNotices } from "@/lib/services/notices";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { env } from "@/lib/env";
import { MobileShell, ScreenHeader } from "@/components/shell/mobile-shell";
import { Avatar } from "@/components/ui/avatar";
import { Card, SectionTitle } from "@/components/ui/card";
import { asHouse, HousePill } from "@/components/ui/house";
import { IconAward, IconBell, IconBook, IconCalendar, IconCheck, IconImage, IconMegaphone } from "@/components/ui/icons";
import { Empty, IconChip } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";
import { EnablePushCard } from "@/components/profile/push";

export const metadata: Metadata = { title: "Parent" };

export default function ParentHomePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ParentHome />
    </Suspense>
  );
}

async function ParentHome() {
  const user = await requireUser(["parent"]);
  const L = user.preferredLanguage;
  const [data, due, notices] = await Promise.all([getParentHome(user), dueThisWeek(user), listNotices(user, L, { limit: 3 })]);
  const t = getT(L, "parent");
  const tc = getT(L, "common");
  const tn = getT(L, "notices");

  return (
    <MobileShell user={user}>
      <ScreenHeader>
        <p className="text-sm text-white/80">{t("greeting")}</p>
        <h1 className="text-2xl font-bold md:text-3xl">{user.name}</h1>
        <p className="mt-0.5 text-sm text-white/80">{t("childrenCount", { count: data.children.length })}</p>
      </ScreenHeader>

      <div className="-mt-12 space-y-3 px-4 md:px-10">
        {data.children.length === 0 && <Card className="text-sm text-muted">{t("noChildren")}</Card>}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {data.children.map((c) => {
            const house = asHouse(c.house);
            const s = c.today?.status;
            const tone =
              s === "present" ? "bg-success-soft text-success" : s === "absent" ? "bg-danger-soft text-danger" : s ? "bg-warn-soft text-warn-ink" : "bg-soft text-muted";
            const label = !c.today
              ? t("notMarked")
              : s === "present"
                ? t("presentToday", { time: formatTime(c.today.at, L) })
                : s === "absent"
                  ? t("absentToday", { time: formatTime(c.today.at, L) })
                  : s === "late"
                    ? t("lateToday", { time: formatTime(c.today.at, L) })
                    : t("leaveToday");
            return (
              <Link key={c.id} href={`/parent/attendance?child=${c.id}`} className="block rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-card)] transition hover:shadow-md">
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} house={house} size={46} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold">{c.name}</p>
                    <p className="text-xs text-muted">
                      {tc("classLabel", { name: c.className })} · {tc("rollNo", { roll: c.rollNo })}
                    </p>
                    {house && <HousePill color={house} label={tc(`houses.${house}`)} className="mt-1" />}
                  </div>
                  {c.yearPct !== null && (
                    <div className="text-right">
                      <p className="text-xl font-bold text-primary">{c.yearPct}%</p>
                      <p className="text-[11px] text-muted">{t("thisYear")}</p>
                    </div>
                  )}
                </div>
                <p className={cn("mt-3 flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium", tone)}>
                  {s === "present" && <IconCheck className="h-4 w-4" />}
                  {label}
                </p>
              </Link>
            );
          })}
        </div>

        <nav className="grid grid-cols-4 gap-2 pt-1">
          <Quick href="/parent/attendance" icon={<IconCalendar className="h-5 w-5" />} label={t("quick.calendar")} />
          <Quick href="/parent/materials" icon={<IconBook className="h-5 w-5" />} label={t("quick.homework")} />
          <Quick href="/parent/results" icon={<IconAward className="h-5 w-5" />} label={t("quick.results")} />
          <Quick href="/parent/events" icon={<IconImage className="h-5 w-5" />} label={t("quick.events")} />
        </nav>

        <EnablePushCard
          vapidPublicKey={env.VAPID_PUBLIC_KEY}
          labels={{ title: t("enablePushTitle"), body: t("enablePushBody"), button: t("enablePushButton") }}
        />

        <div className="grid grid-cols-1 gap-x-5 lg:grid-cols-2">
          <section className="min-w-0">
            <SectionTitle
              action={
                <Link href="/parent/materials" className="text-sm font-medium text-accent">
                  {t("seeAll")}
                </Link>
              }
            >
              {t("dueThisWeek")}
            </SectionTitle>
            {due.length === 0 ? (
              <Empty>{t("nothingDue")}</Empty>
            ) : (
              <Card className="divide-y divide-line p-0">
                {due.slice(0, 4).map((m) => (
                  <Link key={m.id} href={`/parent/materials/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
                    <IconChip>
                      <IconBook className="h-5 w-5" />
                    </IconChip>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{m.title}</span>
                      <span className="block text-xs text-muted">
                        {m.subject} · {m.children.join(", ")}
                      </span>
                    </span>
                    <Pill tone="warn">{t("dueOn", { date: formatDate(m.dueDate!, L, { weekday: "short", day: "numeric" }) })}</Pill>
                  </Link>
                ))}
              </Card>
            )}
          </section>

          <section className="min-w-0">
            <SectionTitle
              action={
                <Link href="/parent/notices" className="text-sm font-medium text-accent">
                  {t("seeAll")}
                </Link>
              }
            >
              {t("latestNotices")}
            </SectionTitle>
            {notices.length === 0 ? (
              <Empty>{tn("empty")}</Empty>
            ) : (
              <Card className="divide-y divide-line p-0">
                {notices.map((n) => (
                  <Link key={n.id} href={`/parent/notices/${n.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
                    <IconChip>
                      <IconMegaphone className="h-5 w-5" />
                    </IconChip>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{n.title}</span>
                      <span className="block text-xs text-muted">
                        {tn(`categories.${n.category}`)} · {formatDate(n.publishAt ?? n.createdAt, L)}
                      </span>
                    </span>
                    {!n.read && <span className="h-2.5 w-2.5 rounded-full bg-gold-line" aria-label={tn("new")} />}
                  </Link>
                ))}
              </Card>
            )}
          </section>
        </div>

        <SectionTitle
          action={
            <Link href="/parent/notifications" className="text-sm font-medium text-accent">
              {t("seeAll")}
            </Link>
          }
        >
          {t("todayAtSchool")}
        </SectionTitle>
        <Card className="divide-y divide-line p-0">
          {data.recent.length === 0 && <p className="p-4 text-sm text-muted">{t("noAlerts")}</p>}
          {data.recent.map((n) => (
            <div key={n.id} className="flex gap-3 px-4 py-3">
              <IconBell className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{n.title}</p>
                <p className="text-xs text-muted">{n.body}</p>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </MobileShell>
  );
}

function Quick({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link href={href} className="flex flex-col items-center gap-1.5 rounded-[var(--radius-card)] bg-white px-1 py-3 text-center shadow-[var(--shadow-card)] hover:shadow-md">
      <IconChip className="h-9 w-9">{icon}</IconChip>
      <span className="text-[11px] font-semibold leading-tight text-ink md:text-xs">{label}</span>
    </Link>
  );
}
