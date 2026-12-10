/**
 * Bulk import from CSV or Excel (office only), in two steps:
 *   1. preview: parse + validate every row, store the clean result in Redis for 1 hour, show a report.
 *   2. commit:  apply the stored rows in ONE transaction (all or nothing).
 * A file with any error cannot be committed: the office fixes the sheet and uploads again.
 *
 * Students: matched by admission number (existing students are updated, new ones created).
 * Parents:  matched by mobile number, so siblings get one shared login automatically.
 * New accounts get no usable password until the office prints login slips.
 */
import { inCurrentYear } from "@/lib/year";
import { randomBytes } from "node:crypto";
import { parse as parseCsv } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { classes, houses, students, subjects, teacherAssignments, users, type Language } from "@/db/schema";
import { withUser, type Tx, type UserContext } from "@/lib/db";
import { redis } from "@/lib/redis";
import { assertStaff, audit, clean, ServiceError, staffTx } from "./common";
import { insertAccount, normalizeEmail, normalizePhone } from "./accounts";
import { assignTeacher, className } from "./classes";
import { cleanStudent, linkGuardianTx, type GuardianInput } from "./students";

export type ImportKind = "students" | "teachers";
const TTL_SECONDS = 3600;
const MAX_ROWS = 3000;

export const TEMPLATES: Record<ImportKind, { headers: string[]; example: string[][] }> = {
  students: {
    headers: [
      "admission_no", "roll_no", "first_name", "last_name", "class", "house", "dob", "blood_group", "address",
      "father_name", "father_mobile", "mother_name", "mother_mobile", "guardian_name", "guardian_mobile", "language",
    ],
    example: [
      ["PGV/2026/101", "1", "Aarav", "Patel", "7-B", "Blue", "2014-05-21", "B+", "Mira Road (E)", "Rajesh Patel", "9800000011", "Meena Patel", "9800000012", "", "", "gu"],
      ["PGV/2026/102", "2", "Diya", "Shah", "7-B", "Red", "21/08/2014", "O+", "", "Amit Shah", "9811111111", "", "", "", "", "en"],
    ],
  },
  teachers: {
    headers: ["name", "mobile", "email", "subject", "class_teacher_of", "teaches"],
    example: [
      ["Mrs. Kavita Shah", "9800000001", "", "English", "7-B", "7-B:English; 9-A:English"],
      ["Mr. Nilesh Patel", "9800000002", "", "Maths", "", "7-B:Maths; 6-C:Maths"],
    ],
  },
};

export function templateCsv(kind: ImportKind): string {
  const t = TEMPLATES[kind];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [t.headers, ...t.example].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

// ---------- Parsing ----------

const normHeader = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Turn an uploaded CSV/XLSX file into rows keyed by normalised header. */
export async function parseSheet(buf: Buffer, filename: string): Promise<Record<string, string>[]> {
  let matrix: string[][];
  if (/\.xlsx$/i.test(filename)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new ServiceError("invalid", "The Excel file has no sheets.");
    matrix = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(row.getCell(c).value));
      matrix.push(cells);
    });
  } else if (/\.(csv|txt)$/i.test(filename)) {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    try {
      matrix = parseCsv(text, { relax_column_count: true, skip_empty_lines: true, trim: true });
    } catch {
      throw new ServiceError("invalid", "Could not read the CSV file. Save it again as CSV (UTF-8) and retry.");
    }
  } else {
    throw new ServiceError("invalid", "Upload a .csv or .xlsx file.");
  }
  if (matrix.length < 2) throw new ServiceError("invalid", "The file has no data rows.");
  if (matrix.length - 1 > MAX_ROWS) throw new ServiceError("invalid", `Too many rows (max ${MAX_ROWS}). Split the file.`);
  const headers = matrix[0].map(normHeader);
  return matrix
    .slice(1)
    .filter((r) => r.some((c) => String(c ?? "").trim()))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? "").trim()])));
}

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text;
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((p) => p.text).join("");
    return "";
  }
  return String(v);
}

