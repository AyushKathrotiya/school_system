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
import { asHouse, houseBg } from "@/components/ui/house";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";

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
  const card = "rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]";
  const small = "rounded-md px-2 py-1 text-[13px] font-medium text-danger hover:bg-danger-soft";
  return (
    <>
      <OfficeHeader title="Settings" subtitle={`${school.name}, academic year ${year.name}`} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className={card}>
          <h2 className="!mt-0">Attendance alerts to parents</h2>
          <ActionForm action={updateSettingsAction} submit="Save">
            <label className="inline !flex"><input type="radio" name="notifyMode" value="all" defaultChecked={school.settings.notifyMode === "all"} /> Send both Present and Absent alerts</label>
            <label className="inline !flex"><input type="radio" name="notifyMode" value="absent_only" defaultChecked={school.settings.notifyMode === "absent_only"} /> Only Absent, Late and Leave alerts</label>
            <p className="muted text-xs">Attendance is taken once per day (day-wise). Period-wise attendance can be added if the school needs it.</p>
          </ActionForm>
        </section>

        <section className={card}>
          <h2 className="!mt-0">School contact</h2>
          <ActionForm action={updateContactAction} submit="Save" className="grid grid-cols-1 gap-1 sm:grid-cols-2 [&>label]:!mr-0">
            <label className="sm:col-span-2">Address<input name="address" defaultValue={school.address ?? ""} /></label>
            <label>Phone<input name="phone" defaultValue={school.phone ?? ""} /></label>
            <label>Email<input name="email" defaultValue={school.email ?? ""} /></label>
          </ActionForm>
        </section>

        <section className={card}>
          <h2 className="!mt-0">Houses</h2>
          <ul className="divide-y divide-line">
            {houses.map((h) => (
              <li key={h.id} className="py-2">
                <ActionForm action={saveHouseAction.bind(null, h.id)} submit="Save" className="flex flex-wrap items-center gap-2" buttonClassName="btn btn-light">
                  <span className={`h-4 w-4 shrink-0 rounded-full ${houseBg[asHouse(h.color) ?? "blue"]}`} aria-hidden />
                  <input name="name" defaultValue={h.name} aria-label="House name" className="min-w-0 flex-1" />
                  <select name="color" defaultValue={h.color} aria-label="Colour">
                    {HOUSE_COLORS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
                  </select>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>

        <section className={card}>
          <h2 className="!mt-0">Subjects</h2>
          <ul className="mb-3 flex flex-wrap gap-2">
            {subjects.map((s) => (
              <li key={s.id} className="flex items-center gap-1 rounded-full bg-soft py-0.5 pl-3 pr-1 text-sm font-medium text-primary-dark">
                {s.name}
                <ActionForm action={deleteSubjectAction.bind(null, s.id)} submit="Remove" danger confirm={`Remove subject ${s.name}?`} className="contents" buttonClassName={small} />
              </li>
            ))}
          </ul>
          <ActionForm action={addSubjectAction} submit="Add subject" className="flex flex-wrap items-end gap-2">
            <label className="!mb-0">New subject<input name="name" required /></label>
          </ActionForm>
        </section>

        <section className={`${card} lg:col-span-2`}>
          <h2 className="!mt-0">Holidays</h2>
          <p className="muted mb-2">Attendance is not taken on Sundays and these days.</p>
          {holidays.length > 0 && (
            <ul className="mb-3 divide-y divide-line">
              {holidays.map((h) => (
                <li key={h.id} className="flex items-center gap-3 py-2">
                  <span className="w-28 shrink-0 text-muted">{new Date(h.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
                  <ActionForm action={deleteHolidayAction.bind(null, h.id)} submit="Remove" danger confirm={`Remove ${h.name}?`} className="contents" buttonClassName={small} />
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addHolidayAction} submit="Add holiday" className="flex flex-wrap items-end gap-2">
            <label className="!mb-0">Date<input type="date" name="date" required min={year.startDate} max={year.endDate} /></label>
            <label className="!mb-0">Name<input name="name" required /></label>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
