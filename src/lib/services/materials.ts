/**
 * Study materials and homework, organised class → subject → chapter. Types: notes (PDF), video
 * (YouTube link), homework, test. Teachers post for their own classes (RLS), parents see their
 * children's classes. Posting can alert parents ("📝 New homework").
 */
import { and, asc, count, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { classes, materials, students, subjects, users, type MaterialType } from "@/db/schema";
import { withUser, type UserContext } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { cleanFileName, deleteFile, MB, putFile, sniff, type Upload } from "@/lib/storage";
import { audit, clean, isStaff, mapPgErrors, ServiceError } from "./common";
import { className } from "./classes";

export const MATERIAL_TYPES: MaterialType[] = ["notes", "video", "homework", "test"];
const YT = /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|embed\/|shorts\/)|youtu\.be\/)[\w-]{6,}/;

export type MaterialInput = {
  classId: string;
  subjectId: string;
  chapter?: string | null;
  title: string;
  description?: string | null;
  type: MaterialType;
  videoUrl?: string | null;
  dueDate?: string | null;
  file?: Upload | null;
};

export async function createMaterial(user: UserContext, i: MaterialInput) {
  if (!isStaff(user.role) && user.role !== "teacher") throw new ServiceError("forbidden", "Only teachers and the office can share materials.");
  if (!MATERIAL_TYPES.includes(i.type)) throw new ServiceError("invalid", "Choose a type.");
  if (!clean(i.title)) throw new ServiceError("invalid", "Title is required.");
  const video = clean(i.videoUrl);
  if (i.type === "video" && (!video || !YT.test(video))) throw new ServiceError("invalid", "Paste a YouTube link (https://youtube.com/… or https://youtu.be/…).");
  if (i.type === "notes" && !i.file) throw new ServiceError("invalid", "Attach the notes file.");
  if (i.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate)) throw new ServiceError("invalid", "Due date is not valid.");
  if (i.file) {
    if (i.file.data.length > 15 * MB) throw new ServiceError("invalid", "The file must be under 15 MB.");
    if (!sniff(i.file.data)) throw new ServiceError("invalid", "Attach a PDF, photo, Word or PowerPoint file.");
  }
  return mapPgErrors(() =>
    withUser(user, async (tx) => {
      const [m] = await tx
        .insert(materials)
        .values({
          schoolId: user.schoolId,
          classId: i.classId,
          subjectId: i.subjectId,
          chapter: clean(i.chapter),
          title: clean(i.title)!,
          description: clean(i.description),
          type: i.type,
          videoUrl: i.type === "video" ? video : null,
          dueDate: i.type === "homework" || i.type === "test" ? (i.dueDate ?? null) : null,
          uploadedBy: user.id,
        })
        .returning({ id: materials.id });
      if (i.file) {
        const name = cleanFileName(i.file.name);
        const key = `materials/${m.id}/${name}`;
        await putFile(key, i.file.data);
        await tx.update(materials).set({ fileKey: key, fileName: name }).where(eq(materials.id, m.id));
      }
      await audit(tx, user, "material.create", "material", m.id, { type: i.type, classId: i.classId });
      return m.id;
    }),
  ).catch((e) => {
    if (e instanceof ServiceError && e.code === "forbidden") throw new ServiceError("forbidden", "You can share materials only for your own classes.");
    throw e;
  });
}

/**
 * Edit a material (MAT-09). Class and subject stay as they are (delete and share again to move it).
 * A new file replaces the old one; teachers can edit only their own uploads (RLS).
 */
export async function updateMaterial(
  user: UserContext,
  id: string,
  i: { chapter?: string | null; title: string; description?: string | null; videoUrl?: string | null; dueDate?: string | null; file?: Upload | null },
) {
  if (!isStaff(user.role) && user.role !== "teacher") throw new ServiceError("forbidden", "Only teachers and the office can edit materials.");
  if (!clean(i.title)) throw new ServiceError("invalid", "Title is required.");
  if (i.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate)) throw new ServiceError("invalid", "Due date is not valid.");
  if (i.file) {
    if (i.file.data.length > 15 * MB) throw new ServiceError("invalid", "The file must be under 15 MB.");
    if (!sniff(i.file.data)) throw new ServiceError("invalid", "Attach a PDF, photo, Word or PowerPoint file.");
  }
  const oldKey = await mapPgErrors(() =>
    withUser(user, async (tx) => {
      const [cur] = await tx.select().from(materials).where(eq(materials.id, id));
      if (!cur) throw new ServiceError("not_found", "Material not found.");
      const video = clean(i.videoUrl);
      if (cur.type === "video" && (!video || !YT.test(video))) throw new ServiceError("invalid", "Paste a YouTube link (https://youtube.com/… or https://youtu.be/…).");
      let fileKey = cur.fileKey;
      let fileName = cur.fileName;
      if (i.file) {
        fileName = cleanFileName(i.file.name);
        fileKey = `materials/${id}/${Date.now()}-${fileName}`;
        await putFile(fileKey, i.file.data);
      }
      const r = await tx
        .update(materials)
        .set({
          chapter: clean(i.chapter),
          title: clean(i.title)!,
          description: clean(i.description),
          videoUrl: cur.type === "video" ? video : null,
          dueDate: cur.type === "homework" || cur.type === "test" ? (i.dueDate ?? null) : null,
          fileKey,
          fileName,
        })
        .where(eq(materials.id, id))
        .returning({ id: materials.id });
      if (!r.length) throw new ServiceError("not_found", "Material not found (teachers can edit only their own).");
      await audit(tx, user, "material.update", "material", id, { file: i.file ? "replaced" : "kept" });
      return fileKey !== cur.fileKey ? cur.fileKey : null;
    }),
  );
  if (oldKey) await deleteFile(oldKey);
}

