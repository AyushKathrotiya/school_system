import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { getNoticeForEdit, NOTICE_CATEGORIES } from "@/lib/services/notices";
import { ServiceError } from "@/lib/services/common";
import { isUuid } from "@/lib/ids";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { NoticeForm } from "@/components/notices/notice-form";
import { noticeFormLabels } from "@/components/notices/labels";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";

export const metadata = { title: "Edit notice" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <OfficePage>
      <Edit params={params} />
    </OfficePage>
  );
}

async function Edit({ params }: { params: P }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  const n = isUuid(id) ? await getNoticeForEdit(me, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  if (!n) return <Empty>Notice not found.</Empty>;
  const classes = await listClasses(me);
  return (
    <div className="max-w-3xl">
      <OfficeHeader title="Edit notice" subtitle={<Link href={`/admin/notices/${n.id}`} className="link">Back to the notice</Link>} />
      <Card className="p-5 md:p-7">
        <NoticeForm office labels={noticeFormLabels("en")} categories={NOTICE_CATEGORIES} classes={classes.map((c) => ({ id: c.id, name: c.name }))} existing={n} />
      </Card>
    </div>
  );
}
