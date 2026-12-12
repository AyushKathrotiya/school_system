import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getNotice, markNoticeRead } from "@/lib/services/notices";
import { ServiceError } from "@/lib/services/common";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { NoticeDetail } from "@/components/notices/notice-list";
import { Empty } from "@/components/ui/bits";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Notice" };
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
  const back = { href: "/parent/notices", label: getT(L, "notices")("title") };
  const n = isUuid(id) ? await getNotice(user, id, L).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  if (n && !n.read) await markNoticeRead(user, n.id);
  return (
    <MobileShell user={user}>
      <SubHeader title={n ? getT(L, "notices")(`categories.${n.category}`) : getT(L, "notices")("title")} back={back} />
      <ScreenBody>{n ? <NoticeDetail n={n} locale={L} /> : <Empty>{getT(L, "common")("notFound")}</Empty>}</ScreenBody>
    </MobileShell>
  );
}
