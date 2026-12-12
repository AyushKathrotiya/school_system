import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { todayIST } from "@/lib/dates";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { ReportForms } from "@/components/office/report-forms";

export const metadata = { title: "Reports" };

export default function Page() {
  return (
    <OfficePage>
      <Reports />
    </OfficePage>
  );
}

async function Reports() {
  const me = await requireUser(["admin", "principal"]);
  const classes = await listClasses(me);
  const today = todayIST();
  return (
    <>
      <OfficeHeader title="Reports" subtitle="Download attendance and student records. Files are made fresh each time." />
      <ReportForms classes={classes.map((c) => ({ id: c.id, name: c.name }))} today={today} month={today.slice(0, 7)} />
      <p className="mt-4 text-sm text-muted">A single student&apos;s attendance report is on their page under Students.</p>
    </>
  );
}
