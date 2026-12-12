import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { attendanceMonth, myChildren } from "@/lib/parent";
import { studentAttendance } from "@/lib/services/reports";
import { formatDate, getT } from "@/lib/i18n";
import { todayIST } from "@/lib/dates";
import { isMonth, monthGrid, shiftMonth } from "@/lib/month";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card, SectionTitle } from "@/components/ui/card";
import { ChildTabs, Empty, Stat } from "@/components/ui/bits";
import { IconChevronLeft, IconChevronRight, IconDownload } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";

export const metadata: Metadata = { title: "Attendance" };

type SP = Promise<{ child?: string; month?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SP }) {
  const user = await requireUser(["parent"]);
  const sp = await searchParams;
  const L = user.preferredLanguage;
  const t = getT(L, "calendar");
  const tc = getT(L, "common");
  const kids = await myChildren(user);
  const kid = kids.find((k) => k.id === sp.child) ?? kids[0];
  const today = todayIST();
  const month = isMonth(sp.month) ? sp.month : today.slice(0, 7);

  if (!kid)
    return (
      <MobileShell user={user}>
        <SubHeader title={t("title")} />
        <ScreenBody>
          <Empty>{getT(L, "parent")("noChildren")}</Empty>
        </ScreenBody>
      </MobileShell>
    );

  const [mon, year] = await Promise.all([attendanceMonth(user, kid.id, month), studentAttendance(user, kid.id)]);
  const byDate = new Map(mon.days.map((d) => [d.date, d]));
  const hol = new Map(mon.holidays.map((h) => [h.date, h.name]));
  const mPresent = mon.days.filter((d) => d.status === "present" || d.status === "late").length;
  const mAbsent = mon.days.length - mPresent;
  const href = (m: string) => `/parent/attendance?child=${kid.id}&month=${m}`;
  const weekdays = tc("weekdaysShort").split(",");
  const monthLabel = formatDate(`${month}-01`, L, { month: "long", year: "numeric" });
  const maxMonth = Math.max(1, ...year.months.map((m) => m.present + m.absent));

  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} subtitle={`${kid.name} · ${tc("classLabel", { name: kid.className })}`} />
      <ScreenBody>
        <ChildTabs kids={kids} current={kid.id} hrefFor={(id) => `/parent/attendance?child=${id}&month=${month}`} label={tc("child")} />

        <Card className="grid grid-cols-3 divide-x divide-line py-3">
          <Stat value={year.percent === null ? "—" : `${year.percent}%`} label={t("thisYear")} className="text-primary" />
          <Stat value={year.present} label={t("present")} className="text-success" />
          <Stat value={year.absent} label={t("absent")} className="text-danger" />
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <Card className="p-3 sm:p-4">
            <div className="flex items-center justify-between">
              <Link href={href(shiftMonth(month, -1))} scroll={false} aria-label={tc("prevMonth")} className="grid h-10 w-10 place-items-center rounded-xl text-primary hover:bg-soft">
                <IconChevronLeft className="h-5 w-5" />
              </Link>
              <h2 className="font-head text-lg font-bold text-primary-dark">{monthLabel}</h2>
              <Link
                href={href(shiftMonth(month, 1))}
                scroll={false}
                aria-label={tc("nextMonth")}
                aria-disabled={month >= today.slice(0, 7)}
                className={cn("grid h-10 w-10 place-items-center rounded-xl text-primary hover:bg-soft", month >= today.slice(0, 7) && "pointer-events-none opacity-30")}
              >
                <IconChevronRight className="h-5 w-5" />
              </Link>
            </div>
            <table className="mt-2 w-full table-fixed border-separate border-spacing-1 text-center">
              <thead>
                <tr>
                  {weekdays.map((w) => (
                    <th key={w} scope="col" className="pb-1 text-[11px] font-medium text-muted">
                      {w}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthGrid(month).map((week, i) => (
                  <tr key={i}>
                    {week.map((d, j) => {
                      if (!d) return <td key={j} />;
                      const rec = byDate.get(d);
                      const h = hol.get(d);
                      const sunday = j === 6;
                      const cls = rec
                        ? rec.status === "present" || rec.status === "late"
                          ? "bg-success text-white"
                          : "bg-danger text-white"
                        : h
                          ? "bg-gold/40 text-warn-ink"
                          : sunday
                            ? "text-muted/60"
                            : "text-ink";
                      const title = rec ? tc(`status.${rec.status}`) : h ? `${t("holiday")}: ${h}` : undefined;
                      return (
                        <td key={j}>
                          <span
                            title={title}
                            className={cn("mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-lg text-sm font-medium tabular-nums", cls, d === today && "ring-2 ring-primary ring-offset-1")}
                          >
                            {Number(d.slice(8))}
                            {title && <span className="sr-only"> {title}</span>}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-1 pt-3 text-xs text-muted">
              <Legend className="bg-success" label={`${t("present")} · ${mPresent}`} />
              <Legend className="bg-danger" label={`${t("absent")} · ${mAbsent}`} />
              <Legend className="bg-gold/40" label={t("holiday")} />
            </div>
          </Card>

          <div>
            <Card>
              <h2 className="font-head text-[17px] font-bold">{t("monthly")}</h2>
              {year.months.length === 0 ? (
                <p className="mt-2 text-sm text-muted">—</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {year.months.map((m) => {
                    const total = m.present + m.absent;
                    const pct = total ? Math.round((m.present / total) * 100) : 0;
                    return (
                      <li key={m.month}>
                        <Link href={href(m.month)} scroll={false} className="grid grid-cols-[3.2rem_1fr_2.6rem] items-center gap-2 text-sm">
                          <span className="text-muted">{formatDate(`${m.month}-01`, L, { month: "short" })}</span>
                          <span className="flex h-3 overflow-hidden rounded-full bg-soft" style={{ width: `${Math.max(18, (total / maxMonth) * 100)}%` }}>
                            <span className="bg-success" style={{ width: `${pct}%` }} />
                            <span className="bg-danger" style={{ width: `${100 - pct}%` }} />
                          </span>
                          <span className="text-right font-semibold tabular-nums">{pct}%</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <SectionTitle>{t("recentAbsences")}</SectionTitle>
            {year.absences.length === 0 ? (
              <Empty>{t("noAbsences")}</Empty>
            ) : (
              <Card className="divide-y divide-line p-0">
                {year.absences.slice(0, 8).map((a) => (
                  <div key={a.date} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span>{formatDate(a.date, L, { weekday: "short", day: "numeric", month: "short" })}</span>
                    <span className="flex gap-1.5">
                      <Pill tone={a.status === "absent" ? "danger" : "warn"}>{tc(`status.${a.status}`)}</Pill>
                      {a.reason && <Pill>{tc(`reasons.${a.reason}`)}</Pill>}
                    </span>
                  </div>
                ))}
              </Card>
            )}

            <a
              href={`/files/attendance/${kid.id}`}
              target="_blank"
              rel="noopener"
              className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-btn)] bg-soft px-4 text-[15px] font-semibold text-primary hover:bg-line"
            >
              <IconDownload className="h-5 w-5" /> {t("report")}
            </a>
          </div>
        </div>
      </ScreenBody>
    </MobileShell>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-3 w-3 rounded", className)} />
      {label}
    </span>
  );
}
