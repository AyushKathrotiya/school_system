import { requireUser } from "@/lib/auth/session";
import { TEMPLATES } from "@/lib/services/importer";
import { ImportWizard } from "@/components/office/import-wizard";
import { OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Import" };

export default function Page() {
  return (
    <OfficePage>
      <Import />
    </OfficePage>
  );
}

async function Import() {
  await requireUser(["admin", "principal"]);
  return (
    <>
      <h1>Import from Excel / CSV</h1>
      <ol className="mb-3 list-decimal pl-6">
        <li>Create the classes first (Classes & teachers page) and the subjects (Settings).</li>
        <li>Download a template, fill it in Excel (one row per student), save as .xlsx or .csv.</li>
        <li>Upload it: nothing is saved until every row is correct and you press Confirm.</li>
        <li>Then print login slips for the new parents (Accounts → Login slips).</li>
      </ol>
      <p className="mb-1">
        Templates (file downloads):{" "}
        <a href="/admin/import/template/students" download>students.csv</a> ·{" "}
        <a href="/admin/import/template/teachers" download>teachers.csv</a>
      </p>
      <details className="mb-4 text-sm">
        <summary>Column guide</summary>
        <p><b>Students:</b> {TEMPLATES.students.headers.join(", ")}.</p>
        <p>class = &quot;7-B&quot; style · house = Red/Blue/Green/Yellow · dob = DD/MM/YYYY · language = en / hi / gu (for new parent logins).
          Existing students are matched by admission_no and updated. Parents are matched by mobile, so brothers and sisters share one login.</p>
        <p><b>Teachers:</b> {TEMPLATES.teachers.headers.join(", ")}. teaches = &quot;7-B:English; 9-A:English&quot;.</p>
      </details>
      <ImportWizard />
    </>
  );
}
