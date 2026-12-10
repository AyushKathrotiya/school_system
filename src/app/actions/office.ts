"use server";

/**
 * Server actions for the office management screens. Each action:
 *   1. checks the session and role on the server (requireUser),
 *   2. calls a service in src/lib/services (which runs under RLS),
 *   3. returns a small result for <ActionForm> and refreshes the page data.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { codeSecret, type CodeSecret } from "@/lib/auth/setup-message";
import { mailSetupCode } from "@/lib/notifications/office-mail";
import { ServiceError } from "@/lib/services/common";
import * as accounts from "@/lib/services/accounts";
import * as classesSvc from "@/lib/services/classes";
import * as studentsSvc from "@/lib/services/students";
import * as school from "@/lib/services/school";
import * as importer from "@/lib/services/importer";
import * as att from "@/lib/services/attendance-office";
import { enqueueAttendanceNotify } from "@/lib/queue";
import { redis } from "@/lib/redis";
import type { AbsenceReason, AttendanceStatus, Language, Role } from "@/db/schema";

export type ActionState =
  | {
      ok?: boolean;
      error?: string;
      message?: string;
      secret?: CodeSecret;
      data?: unknown;
    }
  | undefined;

const office = () => requireUser(["admin", "principal"]);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => str(f, k) || null;

async function run(fn: () => Promise<Omit<NonNullable<ActionState>, "ok"> | string | void>, opts: { refresh?: boolean } = {}): Promise<ActionState> {
  try {
    const r = await fn();
    if (opts.refresh !== false) refresh();
    return { ok: true, ...(typeof r === "string" ? { message: r } : (r ?? { message: "Saved." })) };
  } catch (e) {
    if (e instanceof ServiceError) return { error: e.message };
    console.error("office action failed", e);
    return { error: "Something went wrong. Please try again." };
  }
}

// ---------- Accounts ----------

/** Email the code to the person's own registered address too, when they have one (D-019). */
async function emailNote(i: accounts.IssuedCode): Promise<string> {
  if (!i.email) return "";
  try {
    return (await mailSetupCode(i)) ? ` Also emailed to ${i.email}.` : "";
  } catch (e) {
    console.error("setup code email failed", e);
    return ` Could not email ${i.email}: give the code another way.`;
  }
}

export async function createAccountAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const role = str(f, "role") as Role;
    const res = await accounts.createAccount(me, {
      role,
      name: str(f, "name"),
      phone: opt(f, "phone"),
      email: opt(f, "email"),
      title: opt(f, "title"),
      preferredLanguage: (str(f, "language") || "en") as Language,
    });
    return { message: `Account created for ${res.name}.${await emailNote(res)}`, secret: codeSecret(res) };
  });
}

export async function updateAccountAction(id: string, _p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(() => accounts.updateAccount(me, id, { name: str(f, "name"), phone: opt(f, "phone"), email: opt(f, "email"), title: opt(f, "title") }));
}

/** New one-time setup code (first login, lost slip or forgotten password). */
export async function issueCodeAction(id: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const issued = await accounts.issueCode(me, id);
    return { message: `New setup code for ${issued.name}. Any earlier code no longer works.${await emailNote(issued)}`, secret: codeSecret(issued) };
    // No page refresh: it would remove the help-request row and, with it, the code shown once.
  }, { refresh: false });
}

export async function dismissHelpAction(requestId: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await accounts.dismissHelpRequest(me, requestId);
    return "Request dismissed.";
  });
}

export async function setActiveAction(id: string, active: boolean): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await accounts.setAccountActive(me, id, active);
    return active ? "Account activated." : "Account deactivated and logged out.";
  });
}

export async function forceLogoutAction(id: string): Promise<ActionState> {
  const me = await office();
  return run(async () => `Logged out of ${await accounts.forceLogout(me, id)} device(s).`);
}

export async function loginSlipsAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const classId = opt(f, "classId");
    const userIds = f.getAll("userId").map(String).filter(Boolean);
    if (!classId && !userIds.length) throw new ServiceError("invalid", "Pick a class.");
    const data = await accounts.issueLoginSlips(me, { classId: classId ?? undefined, userIds });
    return { message: `${data.slips.length} slip(s) ready. ${data.slips.filter((s) => s.setupCode).length} new setup code(s).`, data };
  });
}

// ---------- Classes ----------

export async function createClassAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await classesSvc.createClass(me, { grade: str(f, "grade"), section: str(f, "section"), classTeacherId: opt(f, "classTeacherId") });
    return `Class ${str(f, "grade")}-${str(f, "section").toUpperCase()} created.`;
  });
}

export async function updateClassAction(id: string, _p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(() => classesSvc.updateClass(me, id, { grade: str(f, "grade"), section: str(f, "section"), classTeacherId: opt(f, "classTeacherId") }));
}

export async function deleteClassAction(id: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await classesSvc.deleteClass(me, id);
    return "Class deleted.";
  });
}

export async function addAssignmentAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await classesSvc.addAssignment(me, { teacherId: str(f, "teacherId"), classId: str(f, "classId"), subjectId: opt(f, "subjectId"), startsAt: opt(f, "startsAt") });
    return "Teacher assigned.";
  });
}

export async function removeAssignmentAction(id: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await classesSvc.removeAssignment(me, id);
    return "Assignment removed.";
  });
}

// ---------- Students ----------

function studentFields(f: FormData): studentsSvc.StudentInput {
  return {
    admissionNo: str(f, "admissionNo"),
    rollNo: str(f, "rollNo"),
    firstName: str(f, "firstName"),
    lastName: str(f, "lastName"),
    classId: str(f, "classId"),
    houseId: opt(f, "houseId"),
    dob: opt(f, "dob"),
    bloodGroup: opt(f, "bloodGroup"),
    address: opt(f, "address"),
    publicPhotoConsent: f.get("publicPhotoConsent") === "on",
  };
}

