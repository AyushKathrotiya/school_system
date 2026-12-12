import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getNoticeForEdit } from "@/lib/services/notices";
import { ServiceError } from "@/lib/services/common";
import { myTeaching } from "@/lib/teacher";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { NoticeForm } from "@/components/notices/notice-form";
import { noticeFormLabels } from "@/components/notices/labels";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Edit notice" };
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
  const n = isUuid(id) ? await getNoticeForEdit(user, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  const { classes } = await myTeaching(user);
  return (
    <MobileShell user={user} hideTabs>
      <SubHeader title={getT(L, "post")("editTitle")} back={{ href: n ? `/teacher/notices/${n.id}` : "/teacher/notices", label: getT(L, "common")("back") }} />
      <ScreenBody>
        {n && n.createdBy === user.id ? (
          <Card className="p-5 md:p-7">
            <NoticeForm labels={noticeFormLabels(L)} categories={["meeting", "exam", "event", "holiday", "circular"]} classes={classes} existing={n} />
          </Card>
        ) : (
          <Empty>{getT(L, "common")("notFound")}</Empty>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
