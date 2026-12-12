import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { listMaterials } from "@/lib/services/materials";
import { myTeaching } from "@/lib/teacher";
import { getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { ButtonLink } from "@/components/ui/button";
import { ChipLinks, Empty } from "@/components/ui/bits";
import { IconBook, IconPlus } from "@/components/ui/icons";
import { MaterialCards, MaterialItem } from "@/components/materials/material-bits";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Study materials" };
type SP = Promise<{ class?: string }>;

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
  const t = getT(L, "materials");
  const ts = getT(L, "share");
  const tc = getT(L, "common");
  const { classes } = await myTeaching(user);
  const cls = classes.find((c) => c.id === sp.class);
  const items = (await listMaterials(user, { classId: cls?.id, limit: 100 })).filter((m) => classes.some((c) => c.id === m.classId));
  const mine = items.filter((m) => m.uploadedById === user.id);
  const others = items.filter((m) => m.uploadedById !== user.id);

  return (
    <MobileShell user={user}>
      <SubHeader
        title={t("title")}
        action={
          <ButtonLink href="/teacher/materials/new" className="min-h-11 px-4 text-sm">
            <IconPlus className="h-4 w-4" /> {ts("title")}
          </ButtonLink>
        }
      />
      <ScreenBody>
        {classes.length > 1 && (
          <ChipLinks
            label={ts("class")}
            items={[{ href: "/teacher/materials", label: tc("all"), active: !cls }, ...classes.map((c) => ({ href: `/teacher/materials?class=${c.id}`, label: c.name, active: cls?.id === c.id }))]}
          />
        )}
        <section>
          <h2 className="mb-2 px-1 font-head text-[17px] font-bold">{ts("mine")}</h2>
          {mine.length === 0 ? (
            <Empty icon={<IconBook className="h-8 w-8" />}>{ts("empty")}</Empty>
          ) : (
            <MaterialCards>
              {mine.map((m) => (
                <MaterialItem key={m.id} m={m} href={`/teacher/materials/${m.id}`} locale={L} showClass />
              ))}
            </MaterialCards>
          )}
        </section>
        {others.length > 0 && (
          <section>
            <h2 className="mb-2 mt-2 px-1 font-head text-[17px] font-bold">{t("recent")}</h2>
            <MaterialCards>
              {others.map((m) => (
                <MaterialItem key={m.id} m={m} href={`/teacher/materials/${m.id}`} locale={L} showClass />
              ))}
            </MaterialCards>
          </section>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