/** Accepts 2014-05-21, 21/05/2014, 21-05-2014, 21.05.2014 (Indian day-first). */
export function parseDate(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [+match[1], +match[2], +match[3]];
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [d, m, y] = [+match[1], +match[2], +match[3]];
  else throw new ServiceError("invalid", `"${s}" is not a date (use DD/MM/YYYY).`);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw new ServiceError("invalid", `"${s}" is not a real date.`);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const LANG: Record<string, Language> = { en: "en", english: "en", hi: "hi", hindi: "hi", gu: "gu", gujarati: "gu" };

// ---------- Preview ----------

export type RowReport = { line: number; label: string; action: "create" | "update"; errors: string[]; notes: string[] };

export type StudentRow = {
  existingId: string | null;
  student: ReturnType<typeof cleanStudent>;
  guardians: GuardianInput[];
};
export type TeacherRow = {
  existingId: string | null;
  name: string;
  phone: string;
  email: string | null;
  title: string | null;
  classTeacherOf: string | null;
  teaches: { classId: string; subjectId: string | null }[];
};

type Stored = { kind: ImportKind; userId: string; schoolId: string; rows: StudentRow[] | TeacherRow[] };

export type Preview = {
  token: string | null;
  kind: ImportKind;
  total: number;
  creates: number;
  updates: number;
  errorCount: number;
  rows: RowReport[];
  newParents?: number;
};

const key = (token: string) => `import:${token}`;

/** Load lookup tables once per preview. */
async function lookups(tx: Tx) {
  const classRows = await tx.select({ id: classes.id, grade: classes.grade, section: classes.section, classTeacherId: classes.classTeacherId }).from(classes).where(inCurrentYear());
  const houseRows = await tx.select({ id: houses.id, name: houses.name, color: houses.color }).from(houses);
  const subjectRows = await tx.select({ id: subjects.id, name: subjects.name }).from(subjects);
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "");
  return {
    classByName: new Map(classRows.map((c) => [norm(className(c)), c])),
    house: (v: string) => houseRows.find((h) => norm(h.name) === norm(v) || norm(h.color) === norm(v) || norm(`${h.name}house`) === norm(v)),
    subject: (v: string) => subjectRows.find((s) => norm(s.name) === norm(v)),
    norm,
  };
}

export async function previewImport(user: UserContext, kind: ImportKind, data: Record<string, string>[]): Promise<Preview> {
  assertStaff(user);
  const missing = TEMPLATES[kind].headers.filter((h) => ["admission_no", "roll_no", "first_name", "last_name", "class", "name", "mobile"].includes(h) && !(h in (data[0] ?? {})));
  if (missing.length) throw new ServiceError("invalid", `Missing column(s): ${missing.join(", ")}. Download the template to see the expected columns.`);
  return withUser(user, async (tx) => (kind === "students" ? previewStudents(tx, user, data) : previewTeachers(tx, user, data)));
}

async function previewStudents(tx: Tx, user: UserContext, data: Record<string, string>[]): Promise<Preview> {
  const L = await lookups(tx);
  const existing = await tx
    .select({ id: students.id, admissionNo: students.admissionNo, classId: students.classId, rollNo: students.rollNo, status: students.status })
    .from(students);
  const byAdm = new Map(existing.map((s) => [s.admissionNo.toLowerCase(), s]));
  const phoneOwners = new Map(
    (await tx.select({ id: users.id, phone: users.phone, role: users.role, name: users.name }).from(users)).filter((u) => u.phone).map((u) => [u.phone!, u]),
  );

  const reports: RowReport[] = [];
  const out: StudentRow[] = [];
  const seenAdm = new Map<string, number>();
  const rollTaken = new Map<string, string>(); // classId:roll -> admission no (final state)
  for (const s of existing) if (s.status === "active") rollTaken.set(`${s.classId}:${s.rollNo}`, s.admissionNo.toLowerCase());
  const newPhones = new Set<string>();

  data.forEach((r, i) => {
    const line = i + 2; // header is line 1
    const errors: string[] = [];
    const notes: string[] = [];
    const label = `${r.first_name ?? ""} ${r.last_name ?? ""}`.trim() || `(row ${line})`;
    const adm = (r.admission_no ?? "").trim();
    const prev = byAdm.get(adm.toLowerCase());
    const report: RowReport = { line, label, action: prev ? "update" : "create", errors, notes };
    reports.push(report);

    if (adm && seenAdm.has(adm.toLowerCase())) errors.push(`Admission no. ${adm} is repeated (also on line ${seenAdm.get(adm.toLowerCase())}).`);
    seenAdm.set(adm.toLowerCase(), line);

    const cls = r.class ? L.classByName.get(L.norm(r.class)) : undefined;
    if (!r.class) errors.push("Class is missing.");
    else if (!cls) errors.push(`Class "${r.class}" does not exist. Create it first (Classes page).`);
    let houseId: string | null = null;
    if (r.house) {
      const h = L.house(r.house);
      if (!h) errors.push(`House "${r.house}" not found.`);
      else houseId = h.id;
    }

    let student: StudentRow["student"] | null = null;
    try {
      student = cleanStudent({
        admissionNo: adm,
        rollNo: r.roll_no,
        firstName: r.first_name,
        lastName: r.last_name,
        classId: cls?.id ?? "pending",
        houseId,
        dob: r.dob ? parseDate(r.dob) : null,
        bloodGroup: r.blood_group,
        address: r.address,
      });
    } catch (e) {
      errors.push(e instanceof ServiceError ? e.message : "Invalid row.");
    }

    if (student && cls) {
      const k = `${cls.id}:${student.rollNo}`;
      const holder = rollTaken.get(k);
      if (holder && holder !== adm.toLowerCase()) errors.push(`Roll ${student.rollNo} in ${r.class} is already used (admission no. ${holder.toUpperCase()}).`);
      else {
        if (prev && prev.status === "active") rollTaken.delete(`${prev.classId}:${prev.rollNo}`);
        rollTaken.set(k, adm.toLowerCase());
      }
      if (prev && prev.classId !== cls.id) notes.push(`Moves to class ${r.class}.`);
    }

    const language = r.language ? LANG[r.language.trim().toLowerCase()] : "en";
    if (r.language && !language) errors.push(`Language "${r.language}" should be en, hi or gu.`);

    const guardians: GuardianInput[] = [];
    for (const rel of ["father", "mother", "guardian"] as const) {
      const name = clean(r[`${rel}_name`]);
      const mobile = clean(r[`${rel}_mobile`]);
      if (!name && !mobile) continue;
      if (!mobile) {
        errors.push(`${cap(rel)}'s mobile is missing.`);
        continue;
      }
      let phone: string | null = null;
      try {
        phone = normalizePhone(mobile);
      } catch (e) {
        errors.push(`${cap(rel)}'s mobile: ${(e as ServiceError).message}`);
        continue;
      }
      const owner = phoneOwners.get(phone!);
      if (owner && owner.role !== "parent") {
        errors.push(`${cap(rel)}'s mobile ${phone} belongs to a ${owner.role} account (${owner.name}).`);
        continue;
      }
      if (owner) notes.push(`${cap(rel)} already has a login (${owner.name}): will be linked.`);
      else if (newPhones.has(phone!)) notes.push(`${cap(rel)} is shared with a sibling above.`);
      else newPhones.add(phone!);
      guardians.push({ relation: rel, name: name ?? `${cap(rel)} of ${label}`, phone: phone!, preferredLanguage: language ?? "en" });
    }
    if (!guardians.length && !errors.some((e) => e.includes("mobile"))) errors.push("Add at least one parent mobile number.");
    if (new Set(guardians.map((g) => g.phone)).size !== guardians.length) errors.push("The same mobile number is given twice for this student.");

    if (!errors.length && student) out.push({ existingId: prev?.id ?? null, student, guardians });
  });

  return store(user, "students", reports, out, { newParents: newPhones.size });
}