export async function createStudentAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  let id: string | null = null;
  const res = await run(async () => {
    const language = (str(f, "language") || "en") as Language;
    const guardians = (["father", "mother", "guardian"] as const)
      .map((relation) => ({ relation, name: str(f, `${relation}Name`), phone: str(f, `${relation}Phone`), preferredLanguage: language }))
      .filter((g) => g.name || g.phone);
    const r = await studentsSvc.createStudent(me, { ...studentFields(f), guardians });
    id = r.id;
  });
  if (id) redirect(`/admin/students/${id}?created=1`);
  return res;
}

export async function updateStudentAction(id: string, _p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(() => studentsSvc.updateStudent(me, id, studentFields(f)));
}

export async function setStudentStatusAction(id: string, status: "active" | "left"): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await studentsSvc.setStudentStatus(me, id, status);
    return status === "left" ? "Marked as left. Hidden from attendance; records are kept." : "Student re-admitted.";
  });
}

export async function linkGuardianAction(studentId: string, _p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const r = await studentsSvc.linkGuardian(me, studentId, {
      relation: str(f, "relation") as studentsSvc.Relation,
      name: str(f, "name"),
      phone: str(f, "phone"),
      preferredLanguage: (str(f, "language") || "en") as Language,
    });
    return r.createdAccount ? "New parent account created and linked. Print a login slip for them." : "Existing parent account linked.";
  });
}

export async function unlinkGuardianAction(studentId: string, userId: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await studentsSvc.unlinkGuardian(me, studentId, userId);
    return "Parent unlinked from this student.";
  });
}

export async function setPrimaryGuardianAction(studentId: string, userId: string): Promise<ActionState> {
  const me = await office();
  return run(() => studentsSvc.setPrimaryGuardian(me, studentId, userId));
}

// ---------- Import ----------

export async function previewImportAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const kind = str(f, "kind") as importer.ImportKind;
    if (kind !== "students" && kind !== "teachers") throw new ServiceError("invalid", "Pick what you are importing.");
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ServiceError("invalid", "Choose a file.");
    if (file.size > 5 * 1024 * 1024) throw new ServiceError("invalid", "File is too large (max 5 MB).");
    const rows = await importer.parseSheet(Buffer.from(await file.arrayBuffer()), file.name);
    const preview = await importer.previewImport(me, kind, rows);
    return {
      message: preview.errorCount ? `${preview.errorCount} row(s) have problems. Fix them in the file and upload again.` : `${preview.total} row(s) look good. Check the list and confirm.`,
      data: preview,
    };
  });
}

export async function commitImportAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const r = await importer.commitImport(me, str(f, "token"));
    return {
      message: `Import saved: ${r.created} created, ${r.updated} updated, ${r.newAccounts} new login(s). Print login slips from the Accounts page.`,
      data: { committed: r },
    };
  });
}

// ---------- Attendance (office) ----------

export async function saveOfficeAttendanceAction(classId: string, date: string, _p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    const records: att.OfficeRecordInput[] = [];
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("status:")) continue;
      const studentId = k.slice(7);
      records.push({ studentId, status: String(v) as AttendanceStatus, reason: (opt(f, `reason:${studentId}`) as AbsenceReason | null) ?? null });
    }
    const res = await att.saveClassAttendance(me, { classId, date, records, note: opt(f, "note") });
    let told = "";
    if (f.get("notify") === "on" && res.changed > 0) {
      try {
        await enqueueAttendanceNotify(res.sessionId);
        told = " Parents of changed students will be notified.";
      } catch (e) {
        console.error("enqueue failed", e);
        told = " (Could not queue parent alerts right now.)";
      }
    }
    await redis.publish(`school:${me.schoolId}:attendance`, JSON.stringify({ classId, sessionId: res.sessionId })).catch(() => {});
    return `${res.created ? "Attendance saved" : "Attendance updated"}: ${res.changed} student(s) changed.${told}`;
  });
}

export async function setReasonsAction(sessionId: string, _p: ActionState, f: FormData): Promise<ActionState> {
  // teachers (same day, own class) and office
  const me = await requireUser(["teacher", "admin", "principal"]);
  return run(async () => {
    const reasons = [...f.entries()]
      .filter(([k]) => k.startsWith("reason:"))
      .map(([k, v]) => ({ studentId: k.slice(7), reason: (String(v) || null) as AbsenceReason | null }));
    const r = await att.setAbsenceReasons(me, sessionId, reasons);
    return { message: r.changed ? "✓" : "—", data: r };
  });
}

// ---------- Settings ----------

export async function updateSettingsAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await school.updateSettings(me, { notifyMode: str(f, "notifyMode") as "all" | "absent_only" });
    return "Settings saved.";
  });
}

export async function updateContactAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(() => school.updateSchoolContact(me, { address: str(f, "address"), phone: str(f, "phone"), email: str(f, "email") }));
}

export async function saveHouseAction(id: string | null, _p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await school.saveHouse(me, { id: id ?? undefined, name: str(f, "name"), color: str(f, "color") });
  });
}

export async function addSubjectAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await school.addSubject(me, str(f, "name"));
    return "Subject added.";
  });
}

export async function deleteSubjectAction(id: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await school.deleteSubject(me, id);
    return "Subject removed.";
  });
}

export async function addHolidayAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await school.addHoliday(me, { date: str(f, "date"), name: str(f, "name") });
    return "Holiday added.";
  });
}

export async function deleteHolidayAction(id: string): Promise<ActionState> {
  const me = await office();
  return run(async () => {
    await school.deleteHoliday(me, id);
    return "Holiday removed.";
  });
}
