import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { listStudents } from "@/lib/services/students";
import { myTeaching } from "@/lib/teacher";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { ChipLinks, Empty } from "@/components/ui/bits";
import { asHouse, HousePill } from "@/components/ui/house";
import { IconChevronRight, IconSearch, IconUsers } from "@/components/ui/icons";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "My students" };
type SP = Promise<{ class?: string; house?: string; q?: string }>;
const HOUSES = ["red", "blue", "green", "yellow"] as const;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SP }) {
  const user = await requireUser(["teacher"]);
  const sp = await searchParams;
  const L = user.preferredLanguage;
  const t = getT(L, "students");
  const tc = getT(L, "common");
  const { classes } = await myTeaching(user);
  const cls = classes.find((c) => c.id === sp.class) ?? classes.find((c) => c.isClassTeacher) ?? classes[0];
  if (!cls)
    return (
      <MobileShell user={user}>
        <SubHeader title={t("title")} />
        <ScreenBody>
          <Empty>{t("noClasses")}</Empty>
        </ScreenBody>
      </MobileShell>
    );
  const house = HOUSES.find((h) => h === sp.house);
  const q = (sp.q ?? "").slice(0, 60);
  const all = await listStudents(user, { classId: isUuid(cls.id) ? cls.id : undefined, q });
  const list = house ? all.filter((s) => s.houseColor === house) : all;
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ class: cls.id, house, q: q || undefined, ...o })) if (v) p.set(k, v);
    return `/teacher/students?${p}`;
  };

  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} subtitle={`${tc("classLabel", { name: cls.name })} · ${t("count", { count: list.length })}`} />
      <ScreenBody>
        {classes.length > 1 && <ChipLinks label={getT(L, "share")("class")} items={classes.map((c) => ({ href: `/teacher/students?class=${c.id}`, label: c.name, active: c.id === cls.id }))} />}
        <form action="/teacher/students" className="relative">
          <input type="hidden" name="class" value={cls.id} />
          {house && <input type="hidden" name="house" value={house} />}
          <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <input
            name="q"
            defaultValue={q}
            type="search"
            aria-label={tc("search")}
            placeholder={t("searchHint")}
            className="h-12 w-full rounded-xl border border-line bg-white pl-11 pr-3.5 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
          />
        </form>
        <ChipLinks
          label={tc("house", { house: "" })}
          items={[{ href: qs({ house: undefined }), label: t("allHouses"), active: !house }, ...HOUSES.map((h) => ({ href: qs({ house: h }), label: tc(`houses.${h}`), active: house === h }))]}
        />
        {list.length === 0 ? (
          <Empty icon={<IconUsers className="h-8 w-8" />}>{t("none")}</Empty>
        ) : (
          <Card className="divide-y divide-line p-0 md:grid md:grid-cols-2 md:divide-y-0 md:gap-px md:bg-line md:overflow-hidden">
            {list.map((s) => {
              const h = asHouse(s.houseColor);
              return (
                <Link key={s.id} href={`/teacher/students/${s.id}`} className="flex items-center gap-3 bg-white px-4 py-3 hover:bg-tint">
                  <span className="w-7 text-right text-sm font-medium tabular-nums text-muted">{s.rollNo}</span>
                  <Avatar name={s.name} house={h} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                    {h && <HousePill color={h} label={tc(`houses.${h}`)} className="mt-0.5" />}
                  </span>
                  <IconChevronRight className="h-4 w-4 text-muted" />
                </Link>
              );
            })}
          </Card>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
