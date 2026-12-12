import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { listNotices, NOTICE_CATEGORIES } from "@/lib/services/notices";
import { getT } from "@/lib/i18n";
import type { NoticeCategory } from "@/db/schema";
import { MobileShell, ScreenBody, SubHeader } from "@/components/shell/mobile-shell";
import { NoticeList } from "@/components/notices/notice-list";
import { ScreenSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Notices" };
type SP = Promise<{ category?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SP }) {
  const user = await requireUser(["parent"]);
  const { category: raw } = await searchParams;
  const category = NOTICE_CATEGORIES.includes(raw as NoticeCategory) ? (raw as NoticeCategory) : undefined;
  const L = user.preferredLanguage;
  const notices = await listNotices(user, L, { category });
  return (
    <MobileShell user={user}>
      <SubHeader title={getT(L, "notices")("title")} />
      <ScreenBody>
        <NoticeList notices={notices} base="/parent/notices" category={category} categories={NOTICE_CATEGORIES} locale={L} />
      </ScreenBody>
    </MobileShell>
  );
}
