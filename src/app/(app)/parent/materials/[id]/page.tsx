import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getMaterial } from "@/lib/services/materials";
import { ServiceError } from "@/lib/services/common";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { MaterialDetail } from "@/components/materials/material-bits";
import { Empty } from "@/components/ui/bits";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Study material" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: P }) {
  const user = await requireUser(["parent"]);
  const { id } = await params;
  const L = user.preferredLanguage;
  const t = getT(L, "materials");
  const m = isUuid(id) ? await getMaterial(user, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  return (
    <MobileShell user={user}>
      <SubHeader title={m ? m.subject : t("title")} back={{ href: "/parent/materials", label: t("title") }} />
      <ScreenBody>{m ? <MaterialDetail m={m} locale={L} /> : <Empty>{getT(L, "common")("notFound")}</Empty>}</ScreenBody>
    </MobileShell>
  );
}
