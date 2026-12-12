import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { getNotice, noticeReport } from "@/lib/services/notices";
import { ServiceError } from "@/lib/services/common";
import { isUuid } from "@/lib/ids";
import { noticeStateAction } from "@/app/actions/content";
import { fmtDateTime, OfficeHeader, OfficePage } from "@/components/office/office-page";
import { NoticeDetail } from "@/components/notices/notice-list";
import { ConfirmAction } from "@/components/forms/delete-button";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";

export const metadata = { title: "Notice" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <OfficePage>
      <Notice params={params} />
    </OfficePage>
  );
}

async function Notice({ params }: { params: P }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  const n = isUuid(id) ? await getNotice(me, id, "en").catch((e) => (e instanceof ServiceError ? null : Promise.reject(e))) : null;
  if (!n) return <Empty>Notice not found.</Empty>;
  const [classes, report] = await Promise.all([listClasses(me), noticeReport(me, 300)]);
  const stats = report.find((r) => r.id === n.id);
  const target = n.targetClassIds.length ? n.targetClassIds.map((c) => classes.find((x) => x.id === c)?.name ?? "old class").join(", ") : "Whole school";
  const sent = n.publishAt && new Date(n.publishAt) <= new Date();
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-4">
        <OfficeHeader title="Notice" subtitle={<Link href="/admin/notices" className="link">All notices</Link>} />
        <NoticeDetail n={n} locale="en" />
      </div>
      <aside className="space-y-3 lg:pt-16">
        <div className="space-y-2 rounded-[var(--radius-card)] bg-white p-4 text-sm shadow-[var(--shadow-card)]">
          <p>{sent ? <Pill tone="success">Sent</Pill> : n.publishAt ? <Pill tone="primary">Scheduled</Pill> : <Pill tone="warn">Draft</Pill>}</p>
          <Row k="Sent to" v={target} />
          <Row k={sent ? "Sent on" : "Goes out"} v={n.publishAt ? fmtDateTime(n.publishAt) : "Not yet"} />
          <Row k="Languages" v={["English", ...n.translations.filter((l) => l !== "en").map((l) => (l === "hi" ? "Hindi" : "Gujarati"))].join(", ")} />
          <Row k="On website" v={n.showOnWebsite ? "Yes" : "No"} />
          {stats && (
            <>
              <Row k="Alerts sent" v={`${stats.delivered} of ${stats.alerted}${stats.failed ? ` (${stats.failed} failed)` : ""}`} />
              <Row k="Opened by" v={`${stats.reads} ${stats.reads === 1 ? "person" : "people"}`} />
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/notices/${n.id}/edit`} className="btn btn-light">Edit</Link>
          {n.publishAt ? (
            <ConfirmAction action={noticeStateAction} fields={{ id: n.id, do: "unpublish" }} confirm="Hide this notice from parents? It goes back to drafts." label="Unpublish" pendingLabel="Saving…" tone="secondary" />
          ) : (
            <ConfirmAction action={noticeStateAction} fields={{ id: n.id, do: "publish" }} label="Send now" pendingLabel="Sending…" tone="primary" />
          )}
          <ConfirmAction action={noticeStateAction} fields={{ id: n.id, do: "delete" }} confirm="Delete this notice for everyone?" label="Delete" pendingLabel="Deleting…" />
        </div>
      </aside>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <p className="flex justify-between gap-3">
      <span className="text-muted">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </p>
  );
}
