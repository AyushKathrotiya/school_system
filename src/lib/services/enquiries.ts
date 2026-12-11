/** Admission enquiries from the public website form: stored, office emailed, rate-limited per IP. */
import { desc, eq } from "drizzle-orm";
import { admissionEnquiries } from "@/db/schema";
import { systemDb, type UserContext } from "@/lib/db";
import { redis } from "@/lib/redis";
import { audit, clean, ServiceError, staffTx } from "./common";
import { normalizePhone } from "./accounts";
import { websiteSchoolId } from "./school";

export type EnquiryInput = { studentName: string; classApplying: string; parentName: string; mobile: string; message?: string | null; website?: string };

/** Public. Returns the id, or null when dropped (honeypot / too many from one address). */
export async function submitEnquiry(i: EnquiryInput, ip: string) {
  if (i.website) return null; // honeypot field: bots fill every input
  const key = `enquiry:ip:${ip}`;
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, 3600);
  if (n > 5) throw new ServiceError("invalid", "Too many enquiries from this connection. Please call the school.");
  const studentName = clean(i.studentName);
  const parentName = clean(i.parentName);
  const classApplying = clean(i.classApplying);
  if (!studentName || !parentName || !classApplying) throw new ServiceError("invalid", "Please fill in the student's name, class and parent's name.");
  const mobile = normalizePhone(i.mobile, "mobile");
  if (!mobile) throw new ServiceError("invalid", "Please enter a 10-digit mobile number.");
  const message = clean(i.message)?.slice(0, 1000) ?? null;
  const schoolId = await websiteSchoolId(systemDb);
  if (!schoolId) throw new ServiceError("invalid", "The school is not set up yet.");
  const [r] = await systemDb
    .insert(admissionEnquiries)
    .values({ schoolId, studentName: studentName.slice(0, 100), parentName: parentName.slice(0, 100), classApplying: classApplying.slice(0, 40), mobile, message, ip })
    .returning({ id: admissionEnquiries.id });
  return r.id;
}

export async function listEnquiries(user: UserContext) {
  return staffTx(user, (tx) => tx.select().from(admissionEnquiries).orderBy(desc(admissionEnquiries.createdAt)).limit(500));
}

export async function setEnquiryStatus(user: UserContext, id: string, status: "new" | "contacted" | "closed") {
  return staffTx(user, async (tx) => {
    const r = await tx.update(admissionEnquiries).set({ status }).where(eq(admissionEnquiries.id, id)).returning({ id: admissionEnquiries.id });
    if (!r.length) throw new ServiceError("not_found", "Enquiry not found.");
    await audit(tx, user, "enquiry.status", "enquiry", id, { status });
  });
}