export async function deleteMaterial(user: UserContext, id: string) {
  const key = await mapPgErrors(() =>
    withUser(user, async (tx) => {
      const r = await tx.delete(materials).where(eq(materials.id, id)).returning({ key: materials.fileKey });
      if (!r.length) throw new ServiceError("not_found", "Material not found (teachers can remove only their own).");
      await audit(tx, user, "material.delete", "material", id);
      return r[0].key;
    }),
  );
  if (key) await deleteFile(key);
}

const cols = {
  id: materials.id,
  classId: materials.classId,
  grade: classes.grade,
  section: classes.section,
  subjectId: materials.subjectId,
  subject: subjects.name,
  chapter: materials.chapter,
  title: materials.title,
  description: materials.description,
  type: materials.type,
  fileName: materials.fileName,
  videoUrl: materials.videoUrl,
  dueDate: materials.dueDate,
  uploadedBy: users.name,
  uploadedById: materials.uploadedBy,
  createdAt: materials.createdAt,
};

export async function listMaterials(user: UserContext, f: { classId?: string; subjectId?: string; type?: MaterialType; limit?: number } = {}) {
  return withUser(user, async (tx) => {
    const rows = await tx
      .select(cols)
      .from(materials)
      .innerJoin(classes, eq(classes.id, materials.classId))
      .innerJoin(subjects, eq(subjects.id, materials.subjectId))
      .leftJoin(users, eq(users.id, materials.uploadedBy))
      .where(and(f.classId ? eq(materials.classId, f.classId) : undefined, f.subjectId ? eq(materials.subjectId, f.subjectId) : undefined, f.type ? eq(materials.type, f.type) : undefined))
      .orderBy(desc(materials.createdAt))
      .limit(f.limit ?? 200);
    return rows.map((r) => ({ ...r, className: className(r) }));
  });
}

export async function getMaterial(user: UserContext, id: string) {
  const [m] = await withUser(user, (tx) =>
    tx.select(cols).from(materials).innerJoin(classes, eq(classes.id, materials.classId)).innerJoin(subjects, eq(subjects.id, materials.subjectId)).leftJoin(users, eq(users.id, materials.uploadedBy)).where(eq(materials.id, id)),
  );
  if (!m) throw new ServiceError("not_found", "Material not found.");
  return { ...m, className: className(m) };
}

/** Subject grid for a class: files per subject. */
export async function subjectSummary(user: UserContext, classId: string) {
  return withUser(user, (tx) =>
    tx
      .select({ subjectId: subjects.id, subject: subjects.name, files: count() })
      .from(materials)
      .innerJoin(subjects, eq(subjects.id, materials.subjectId))
      .where(eq(materials.classId, classId))
      .groupBy(subjects.id, subjects.name)
      .orderBy(asc(subjects.name)),
  );
}

/** Parent: homework and tests due in the next 7 days, per child. */
export async function dueThisWeek(user: UserContext) {
  return withUser(user, async (tx) => {
    const kids = await tx.select({ id: students.id, firstName: students.firstName, classId: students.classId }).from(students).where(eq(students.status, "active"));
    if (!kids.length) return [];
    const today = todayIST();
    const in7 = new Date(Date.parse(today) + 7 * 86400_000).toISOString().slice(0, 10);
    const rows = await tx
      .select(cols)
      .from(materials)
      .innerJoin(classes, eq(classes.id, materials.classId))
      .innerJoin(subjects, eq(subjects.id, materials.subjectId))
      .leftJoin(users, eq(users.id, materials.uploadedBy))
      .where(and(inArray(materials.classId, kids.map((k) => k.classId)), gte(materials.dueDate, today), lte(materials.dueDate, in7)))
      .orderBy(asc(materials.dueDate));
    return rows.map((r) => ({ ...r, className: className(r), children: kids.filter((k) => k.classId === r.classId).map((k) => k.firstName) }));
  });
}
