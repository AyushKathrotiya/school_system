import { BLOOD_GROUPS } from "@/lib/services/students";

type Option = { id: string; name: string };
type Defaults = {
  admissionNo?: string;
  rollNo?: number;
  firstName?: string;
  lastName?: string;
  classId?: string;
  houseId?: string | null;
  dob?: string | null;
  bloodGroup?: string | null;
  address?: string | null;
  publicPhotoConsent?: boolean;
};

/** Student form fields shared by "Add student" and "Edit student". */
export function StudentFields({ classes, houses, d = {} }: { classes: Option[]; houses: Option[]; d?: Defaults }) {
  return (
    <fieldset>
      <legend>Student</legend>
      <label>Admission no.*<input name="admissionNo" required defaultValue={d.admissionNo} /></label>
      <label>Class*
        <select name="classId" required defaultValue={d.classId ?? ""}>
          <option value="" disabled>Choose</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Roll no.*<input name="rollNo" type="number" min={1} max={999} required defaultValue={d.rollNo} className="w-20" /></label>
      <label>First name*<input name="firstName" required defaultValue={d.firstName} /></label>
      <label>Surname*<input name="lastName" required defaultValue={d.lastName} /></label>
      <br />
      <label>House
        <select name="houseId" defaultValue={d.houseId ?? ""}>
          <option value="">—</option>
          {houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </label>
      <label>Date of birth<input name="dob" type="date" defaultValue={d.dob ?? ""} /></label>
      <label>Blood group
        <select name="bloodGroup" defaultValue={d.bloodGroup ?? ""}>
          <option value="">—</option>
          {BLOOD_GROUPS.map((b) => <option key={b}>{b}</option>)}
        </select>
      </label>
      <label>Address<input name="address" defaultValue={d.address ?? ""} size={40} /></label>
      <label className="inline"><input type="checkbox" name="publicPhotoConsent" defaultChecked={d.publicPhotoConsent} /> Photo may appear on the public website</label>
    </fieldset>
  );
}