async function previewTeachers(tx: Tx, user: UserContext, data: Record<string, string>[]): Promise<Preview> {
  const L = await lookups(tx);
  const everyone = await tx.select({ id: users.id, phone: users.phone, email: users.email, role: users.role, name: users.name }).from(users);
  const byPhone = new Map(everyone.filter((u) => u.phone).map((u) => [u.phone!, u]));
  const reports: RowReport[] = [];
  const out: TeacherRow[] = [];
  const seenPhone = new Map<string, number>();
  const ctTaken = new Map<string, number>();

  data.forEach((r, i) => {
    const line = i + 2;
    const errors: string[] = [];
    const notes: string[] = [];
    const name = clean(r.name);
    let phone: string | null = null;
    let email: string | null = null;
    try {
      phone = normalizePhone(r.mobile);
      email = normalizeEmail(r.email);
    } catch (e) {
      errors.push((e as ServiceError).message);
    }
    const prev = phone ? byPhone.get(phone) : undefined;
    reports.push({ line, label: name ?? `(row ${line})`, action: prev ? "update" : "create", errors, notes });
    if (!name) errors.push("Name is missing.");
    if (!phone && !errors.length) errors.push("Mobile is missing.");
    if (prev && prev.role !== "teacher") errors.push(`Mobile ${phone} belongs to a ${prev.role} account (${prev.name}).`);
    if (phone && seenPhone.has(phone)) errors.push(`Mobile ${phone} is repeated (also on line ${seenPhone.get(phone)}).`);
    if (phone) seenPhone.set(phone, line);

    let classTeacherOf: string | null = null;
    if (clean(r.class_teacher_of)) {
      const c = L.classByName.get(L.norm(r.class_teacher_of));
      if (!c) errors.push(`Class "${r.class_teacher_of}" does not exist.`);
      else if (ctTaken.has(c.id)) errors.push(`${r.class_teacher_of} already has a class teacher on line ${ctTaken.get(c.id)}.`);
      else {
        ctTaken.set(c.id, line);
        classTeacherOf = c.id;
        if (c.classTeacherId && c.classTeacherId !== prev?.id) notes.push(`Replaces the current class teacher of ${r.class_teacher_of}.`);
      }
    }

    const teaches: TeacherRow["teaches"] = [];
    for (const part of (r.teaches ?? "").split(/[;\n]/).map((p) => p.trim()).filter(Boolean)) {
      const [clsName, subjName] = part.split(":").map((p) => p.trim());
      const c = L.classByName.get(L.norm(clsName));
      if (!c) {
        errors.push(`Class "${clsName}" in "teaches" does not exist.`);
        continue;
      }
      let subjectId: string | null = null;
      if (subjName) {
        const s = L.subject(subjName);
        if (!s) {
          errors.push(`Subject "${subjName}" not found. Add it on the Settings page first.`);
          continue;
        }
        subjectId = s.id;
      }
      teaches.push({ classId: c.id, subjectId });
    }

    if (!errors.length) out.push({ existingId: prev?.id ?? null, name: name!, phone: phone!, email, title: clean(r.subject), classTeacherOf, teaches });
  });
  return store(user, "teachers", reports, out, {});
}

