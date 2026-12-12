import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { dashboard } from "@/lib/services/reports";
import { formatDate, formatTime } from "@/lib/i18n";
import { hourIST } from "@/lib/dates";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { LiveRefresh } from "@/components/office/live-refresh";
import { NudgeForm } from "@/components/office/nudge-form";
import { Card } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { asHouse, houseBg } from "@/components/ui/house";
import { IconAward, IconDownload, IconImage, IconMegaphone, IconSearch } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";

export const metadata: Metadata = { title: "Office dashboard" };

export default function AdminPage() {
  return (
    <OfficePage>
      <Content />
    </OfficePage>
  );
}

async function Content() {
  const user = await requireUser(["admin", "principal"]);
  const d = await dashboard(user);
  const k = d.kpis;
  const h = hourIST();
  const pending = d.classes.filter((c) => !c.markedAt);
  const notified = k.absent;
  return (
    <>
      <OfficeHeader
        title={`Good ${h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"}, ${user.name.split(" ")[0]}`}
        subtitle={formatDate(d.date, "en", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        actions={<LiveRefresh />}
      />

      <form action="/admin/search" className="relative mb-5 max-w-xl">
        <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input name="q" type="search" aria-label="Search" placeholder="Search a student, class or teacher" className="plain h-11 w-full rounded-xl border border-line bg-white pl-11 pr-3 text-[15px] outline-none focus:border-accent focus:ring-2 focus:ring-accent/20" />
      </form>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="Students present" tone="text-success" value={k.present} of={k.students} foot={k.presentPercent !== null ? `${k.presentPercent}% of those marked` : "No class marked yet"} />
        <Kpi label="Absent today" tone="text-danger" value={k.absent} foot={notified ? "Parents were notified" : "Nobody absent so far"} />
        <Kpi label="Classes marked" tone="text-primary" value={k.classesMarked} of={k.classes} foot={k.lastMarkedAt ? `Last at ${formatTime(k.lastMarkedAt, "en")}` : "Waiting for teachers"} />
        <Kpi
          label="Teachers present"
          tone="text-primary-dark"
          value={k.teachersMarked ? k.teachersPresent : "—"}
          of={k.teachersMarked ? k.teachers : undefined}
          foot={k.teachersMarked ? `${k.teachersMarked} of ${k.teachers} marked` : <Link href="/admin/staff">Mark staff attendance</Link>}
        />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="!m-0">Class-wise attendance today</h2>
              <p className="text-xs text-muted">{pending.length ? `${pending.length} ${pending.length === 1 ? "class has" : "classes have"} not marked yet` : "Every class has marked attendance"}</p>
            </div>
            <NudgeForm classIds={pending.map((c) => c.classId)} label="Remind teachers" />
          </div>
          <ul className="divide-y divide-line">
            {d.classes.map((c) => {
              const pct = c.total && c.markedAt ? Math.round((c.present / c.total) * 100) : 0;
              return (
                <li key={c.classId}>
                  <Link href={`/admin/attendance?classId=${c.classId}&date=${d.date}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 px-5 py-2.5 hover:bg-tint sm:grid-cols-[4.5rem_minmax(0,1fr)_4.5rem_8.5rem]">
                    <span className="font-semibold">{c.name}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-soft">
                      <span className={cn("block h-full rounded-full", pct >= 90 ? "bg-success" : pct >= 75 ? "bg-gold-line" : "bg-danger")} style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-right text-sm tabular-nums text-muted">{c.markedAt ? `${c.present}/${c.total}` : `—/${c.total}`}</span>
                    <span className="hidden justify-end sm:flex">
                      {c.markedAt ? <Pill tone="success">Marked {formatTime(c.markedAt, "en")}</Pill> : <Pill tone="warn">Pending</Pill>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="!mt-0">House-wise today</h2>
            {d.houses.length === 0 ? (
              <p className="text-sm text-muted">Shows once classes are marked.</p>
            ) : (
              <ul className="space-y-3">
                {d.houses.map((x) => {
                  const total = x.present + x.absent;
                  const pct = total ? Math.round((x.present / total) * 100) : 0;
                  const hc = asHouse(x.color);
                  return (
                    <li key={x.houseId} className="text-sm">
                      <div className="mb-1 flex justify-between">
                        <span className="font-medium">{x.name}</span>
                        <span className="tabular-nums text-muted">{pct}%</span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-soft">
                        <div className={cn("h-full rounded-full", hc ? houseBg[hc] : "bg-primary")} style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-0">
            <div className="px-5 pt-4">
              <h2 className="!m-0">Absent 3+ days this month</h2>
              <p className="text-xs text-muted">Consider calling these families.</p>
            </div>
            {d.chronicAbsentees.length === 0 ? (
              <p className="px-5 pb-4 pt-2 text-sm text-muted">No one so far.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {d.chronicAbsentees.slice(0, 8).map((s) => (
                  <li key={s.studentId}>
                    <Link href={`/admin/students/${s.studentId}`} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-tint">
                      <span className="min-w-0 truncate">
                        <b>
                          {s.firstName} {s.lastName}
                        </b>{" "}
                        <span className="text-muted">· {s.className}</span>
                      </span>
                      <Pill tone="danger">{s.absences} days</Pill>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="!mt-0">Quick actions</h2>
            <div className="grid grid-cols-2 gap-2">
              <Quick href="/admin/notices/new" icon={<IconMegaphone className="h-5 w-5" />} label="Send a notice" />
              <Quick href="/admin/events" icon={<IconImage className="h-5 w-5" />} label="Event photos" />
              <Quick href="/admin/results" icon={<IconAward className="h-5 w-5" />} label="Results" />
              <Quick href={`/files/daily/all?date=${d.date}`} icon={<IconDownload className="h-5 w-5" />} label="Today's report" external />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, of, foot, tone }: { label: string; value: number | string; of?: number; foot: React.ReactNode; tone: string }) {
  return (
    <Card className="flex flex-col">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className={cn("mt-1 text-3xl font-bold tabular-nums", tone)}>
        {value}
        {of !== undefined && <span className="text-base font-medium text-muted"> / {of}</span>}
      </p>
      <p className="mt-auto pt-1 text-xs text-muted">{foot}</p>
    </Card>
  );
}

function Quick({ href, icon, label, external }: { href: string; icon: React.ReactNode; label: string; external?: boolean }) {
  const cls = "flex min-h-16 flex-col justify-between gap-1 rounded-xl bg-tint p-3 text-sm font-semibold text-ink no-underline hover:bg-soft";
  return external ? (
    <a href={href} target="_blank" rel="noopener" className={cls}>
      <span className="text-primary">{icon}</span>
      {label}
    </a>
  ) : (
    <Link href={href} className={cls}>
      <span className="text-primary">{icon}</span>
      {label}
    </Link>
  );
}
