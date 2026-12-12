import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getEvent } from "@/lib/services/events";
import { ServiceError } from "@/lib/services/common";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { EventDetail } from "@/components/events/event-views";
import { Empty } from "@/components/ui/bits";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Event" };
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
  const t = getT(L, "events");
  const e = isUuid(id) ? await getEvent(user, id).catch((err) => (err instanceof ServiceError ? null : Promise.reject(err))) : null;
  return (
    <MobileShell user={user}>
      <SubHeader title={t("title")} back={{ href: "/teacher/events", label: t("title") }} />
      <ScreenBody>{e ? <EventDetail e={e} locale={L} /> : <Empty>{getT(L, "common")("notFound")}</Empty>}</ScreenBody>
    </MobileShell>
  );
}
