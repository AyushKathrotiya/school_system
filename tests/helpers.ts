import { eq } from "drizzle-orm";
import { systemDb, type UserContext } from "@/lib/db";
import { classes, students, users } from "@/db/schema";

export async function userByPhone(phone: string): Promise<UserContext> {
  const [u] = await systemDb.select({ id: users.id, role: users.role, schoolId: users.schoolId }).from(users).where(eq(users.phone, phone));
  return u;
}
export async function userByEmail(email: string): Promise<UserContext> {
  const [u] = await systemDb.select({ id: users.id, role: users.role, schoolId: users.schoolId }).from(users).where(eq(users.email, email));
  return u;
}
export async function classId(name: string) {
  const [grade, section] = name.split("-");
  const rows = await systemDb.select({ id: classes.id, grade: classes.grade, section: classes.section }).from(classes);
  return rows.find((r) => r.grade === grade && r.section === section)!.id;
}
export async function studentByName(first: string, last: string) {
  const rows = await systemDb.select().from(students);
  return rows.find((s) => s.firstName === first && s.lastName === last)!;
}
