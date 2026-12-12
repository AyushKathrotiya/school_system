import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { NOTICE_CATEGORIES } from "@/lib/services/notices";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { NoticeForm } from "@/components/notices/notice-form";
import { noticeFormLabels } from "@/components/notices/labels";
import { Card } from "@/components/ui/card";

export const metadata = { title: "New notice" };

export default function Page() {
  return (
    <OfficePage>
      <New />
    </OfficePage>
  );
}

async function New() {
  const me = await requireUser(["admin", "principal"]);
  const classes = await listClasses(me);
  return (
    <div className="max-w-3xl">
      <OfficeHeader title="New notice" subtitle={<Link href="/admin/notices" className="link">Back to notices</Link>} />
      <Card className="p-5 md:p-7">
        <NoticeForm office labels={noticeFormLabels("en")} categories={NOTICE_CATEGORIES} classes={classes.map((c) => ({ id: c.id, name: c.name }))} />
      </Card>
    </div>
  );
}
