import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getNotice } from "@/lib/services/notices";
import { ServiceError } from "@/lib/services/common";
import { myTeaching } from "@/lib/teacher";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { noticeStateAction } from "@/app/actions/content";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { NoticeDetail } from "@/components/notices/notice-list";
import { ConfirmAction } from "@/components/forms/delete-button";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { IconEdit } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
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
  const user = await requireUser(["teacher"]);
  const { id } = await params;
  const L = user.preferredLanguage;
  const tn = getT(L, "notices");
  const tp = getT(L, "post");
  const tc = getT(L, "common");
  const n = isUuid(id) ? await getNotice(user, id, L).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  const { classes } = await myTeaching(user);
  const mine = n?.createdBy === user.id;
  const target = n ? (n.targetClassIds.length ? n.targetClassIds.map((c) => classes.find((x) => x.id === c)?.name ?? "…").join(", ") : tp("everyone")) : "";
  return (
    <MobileShell user={user}>
      <SubHeader title={n ? tn(`categories.${n.category}`) : tn("title")} back={{ href: "/teacher/notices", label: tn("title") }} />
      <ScreenBody>
        {n ? (
          <>
            {mine && (
              <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                {!n.publishAt && <Pill tone="warn">{tp("draft")}</Pill>}
                <span>
                  <span className="text-muted">{tp("sentTo")}: </span>
                  <b>{target}</b>
                </span>
                {n.publishAt && n.readCount !== null && <span className="text-muted">{tp("readBy", { count: n.readCount })}</span>}
              </Card>
            )}
            <NoticeDetail n={n} locale={L} />
            {mine && (
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/teacher/notices/${n.id}/edit`} variant="secondary" className="min-h-11 text-sm">
                  <IconEdit className="h-4 w-4" /> {tc("edit")}
                </ButtonLink>
                {n.publishAt ? (
                  <ConfirmAction action={noticeStateAction} fields={{ id: n.id, do: "unpublish" }} confirm={tp("unpublishConfirm")} label={tp("unpublish")} pendingLabel={tc("saving")} tone="secondary" />
                ) : (
                  <>
                    <ConfirmAction action={noticeStateAction} fields={{ id: n.id, do: "publish" }} label={tp("publish")} pendingLabel={tc("saving")} tone="primary" />
                    <ConfirmAction action={noticeStateAction} fields={{ id: n.id, do: "delete" }} confirm={tp("deleteConfirm")} label={tc("delete")} pendingLabel={tc("saving")} />
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          <Empty>{tc("notFound")}</Empty>
        )}
      </ScreenBody>
    </MobileShell>
  );
}
