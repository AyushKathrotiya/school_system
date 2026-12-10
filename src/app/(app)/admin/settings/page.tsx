import { requireUser } from "@/lib/auth/session";
import { getSchoolSetup, HOUSE_COLORS } from "@/lib/services/school";
import {
  addHolidayAction,
  addSubjectAction,
  deleteHolidayAction,
  deleteSubjectAction,
  saveHouseAction,
  updateContactAction,
  updateSettingsAction,
} from "@/app/actions/office";
import { ActionForm } from "@/components/office/action-form";
import { OfficePage } from "@/components/office/office-page";

export const metadata = { title: "Settings" };

export default function Page() {
  return (
    <OfficePage>
      <Settings />
    </OfficePage>
  );
}

async function Settings() {
  const me = await requireUser(["admin", "principal"]);
  const { school, year, houses, subjects, holidays } = await getSchoolSetup(me);
  return (
    <>
      <h1>Settings</h1>

      <h2>Attendance alerts to parents</h2>
      <ActionForm action={updateSettingsAction} submit="Save">
        <label className="inline"><input type="radio" name="notifyMode" value="all" defaultChecked={school.settings.notifyMode === "all"} /> Send both Present and Absent alerts</label>
        <br />
        <label className="inline"><input type="radio" name="notifyMode" value="absent_only" defaultChecked={school.settings.notifyMode === "absent_only"} /> Only Absent / Late / Leave alerts</label>
        <p className="muted text-xs">Attendance is taken once per day (day-wise). Period-wise attendance can be added if the school needs it.</p>
      </ActionForm>

      <h2>School contact</h2>
      <ActionForm action={updateContactAction} submit="Save" className="flex flex-wrap items-end gap-2">
        <label>Address<input name="address" defaultValue={school.address ?? ""} size={50} /></label>
        <label>Phone<input name="phone" defaultValue={school.phone ?? ""} /></label>
        <label>Email<input name="email" defaultValue={school.email ?? ""} /></label>
      </ActionForm>

      <h2>Houses</h2>
      <table>
        <thead><tr><th>House</th></tr></thead>
        <tbody>
          {houses.map((h) => (
            <tr key={h.id}>
              <td>
                <ActionForm action={saveHouseAction.bind(null, h.id)} submit="Save" className="flex flex-wrap items-end gap-1">
                  <input name="name" defaultValue={h.name} aria-label="House name" />
                  <select name="color" defaultValue={h.color} aria-label="Colour">
                    {HOUSE_COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </ActionForm>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Subjects</h2>
      <ul className="mb-2">
        {subjects.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            {s.name}
            <ActionForm action={deleteSubjectAction.bind(null, s.id)} submit="Remove" danger confirm={`Remove subject ${s.name}?`} className="inline-flex gap-2" />
          </li>
        ))}
      </ul>
      <ActionForm action={addSubjectAction} submit="Add subject" className="flex items-end gap-2">
        <label>New subject<input name="name" required /></label>
      </ActionForm>

      <h2>Holidays ({year.name})</h2>
      <p className="muted mb-1">Attendance is not taken on Sundays and these days.</p>
      <table>
        <thead><tr><th>Date</th><th>Holiday</th><th></th></tr></thead>
        <tbody>
          {holidays.map((h) => (
            <tr key={h.id}>
              <td>{h.date}</td><td>{h.name}</td>
              <td><ActionForm action={deleteHolidayAction.bind(null, h.id)} submit="Remove" danger confirm={`Remove ${h.name}?`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ActionForm action={addHolidayAction} submit="Add holiday" className="mt-2 flex items-end gap-2">
        <label>Date<input type="date" name="date" required min={year.startDate} max={year.endDate} /></label>
        <label>Name<input name="name" required /></label>
      </ActionForm>
    </>
  );
}
