import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getStudent } from "@/lib/services/students";
import { studentAttendance } from "@/lib/services/reports";
import { formatDate, getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Avatar } from "@/components/ui/avatar";
import { Card, SectionTitle } from "@/components/ui/card";
import { Empty, Stat } from "@/components/ui/bits";
import { asHouse, HousePill } from "@/components/ui/house";
import { IconDownload, IconMessage, IconPhone } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Student" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: P }) {
  const user = await requireUser(["teacher"]);
  const { id } = await params;
  const L = user.preferredLanguage;
  const t = getT(L, "students");
  const tc = getT(L, "common");
  const tcal = getT(L, "calendar");
  const s = isUuid(id) ? await getStudent(user, id) : null;
  const back = { href: s ? `/teacher/students?class=${s.classId}` : "/teacher/students", label: t("title") };
  if (!s)
    return (
      <MobileShell user={user}>
        <SubHeader title={t("title")} back={back} />
        <ScreenBody>
          <Empty>{tc("notFound")}</Empty>
        </ScreenBody>
      </MobileShell>
    );
  const a = await studentAttendance(user, s.id);
  const h = asHouse(s.houseColor);

  return (
    <MobileShell user={user}>
      <SubHeader title={s.name} back={back} />
      <ScreenBody>
        <Card className="flex items-center gap-4">
          <Avatar name={s.name} house={h} size={64} />
          <div className="min-w-0">
            <p className="font-head text-xl font-bold text-primary-dark">{s.name}</p>
            <p className="text-sm text-muted">
              {tc("classLabel", { name: s.className })} · {tc("rollNo", { roll: s.rollNo })}
            </p>
            {h && <HousePill color={h} label={tc("house", { house: tc(`houses.${h}`) })} className="mt-1" />}
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-x-5 lg:grid-cols-2">
          <div className="min-w-0">
            <SectionTitle>{t("attendance")}</SectionTitle>
            <Card className="grid grid-cols-3 divide-x divide-line py-3">
              <Stat value={a.percent === null ? "—" : `${a.percent}%`} label={tcal("thisYear")} className="text-primary" />
              <Stat value={a.present} label={tcal("present")} className="text-success" />
              <Stat value={a.absent} label={tcal("absent")} className="text-danger" />
            </Card>
            {a.months.length > 0 && (
              <Card className="mt-3">
                <h3 className="text-sm font-semibold">{tcal("monthly")}</h3>
                <div className="mt-3 flex h-32 items-end gap-2" role="img" aria-label={tcal("monthly")}>
                  {a.months.map((m) => {
                    const total = m.present + m.absent;
                    const pct = total ? Math.round((m.present / total) * 100) : 0;
                    return (
                      <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                        <span className="text-[10px] font-semibold tabular-nums">{pct}%</span>
                        <span className="flex w-full max-w-8 flex-col justify-end overflow-hidden rounded-t-md bg-soft" style={{ height: "80px" }}>
                          <span className={pct >= 75 ? "bg-success" : "bg-danger"} style={{ height: `${pct}%` }} />
                        </span>
                        <span className="text-[10px] text-muted">{formatDate(`${m.month}-01`, L, { month: "short" })}</span>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
            <SectionTitle>{tcal("recentAbsences")}</SectionTitle>
            {a.absences.length === 0 ? (
              <Empty>{tcal("noAbsences")}</Empty>
            ) : (
              <Card className="divide-y divide-line p-0">
                {a.absences.slice(0, 10).map((x) => (
                  <div key={x.date} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span>{formatDate(x.date, L, { weekday: "short", day: "numeric", month: "short" })}</span>
                    <span className="flex gap-1.5">
                      <Pill tone={x.status === "absent" ? "danger" : "warn"}>{tc(`status.${x.status}`)}</Pill>
                      {x.reason && <Pill>{tc(`reasons.${x.reason}`)}</Pill>}
                    </span>
                  </div>
                ))}
              </Card>
            )}
            <a href={`/files/attendance/${s.id}`} target="_blank" rel="noopener" className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-btn)] bg-soft px-4 text-[15px] font-semibold text-primary hover:bg-line">
              <IconDownload className="h-5 w-5" /> {tcal("report")}
            </a>
          </div>

          <div className="min-w-0">
            <SectionTitle>{t("guardians")}</SectionTitle>
            <Card className="divide-y divide-line p-0">
              {s.guardians.map((g) => (
                <div key={g.userId} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={g.name} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{g.name}</p>
                    <p className="text-xs text-muted">
                      {t(`relations.${g.relation}`)} · {g.phone}
                    </p>
                  </div>
                  {g.phone && (
                    <span className="flex gap-1.5">
                      <a href={`https://wa.me/91${g.phone}`} target="_blank" rel="noopener noreferrer" aria-label={`${tc("whatsapp")} ${g.name}`} className="grid h-10 w-10 place-items-center rounded-xl bg-success-soft text-success">
                        <IconMessage className="h-5 w-5" />
                      </a>
                      <a href={`tel:+91${g.phone}`} aria-label={`${tc("call")} ${g.name}`} className="grid h-10 w-10 place-items-center rounded-xl bg-soft text-primary">
                        <IconPhone className="h-5 w-5" />
                      </a>
                    </span>
                  )}
                </div>
              ))}
            </Card>
            <SectionTitle>{t("details")}</SectionTitle>
            <Card>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Item k={t("admissionNo")} v={s.admissionNo} />
                <Item k={t("dob")} v={s.dob ? formatDate(s.dob, L, { day: "numeric", month: "short", year: "numeric" }) : "—"} />
                <Item k={t("blood")} v={s.bloodGroup ?? "—"} />
                <Item k={tc("house", { house: "" }).trim()} v={h ? tc(`houses.${h}`) : "—"} />
                <div className="col-span-2">
                  <Item k={t("address")} v={s.address ?? "—"} />
                </div>
              </dl>
            </Card>
          </div>
        </div>
      </ScreenBody>
    </MobileShell>
  );
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
