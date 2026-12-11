/** School settings and reference data (office only): settings, houses, subjects, holidays. */
import { and, asc, eq, gte } from "drizzle-orm";
import { academicYears, holidays, houses, schools, subjects, type SchoolSettings } from "@/db/schema";
import type { DB, Tx, UserContext } from "@/lib/db";
import { withUser } from "@/lib/db";
import { audit, clean, ServiceError, staffTx } from "./common";

export const HOUSE_COLORS = ["red", "blue", "green", "yellow"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The school the public website and enquiry form belong to: one deployment serves one school, so it
 * is the first school created (fixed order, so a second school row can never swap it).
 */
export async function websiteSchoolId(db: Pick<DB, "select">) {
  const [school] = await db.select({ id: schools.id }).from(schools).orderBy(asc(schools.createdAt), asc(schools.id)).limit(1);
  return school?.id ?? null;
}

export async function currentYear(tx: Tx, schoolId: string) {
  const [y] = await tx
    .select({ id: academicYears.id, name: academicYears.name, startDate: academicYears.startDate, endDate: academicYears.endDate })
    .from(academicYears)
    .where(and(eq(academicYears.schoolId, schoolId), eq(academicYears.isCurrent, true)));
  if (!y) throw new ServiceError("invalid", "No current academic year is set.");
  return y;
}

/** Reference data any logged-in user of the school may read (RLS-scoped). */
export async function getSchoolSetup(user: UserContext) {
  return withUser(user, async (tx) => {
    const [school] = await tx
      .select({ id: schools.id, name: schools.name, shortName: schools.shortName, address: schools.address, phone: schools.phone, email: schools.email, settings: schools.settings })
      .from(schools)
      .where(eq(schools.id, user.schoolId));
    const year = await currentYear(tx, user.schoolId);
    const houseRows = await tx.select({ id: houses.id, name: houses.name, color: houses.color }).from(houses).orderBy(asc(houses.sortOrder), asc(houses.name));
    const subjectRows = await tx.select({ id: subjects.id, name: subjects.name }).from(subjects).orderBy(asc(subjects.name));
    const holidayRows = await tx
      .select({ id: holidays.id, date: holidays.date, name: holidays.name })
      .from(holidays)
      .where(gte(holidays.date, year.startDate))
      .orderBy(asc(holidays.date));
    return { school: { ...school, settings: school.settings as SchoolSettings }, year, houses: houseRows, subjects: subjectRows, holidays: holidayRows };
  });
}

export async function updateSettings(user: UserContext, patch: Partial<Pick<SchoolSettings, "notifyMode" | "attendanceMode">>) {
  if (patch.notifyMode && !["all", "absent_only"].includes(patch.notifyMode)) throw new ServiceError("invalid", "Unknown notification mode.");
  if (patch.attendanceMode && !["day", "period"].includes(patch.attendanceMode)) throw new ServiceError("invalid", "Unknown attendance mode.");
  if (patch.attendanceMode === "period") {
    // Period-wise marking is an open question with the school (CLAUDE.md §13 Q4) and not built yet.
    throw new ServiceError("invalid", "Period-wise attendance is not available yet.");
  }
  return staffTx(user, async (tx) => {
    const [s] = await tx.select({ settings: schools.settings }).from(schools).where(eq(schools.id, user.schoolId));
    const next = { ...(s.settings as SchoolSettings), ...patch };
    await tx.update(schools).set({ settings: next }).where(eq(schools.id, user.schoolId));
    await audit(tx, user, "school.settings", "school", user.schoolId, { before: s.settings, after: next });
    return next;
  });
}

export async function updateSchoolContact(user: UserContext, patch: { address?: string; phone?: string; email?: string }) {
  return staffTx(user, async (tx) => {
    await tx
      .update(schools)
      .set({ address: clean(patch.address), phone: clean(patch.phone), email: clean(patch.email) })
      .where(eq(schools.id, user.schoolId));
    await audit(tx, user, "school.contact", "school", user.schoolId);
  });
}

// ---------- Houses ----------
export async function saveHouse(user: UserContext, input: { id?: string; name: string; color: string }) {
  const name = clean(input.name);
  if (!name) throw new ServiceError("invalid", "House name is required.", "name");
  if (!(HOUSE_COLORS as readonly string[]).includes(input.color)) throw new ServiceError("invalid", "Pick red, blue, green or yellow.", "color");
  return staffTx(user, async (tx) => {
    if (input.id) {
      const r = await tx.update(houses).set({ name, color: input.color }).where(eq(houses.id, input.id)).returning({ id: houses.id });
      if (!r.length) throw new ServiceError("not_found", "House not found.");
      await audit(tx, user, "house.update", "house", input.id, { name, color: input.color });
      return input.id;
    }
    const [r] = await tx.insert(houses).values({ schoolId: user.schoolId, name, color: input.color }).returning({ id: houses.id });
    await audit(tx, user, "house.create", "house", r.id, { name });
    return r.id;
  });
}

export async function deleteHouse(user: UserContext, id: string) {
  return staffTx(user, async (tx) => {
    const r = await tx.delete(houses).where(eq(houses.id, id)).returning({ id: houses.id });
    if (!r.length) throw new ServiceError("not_found", "House not found.");
    await audit(tx, user, "house.delete", "house", id);
  });
}

// ---------- Subjects ----------
export async function addSubject(user: UserContext, name: string) {
  const n = clean(name);
  if (!n) throw new ServiceError("invalid", "Subject name is required.", "name");
  return staffTx(user, async (tx) => {
    const dup = await tx.select({ id: subjects.id, name: subjects.name }).from(subjects);
    if (dup.some((s) => s.name.toLowerCase() === n.toLowerCase())) throw new ServiceError("conflict", "This subject already exists.");
    const [r] = await tx.insert(subjects).values({ schoolId: user.schoolId, name: n }).returning({ id: subjects.id });
    await audit(tx, user, "subject.create", "subject", r.id, { name: n });
    return r.id;
  });
}

export async function deleteSubject(user: UserContext, id: string) {
  return staffTx(user, async (tx) => {
    const r = await tx.delete(subjects).where(eq(subjects.id, id)).returning({ id: subjects.id });
    if (!r.length) throw new ServiceError("not_found", "Subject not found.");
    await audit(tx, user, "subject.delete", "subject", id);
  });
}

// ---------- Holidays ----------
export async function addHoliday(user: UserContext, input: { date: string; name: string }) {
  const name = clean(input.name);
  if (!name) throw new ServiceError("invalid", "Holiday name is required.", "name");
  if (!DATE_RE.test(input.date)) throw new ServiceError("invalid", "Pick a date.", "date");
  return staffTx(user, async (tx) => {
    const [r] = await tx.insert(holidays).values({ schoolId: user.schoolId, date: input.date, name }).returning({ id: holidays.id });
    await audit(tx, user, "holiday.create", "holiday", r.id, { date: input.date, name });
    return r.id;
  });
}

export async function deleteHoliday(user: UserContext, id: string) {
  return staffTx(user, async (tx) => {
    const r = await tx.delete(holidays).where(eq(holidays.id, id)).returning({ id: holidays.id });
    if (!r.length) throw new ServiceError("not_found", "Holiday not found.");
    await audit(tx, user, "holiday.delete", "holiday", id);
  });
}
