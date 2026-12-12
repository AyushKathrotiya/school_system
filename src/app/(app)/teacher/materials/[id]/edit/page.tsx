import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getMaterial } from "@/lib/services/materials";
import { ServiceError } from "@/lib/services/common";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { MaterialForm } from "@/components/materials/material-form";
import { materialFormLabels } from "@/components/materials/labels";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Edit material" };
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
  const m = isUuid(id) ? await getMaterial(user, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  const ok = m && m.uploadedById === user.id;
  return (
    <MobileShell user={user} hideTabs>
      <SubHeader title={getT(L, "share")("editTitle")} back={{ href: m ? `/teacher/materials/${m.id}` : "/teacher/materials", label: getT(L, "common")("back") }} />
      <ScreenBody>
        {ok ? (
          <Card className="p-5 md:p-7">
            <MaterialForm labels={materialFormLabels(L)} classes={[]} subjects={[]} existing={m} />
          </Card>
        ) : (
          <Empty>{getT(L, "common")("notFound")}</Empty>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