function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}

async function store(user: UserContext, kind: ImportKind, reports: RowReport[], rows: StudentRow[] | TeacherRow[], extra: { newParents?: number }): Promise<Preview> {
  const errorCount = reports.filter((r) => r.errors.length).length;
  let token: string | null = null;
  if (!errorCount && rows.length) {
    token = randomBytes(16).toString("hex");
    const payload: Stored = { kind, userId: user.id, schoolId: user.schoolId, rows };
    await redis.set(key(token), JSON.stringify(payload), "EX", TTL_SECONDS);
  }
  return {
    token,
    kind,
    total: reports.length,
    creates: reports.filter((r) => r.action === "create").length,
    updates: reports.filter((r) => r.action === "update").length,
    errorCount,
    rows: reports,
    ...extra,
  };
}

// ---------- Commit ----------

export type CommitResult = { kind: ImportKind; created: number; updated: number; newAccounts: number };

export async function commitImport(user: UserContext, token: string): Promise<CommitResult> {
  assertStaff(user);
  if (!/^[0-9a-f]{32}$/.test(token)) throw new ServiceError("invalid", "This import has expired. Upload the file again.");
  // GETDEL: a preview can be committed only once, even with a double click.
  const raw = await redis.getdel(key(token));
  if (!raw) throw new ServiceError("invalid", "This import has expired or was already saved. Upload the file again.");
  const stored = JSON.parse(raw) as Stored;
  if (stored.userId !== user.id || stored.schoolId !== user.schoolId) throw new ServiceError("forbidden", "This import belongs to someone else.");

  const result = await staffTx(user, async (tx) => {
    const res = stored.kind === "students" ? await commitStudents(tx, user, stored.rows as StudentRow[]) : await commitTeachers(tx, user, stored.rows as TeacherRow[]);
    await audit(tx, user, `import.${stored.kind}`, undefined, null, res);
    return res;
  });
  return { kind: stored.kind, ...result };
}

async function commitStudents(tx: Tx, user: UserContext, rows: StudentRow[]) {
  let created = 0;
  let updated = 0;
  let newAccounts = 0;
  // Roll numbers were checked against the final state in the preview.
  for (const r of rows) {
    let id = r.existingId;
    if (id) {
      await tx.update(students).set({ ...r.student, status: "active" }).where(eq(students.id, id));
      updated++;
    } else {
      const [s] = await tx.insert(students).values({ ...r.student, schoolId: user.schoolId }).returning({ id: students.id });
      id = s.id;
      created++;
    }
    for (const g of r.guardians) {
      const link = await linkGuardianTx(tx, user, id, g);
      if (link.createdAccount) newAccounts++;
    }
  }
  return { created, updated, newAccounts };
}

async function commitTeachers(tx: Tx, user: UserContext, rows: TeacherRow[]) {
  let created = 0;
  let updated = 0;
  for (const r of rows) {
    let id = r.existingId;
    if (id) {
      await tx.update(users).set({ name: r.name, email: r.email, title: r.title }).where(eq(users.id, id));
      updated++;
    } else {
      id = (await insertAccount(tx, user, { role: "teacher", name: r.name, phone: r.phone, email: r.email, title: r.title }, { withCode: false })).id;
      created++;
    }
    if (r.classTeacherOf) await tx.update(classes).set({ classTeacherId: id }).where(eq(classes.id, r.classTeacherOf));
    const have = await tx
      .select({ classId: teacherAssignments.classId, subjectId: teacherAssignments.subjectId })
      .from(teacherAssignments)
      .where(eq(teacherAssignments.teacherId, id));
    for (const a of r.teaches) {
      // re-importing the same sheet must not create duplicate assignments
      if (have.some((h) => h.classId === a.classId && h.subjectId === a.subjectId)) continue;
      await assignTeacher(tx, user, { teacherId: id, classId: a.classId, subjectId: a.subjectId });
      have.push(a);
    }
  }
  return { created, updated, newAccounts: created };
}
