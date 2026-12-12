import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { listEvents } from "@/lib/services/events";
import { getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { EventLists } from "@/components/events/event-views";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Events" };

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
  const [upcoming, past] = await Promise.all([listEvents(user, "upcoming"), listEvents(user, "past")]);
  return (
    <MobileShell user={user}>
      <SubHeader title={getT(L, "events")("title")} />
      <ScreenBody>
        <EventLists upcoming={upcoming} past={past} base="/teacher/events" locale={L} />
      </ScreenBody>
    </MobileShell>
  );
}
