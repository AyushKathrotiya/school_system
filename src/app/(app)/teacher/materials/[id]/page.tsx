import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getMaterial } from "@/lib/services/materials";
import { ServiceError } from "@/lib/services/common";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { deleteMaterialAction } from "@/app/actions/content";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { MaterialDetail } from "@/components/materials/material-bits";
import { ConfirmAction } from "@/components/forms/delete-button";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/bits";
import { IconEdit } from "@/components/ui/icons";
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
  const user = await requireUser(["teacher"]);
  const { id } = await params;
  const L = user.preferredLanguage;
  const t = getT(L, "materials");
  const tc = getT(L, "common");
  const m = isUuid(id) ? await getMaterial(user, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  return (
    <MobileShell user={user}>
      <SubHeader title={m ? m.subject : t("title")} back={{ href: "/teacher/materials", label: t("title") }} />
      <ScreenBody>
        {m ? (
          <>
            <MaterialDetail m={m} locale={L} />
            {m.uploadedById === user.id && (
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/teacher/materials/${m.id}/edit`} variant="secondary" className="min-h-11 text-sm">
                  <IconEdit className="h-4 w-4" /> {tc("edit")}
                </ButtonLink>
                <ConfirmAction action={deleteMaterialAction} fields={{ id: m.id }} confirm={getT(L, "share")("deleteConfirm")} label={tc("delete")} pendingLabel={tc("saving")} />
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
