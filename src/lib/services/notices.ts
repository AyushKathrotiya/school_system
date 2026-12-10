/**
 * Notices (R3): office for the whole school or chosen classes, teachers for their own classes.
 * English is required; Hindi and Gujarati are optional (parents see their language, else English).
 * A notice is a draft until published; a future publish time schedules it (hourly job sends it).
 */
import { and, desc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { notices, schools, type Language, type NoticeCategory } from "@/db/schema";
import { withUser, type DB, type UserContext } from "@/lib/db";
import { deleteFile, MB, putFile, sniff, cleanFileName, type Upload } from "@/lib/storage";
import { noticeAlerts, noticeText } from "@/lib/notifications/alerts";
import { audit, clean, isStaff, mapPgErrors, ServiceError } from "./common";

export const NOTICE_CATEGORIES: NoticeCategory[] = ["event", "exam", "holiday", "circular", "meeting", "admissions"];

export type NoticeInput = {
  category: NoticeCategory;
  titleEn: string;
  bodyEn: string;
  titleHi?: string | null;
  bodyHi?: string | null;
  titleGu?: string | null;
  bodyGu?: string | null;
  targetClassIds?: string[];
  showOnWebsite?: boolean;
  /** "now", "draft" or a future Date */
  publish: "now" | "draft" | Date;
  attachment?: Upload | null;
};

function check(i: NoticeInput, user: UserContext) {
  if (!NOTICE_CATEGORIES.includes(i.category)) throw new ServiceError("invalid", "Choose a category.");
  if (!clean(i.titleEn) || !clean(i.bodyEn)) throw new ServiceError("invalid", "English title and text are required.");
  if ((i.titleEn ?? "").length > 150) throw new ServiceError("invalid", "Keep the title under 150 characters.");
  if (user.role === "teacher" && !(i.targetClassIds ?? []).length) throw new ServiceError("invalid", "Choose at least one of your classes.");
  if (user.role === "teacher" && i.showOnWebsite) throw new ServiceError("forbidden", "Only the office can put notices on the website.");
  if (i.attachment) {
    if (i.attachment.data.length > 5 * MB) throw new ServiceError("invalid", "The PDF must be under 5 MB.");
    if (sniff(i.attachment.data) !== "pdf") throw new ServiceError("invalid", "Attach a PDF file.");
  }
  if (i.publish instanceof Date && Number.isNaN(i.publish.getTime())) throw new ServiceError("invalid", "Publish time is not valid.");
}

const writer = (user: UserContext) => {
  if (!isStaff(user.role) && user.role !== "teacher") throw new ServiceError("forbidden", "Only the office and teachers can post notices.");
};

/** Returns the id and whether parents should be alerted now (the caller queues it). */
export async function createNotice(user: UserContext, i: NoticeInput) {
  writer(user);
  check(i, user);
  const publishAt = i.publish === "now" ? new Date() : i.publish === "draft" ? null : i.publish;
  const id = await mapPgErrors(() =>
    withUser(user, async (tx) => {
      const [n] = await tx
        .insert(notices)
        .values({
          schoolId: user.schoolId,
          category: i.category,
          titleEn: clean(i.titleEn)!,
          bodyEn: clean(i.bodyEn)!,
          titleHi: clean(i.titleHi),
          bodyHi: clean(i.bodyHi),
          titleGu: clean(i.titleGu),
          bodyGu: clean(i.bodyGu),
          targetClassIds: i.targetClassIds ?? [],
          showOnWebsite: i.showOnWebsite ?? false,
          publishAt,
          createdBy: user.id,
        })
        .returning({ id: notices.id });
      if (i.attachment) {
        const name = cleanFileName(i.attachment.name.endsWith(".pdf") ? i.attachment.name : `${i.attachment.name}.pdf`);
        const key = `notices/${n.id}/${name}`;
        await putFile(key, i.attachment.data, "application/pdf");
        await tx.update(notices).set({ attachmentKey: key, attachmentName: name }).where(eq(notices.id, n.id));
      }
      await audit(tx, user, "notice.create", "notice", n.id, { category: i.category, classes: (i.targetClassIds ?? []).length, publish: publishAt?.toISOString() ?? "draft" });
      return n.id;
    }),
  );
  return { id, notifyNow: !!publishAt && publishAt <= new Date() };
}

export async function publishNotice(user: UserContext, id: string) {
  writer(user);
  return mapPgErrors(() =>
    withUser(user, async (tx) => {
      const r = await tx.update(notices).set({ publishAt: new Date() }).where(and(eq(notices.id, id), isNull(notices.publishAt))).returning({ id: notices.id });
      if (!r.length) throw new ServiceError("invalid", "Notice not found or already published.");
      await audit(tx, user, "notice.publish", "notice", id);
      return { notifyNow: true };
    }),
  );
}

export async function deleteNotice(user: UserContext, id: string) {
  writer(user);
  const key = await mapPgErrors(() =>
    withUser(user, async (tx) => {
      const r = await tx.delete(notices).where(eq(notices.id, id)).returning({ key: notices.attachmentKey, title: notices.titleEn });
      if (!r.length) throw new ServiceError("not_found", "Notice not found.");
      await audit(tx, user, "notice.delete", "notice", id, { title: r[0].title });
      return r[0].key;
    }),
  );
  if (key) await deleteFile(key);
}

export type NoticeRow = {
  id: string;
  category: NoticeCategory;
  title: string;
  body: string;
  hasAttachment: boolean;
  attachmentName: string | null;
  targetClassIds: string[];
  showOnWebsite: boolean;
  publishAt: Date | null;
  createdBy: string;
  createdAt: Date;
  translations: Language[];
};

/** Notices the user may see (RLS), in their language. Staff also see drafts and scheduled ones. */
export async function listNotices(user: UserContext, locale: Language, filter: { category?: NoticeCategory; limit?: number } = {}): Promise<NoticeRow[]> {
  return withUser(user, async (tx) => {
    const rows = await tx
      .select()
      .from(notices)
      .where(filter.category ? eq(notices.category, filter.category) : undefined)
      .orderBy(sql`${notices.publishAt} desc nulls first`, desc(notices.createdAt))
      .limit(filter.limit ?? 100);
    return rows.map((n) => ({
      id: n.id,
      category: n.category,
      ...noticeText(n, locale),
      hasAttachment: !!n.attachmentKey,
      attachmentName: n.attachmentName,
      targetClassIds: n.targetClassIds,
      showOnWebsite: n.showOnWebsite,
      publishAt: n.publishAt,
      createdBy: n.createdBy,
      createdAt: n.createdAt,
      translations: (["en", n.titleHi ? "hi" : null, n.titleGu ? "gu" : null] as (Language | null)[]).filter((x): x is Language => !!x),
    }));
  });
}

export async function getNotice(user: UserContext, id: string, locale: Language) {
  const [n] = (await listNotices(user, locale, { limit: 500 })).filter((x) => x.id === id);
  if (!n) throw new ServiceError("not_found", "Notice not found.");
  return n;
}

/** Hourly: alert parents about scheduled notices whose time has come. */
export async function runScheduledNotices(db: DB) {
  const due = await db.select({ id: notices.id }).from(notices).where(and(isNotNull(notices.publishAt), lte(notices.publishAt, new Date()), isNull(notices.notifiedAt)));
  let created = 0;
  for (const n of due) created += (await noticeAlerts(db, n.id)).created;
  return { notices: due.length, created };
}

/** Public website: published notices marked for the website (no login). */
export async function websiteNotices(db: DB, limit = 20) {
  const [school] = await db.select({ id: schools.id }).from(schools).limit(1);
  if (!school) return [];
  return db
    .select({ id: notices.id, category: notices.category, titleEn: notices.titleEn, bodyEn: notices.bodyEn, titleHi: notices.titleHi, bodyHi: notices.bodyHi, titleGu: notices.titleGu, bodyGu: notices.bodyGu, publishAt: notices.publishAt, attachmentName: notices.attachmentName })
    .from(notices)
    .where(and(eq(notices.schoolId, school.id), eq(notices.showOnWebsite, true), isNotNull(notices.publishAt), lte(notices.publishAt, new Date())))
    .orderBy(desc(notices.publishAt))
    .limit(limit);
}
