import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getSessionSummary } from "@/lib/attendance";
import { formatDate, getT } from "@/lib/i18n";
import { MobileShell } from "@/components/shell/mobile-shell";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { asHouse } from "@/components/ui/house";
import { IconBell, IconCheck, IconSave } from "@/components/ui/icons";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { ReasonSelect } from "@/components/attendance/reason-select";

export const metadata: Metadata = { title: "Attendance saved" };

export default function SavedPage(props: PageProps<"/teacher/attendance/[classId]/saved">) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const sessionId = typeof sp.s === "string" ? sp.s : "";
  const updated = sp.u === "1";
  const user = await requireUser(["teacher", "admin", "principal"]);
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const s = await getSessionSummary(user, sessionId);
  if (!s) notFound();

  const L = user.preferredLanguage;
  const t = getT(L, "saved");
  const tc = getT(L, "common");
  const date = formatDate(s.date, L, { day: "numeric", month: "short" });
  const reasonLabels = {
    none: tc("reasons.none"),
    sick: tc("reasons.sick"),
    informed: tc("reasons.informed"),
    not_informed: tc("reasons.not_informed"),
  };
  const pct = s.total ? Math.round((s.present / s.total) * 100) : 0;

  return (
    <MobileShell user={user} hideTabs>
      <div className="px-5 pb-10 pt-12">
        <div className="flex flex-col items-center text-center">
          <span className="animate-pop flex h-20 w-20 items-center justify-center rounded-full bg-success-soft text-success">
            <IconCheck className="h-10 w-10" />
          </span>
          <h1 className="mt-4 font-head text-2xl font-bold text-primary-dark">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted">
            {updated || !s.durationSeconds
              ? t("subtitleUpdated", { name: s.className, date })
              : t("subtitle", { name: s.className, date, seconds: s.durationSeconds })}
          </p>
        </div>

        <Card className="mt-6">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-muted">{t("presentBar")}</span>
            <span className="text-xl font-bold text-success">
              {s.present} / {s.total}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-soft">
            <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </div>
        </Card>

        <Card className="mt-3">
          <p className="mb-2 text-sm font-medium text-muted">
            {t("absentToday")}
            {s.absentees.length > 0 && <span className="font-normal"> · {t("reasonHint")}</span>}
          </p>
          {s.absentees.length === 0 && <p className="text-sm">{t("nobodyAbsent")}</p>}
          <ul className="space-y-2">
            {s.absentees.map((a) => {
              const house = asHouse(a.house);
              return (
                <li key={a.id} className="flex items-center gap-3">
                  <Avatar name={a.name} house={house} size={34} />
                  <span>
                    <span className="block text-sm font-semibold">{a.name}</span>
                    <span className="block text-xs text-muted">
                      {tc("rollNo", { roll: a.rollNo })}
                      {house && ` · ${tc("house", { house: tc(`houses.${house}`) })}`}
                    </span>
                  </span>
                  <ReasonSelect sessionId={s.id} studentId={a.id} value={a.reason} labels={reasonLabels} />
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="mt-3 flex items-start gap-3 rounded-[var(--radius-card)] bg-warn-soft p-4 text-sm text-warn-ink">
          <IconBell className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{s.notifyMode === "all" ? t("notifiedAll") : t("notifiedAbsent")}</p>
        </div>
        <div className="mt-3 flex items-start gap-3 rounded-[var(--radius-card)] bg-white p-4 text-sm shadow-[var(--shadow-card)]">
          <IconSave className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <p>
            {t("records")} <strong>{t("noRegister")}</strong>
          </p>
        </div>

        <div className="mt-6 space-y-2">
          <ButtonLink href="/teacher" className="w-full">
            {t("backHome")}
          </ButtonLink>
          <ButtonLink href={`/teacher/attendance/${s.classId}`} variant="ghost" className="w-full">
            {t("edit")}
          </ButtonLink>
        </div>
      </div>
    </MobileShell>
  );
}
