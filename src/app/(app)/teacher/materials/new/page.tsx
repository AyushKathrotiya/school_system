import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { myTeaching } from "@/lib/teacher";
import { getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { MaterialForm } from "@/components/materials/material-form";
import { materialFormLabels } from "@/components/materials/labels";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Share material" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const user = await requireUser(["teacher"]);
  const L = user.preferredLanguage;
  const { classes, subjects } = await myTeaching(user);
  return (
    <MobileShell user={user} hideTabs>
      <SubHeader title={getT(L, "share")("title")} back={{ href: "/teacher/materials", label: getT(L, "materials")("title") }} />
      <ScreenBody>
        {classes.length === 0 ? (
          <Empty>{getT(L, "students")("noClasses")}</Empty>
        ) : (
          <Card className="p-5 md:p-7">
            <MaterialForm labels={materialFormLabels(L)} classes={classes} subjects={subjects} />
          </Card>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
