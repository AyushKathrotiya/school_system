import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { myTeaching } from "@/lib/teacher";
import { getT } from "@/lib/i18n";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { NoticeForm } from "@/components/notices/notice-form";
import { noticeFormLabels } from "@/components/notices/labels";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Send notice" };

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
  const { classes } = await myTeaching(user);
  return (
    <MobileShell user={user} hideTabs>
      <SubHeader title={getT(L, "post")("title")} back={{ href: "/teacher/notices", label: getT(L, "notices")("title") }} />
      <ScreenBody>
        {classes.length === 0 ? (
          <Empty>{getT(L, "students")("noClasses")}</Empty>
        ) : (
          <Card className="p-5 md:p-7">
            <NoticeForm labels={noticeFormLabels(L)} categories={["meeting", "exam", "event", "holiday", "circular"]} classes={classes} />
          </Card>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
