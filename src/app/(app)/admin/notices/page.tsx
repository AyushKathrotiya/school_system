import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listNotices, noticeReport } from "@/lib/services/notices";
import { fmtDateTime, OfficeHeader, OfficePage } from "@/components/office/office-page";
import { CategoryPill } from "@/components/notices/notice-list";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";
import { getT } from "@/lib/i18n";

const tn = getT("en", "notices");

export const metadata = { title: "Notices" };

export default function Page() {
  return (
    <OfficePage>
      <Notices />
    </OfficePage>
  );
}

async function Notices() {
  const me = await requireUser(["admin", "principal"]);
  const [all, report] = await Promise.all([listNotices(me, "en", { limit: 200 }), noticeReport(me)]);
  const sentIds = new Set(report.map((r) => r.id));
  const drafts = all.filter((n) => !n.publishAt);
  const scheduled = all.filter((n) => n.publishAt && !sentIds.has(n.id));
  return (
    <>
      <OfficeHeader
        title="Notices"
        subtitle="Send a notice once; parents get it in their language with an alert."
        actions={<Link className="btn" href="/admin/notices/new">+ New notice</Link>}
      />
      {(drafts.length > 0 || scheduled.length > 0) && (
        <section className="mb-6">
          <h2 className="!mt-0">Drafts and scheduled</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
            {[...drafts, ...scheduled].map((n) => (
              <li key={n.id}>
                <Link href={`/admin/notices/${n.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
                  <CategoryPill category={n.category} label={tn(`categories.${n.category}`)} />
                  <span className="min-w-0 flex-1 truncate font-medium">{n.title}</span>
                  {n.publishAt ? <Pill tone="primary">Goes out {fmtDateTime(n.publishAt)}</Pill> : <Pill tone="warn">Draft</Pill>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <h2 className={drafts.length || scheduled.length ? "" : "!mt-0"}>Sent</h2>
      {report.length === 0 ? (
        <Empty>No notices sent yet.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
          <table className="plain w-full min-w-[640px] text-left text-sm">
            <thead className="bg-tint text-[12.5px] text-muted">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Notice</th>
                <th className="px-3 py-2.5 font-semibold">Sent to</th>
                <th className="px-3 py-2.5 font-semibold">Sent on</th>
                <th className="px-3 py-2.5 text-right font-semibold">Alerts</th>
                <th className="px-4 py-2.5 text-right font-semibold">Opened</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {report.map((n) => (
                <tr key={n.id} className="hover:bg-tint">
                  <td className="max-w-[22rem] px-4 py-2.5">
                    <Link href={`/admin/notices/${n.id}`} className="flex items-center gap-2">
                      <CategoryPill category={n.category} label={tn(`categories.${n.category}`)} />
                      <span className="truncate font-medium text-ink">{n.title}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-muted">{n.wholeSchool ? "Whole school" : `${n.classes} ${n.classes === 1 ? "class" : "classes"}`}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted">{fmtDateTime(n.publishAt)}</td>
                  <td className="px-3 py-2.5 text-right">
                    {n.alerted}
                    {n.failed > 0 && <span className="ml-1 text-danger">({n.failed} failed)</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold">{n.reads}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
