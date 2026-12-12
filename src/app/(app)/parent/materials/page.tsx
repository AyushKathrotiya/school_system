import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { myChildren } from "@/lib/parent";
import { dueThisWeek, listMaterials, subjectSummary } from "@/lib/services/materials";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { SectionTitle } from "@/components/ui/card";
import { ChildTabs, Empty } from "@/components/ui/bits";
import { IconBook } from "@/components/ui/icons";
import { MaterialCards, MaterialItem } from "@/components/materials/material-bits";
import { ScreenSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";

export const metadata: Metadata = { title: "Study materials" };
type SP = Promise<{ child?: string; subject?: string }>;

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
  const t = getT(L, "materials");
  const tp = getT(L, "parent");
  const tc = getT(L, "common");
  const kids = await myChildren(user);
  const kid = kids.find((k) => k.id === sp.child) ?? kids[0];
  if (!kid)
    return (
      <MobileShell user={user}>
        <SubHeader title={t("title")} />
        <ScreenBody>
          <Empty>{tp("noChildren")}</Empty>
        </ScreenBody>
      </MobileShell>
    );
  const [due, subjects, items] = await Promise.all([
    dueThisWeek(user),
    subjectSummary(user, kid.classId),
    listMaterials(user, { classId: kid.classId, subjectId: isUuid(sp.subject) ? sp.subject : undefined, limit: 50 }),
  ]);
  const myDue = due.filter((d) => d.classId === kid.classId);
  const subject = subjects.find((s) => s.subjectId === sp.subject);
  const base = `/parent/materials?child=${kid.id}`;

  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} subtitle={`${kid.name} · ${tc("classLabel", { name: kid.className })}`} />
      <ScreenBody>
        <ChildTabs kids={kids} current={kid.id} hrefFor={(id) => `/parent/materials?child=${id}`} label={tc("child")} />

        {!subject && (
          <section>
            <SectionTitle>{tp("dueThisWeek")}</SectionTitle>
            {myDue.length === 0 ? (
              <Empty>{tp("nothingDue")}</Empty>
            ) : (
              <MaterialCards>
                {myDue.map((m) => (
                  <MaterialItem key={m.id} m={m} href={`/parent/materials/${m.id}`} locale={L} />
                ))}
              </MaterialCards>
            )}
          </section>
        )}

        <section>
          <SectionTitle>{t("subjects")}</SectionTitle>
          {subjects.length === 0 ? (
            <Empty icon={<IconBook className="h-8 w-8" />}>{t("empty")}</Empty>
          ) : (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              <li>
                <SubjectTile href={base} name={t("allSubjects")} count={subjects.reduce((a, s) => a + s.files, 0)} active={!subject} label={t("files", { count: subjects.reduce((a, s) => a + s.files, 0) })} />
              </li>
              {subjects.map((s) => (
                <li key={s.subjectId}>
                  <SubjectTile href={`${base}&subject=${s.subjectId}`} name={s.subject} count={s.files} active={subject?.subjectId === s.subjectId} label={t("files", { count: s.files })} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {items.length > 0 && (
          <section>
            <SectionTitle>{subject ? subject.subject : t("recent")}</SectionTitle>
            <MaterialCards>
              {items.map((m) => (
                <MaterialItem key={m.id} m={m} href={`/parent/materials/${m.id}`} locale={L} />
              ))}
            </MaterialCards>
          </section>
        )}
      </ScreenBody>
    </MobileShell>
  );
}

function SubjectTile({ href, name, label, active }: { href: string; name: string; count: number; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex h-full min-h-20 flex-col justify-between rounded-[var(--radius-card)] border-2 p-3.5 transition",
        active ? "border-primary bg-white shadow-[var(--shadow-card)]" : "border-transparent bg-white shadow-[var(--shadow-card)] hover:border-primary/30",
      )}
    >
      <span className="font-head text-[15px] font-bold leading-tight text-primary-dark">{name}</span>
      <span className="mt-2 text-xs text-muted">{label}</span>
    </Link>
  );
}
