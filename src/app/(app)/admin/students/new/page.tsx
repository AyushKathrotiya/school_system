import { requireUser } from "@/lib/auth/session";
import { listClasses } from "@/lib/services/classes";
import { getSchoolSetup } from "@/lib/services/school";
import { createStudentAction } from "@/app/actions/office";
import { ActionForm } from "@/components/office/action-form";
import { OfficePage } from "@/components/office/office-page";
import { StudentFields } from "@/components/office/student-fields";

export const metadata = { title: "Add student" };

export default function Page() {
  return (
    <OfficePage>
      <NewStudent />
    </OfficePage>
  );
}

async function NewStudent() {
  const me = await requireUser(["admin", "principal"]);
  const [classes, setup] = await Promise.all([listClasses(me), getSchoolSetup(me)]);
  return (
    <>
      <h1>Add student</h1>
      <ActionForm action={createStudentAction} submit="Save student">
        <StudentFields classes={classes} houses={setup.houses} />
        <fieldset>
          <legend>Parents (at least one mobile number)</legend>
          <p className="muted mb-2 text-xs">
            The mobile number is the parent&apos;s login. If it already has an account (a brother or sister studies here), the student is added to that same login.
          </p>
          {(["father", "mother", "guardian"] as const).map((r) => (
            <div key={r} className="mb-1">
              <label>{r[0].toUpperCase() + r.slice(1)}&apos;s name<input name={`${r}Name`} /></label>
              <label>Mobile<input name={`${r}Phone`} inputMode="tel" placeholder="98XXXXXXXX" /></label>
            </div>
          ))}
          <label>App language for new parent logins
            <select name="language" defaultValue="en">
              <option value="en">English</option>
              <option value="hi">हिंदी</option>
              <option value="gu">ગુજરાતી</option>
            </select>
          </label>
        </fieldset>
      </ActionForm>
    </>
  );
}
