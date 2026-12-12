import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getMaterial } from "@/lib/services/materials";
import { ServiceError } from "@/lib/services/common";
import { isUuid } from "@/lib/ids";
import { deleteMaterialAction } from "@/app/actions/content";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { MaterialDetail } from "@/components/materials/material-bits";
import { ConfirmAction } from "@/components/forms/delete-button";
import { Empty } from "@/components/ui/bits";

export const metadata = { title: "Study material" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <OfficePage>
      <Material params={params} />
    </OfficePage>
  );
}

async function Material({ params }: { params: P }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  const m = isUuid(id) ? await getMaterial(me, id).catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  if (!m) return <Empty>Not found.</Empty>;
  return (
    <div className="max-w-3xl space-y-4">
      <OfficeHeader
        title={m.subject}
        subtitle={<Link href="/admin/materials" className="link">All study materials</Link>}
        actions={<ConfirmAction action={deleteMaterialAction} fields={{ id: m.id }} confirm="Remove this for everyone?" label="Remove" pendingLabel="Removing…" />}
      />
      <MaterialDetail m={m} locale="en" />
    </div>
  );
}
