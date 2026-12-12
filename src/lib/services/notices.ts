/**
 * Notices (R3): office for the whole school or chosen classes, teachers for their own classes.
 * English is required; Hindi and Gujarati are optional (parents see their language, else English).
 * A notice is a draft until published; a future publish time schedules it (hourly job sends it).
 */
import { and, desc, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { noticeReads, notices, type Language, type NoticeCategory } from "@/db/schema";
import { withUser, type DB, type UserContext } from "@/lib/db";
import { deleteFile, MB, putFile, sniff, cleanFileName, type Upload } from "@/lib/storage";
import { noticeAlerts, noticeText } from "@/lib/notifications/alerts";
import { audit, clean, isStaff, mapPgErrors, ServiceError } from "./common";
import { websiteSchoolId } from "./school";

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
  /** office only: shown above other notices */
  pinned?: boolean;
  /** hidden from parents' lists after this time */
  expiresAt?: Date | null;
};

function check(i: Omit<NoticeInput, "publish" | "attachment"> & { publish?: NoticeInput["publish"]; attachment?: Upload | null }, user: UserContext) {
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
  if (user.role === "teacher" && i.pinned) throw new ServiceError("forbidden", "Only the office can pin notices.");
  if (i.expiresAt) {
    if (Number.isNaN(i.expiresAt.getTime())) throw new ServiceError("invalid", "Expiry date is not valid.");
    const from = i.publish instanceof Date ? i.publish : new Date();
    if (i.expiresAt <= from) throw new ServiceError("invalid", "The notice must expire after it is published.");
  }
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
          pinned: i.pinned ?? false,
          expiresAt: i.expiresAt ?? null,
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

export type NoticeUpdate = Omit<NoticeInput, "publish" | "attachment"> & {
  /** "keep" (default) leaves the PDF as it is */
  attachment?: Upload | "keep" | "remove";
};

/**
 * Edit a notice (NOT-10). Parents are not alerted again for an edit; a published notice simply shows
 * the new text. Teachers can edit only their own notices (RLS).
 */
export async function updateNotice(user: UserContext, id: string, i: NoticeUpdate) {
  writer(user);
  const upload = i.attachment && i.attachment !== "keep" && i.attachment !== "remove" ? i.attachment : null;
  check({ ...i, attachment: upload }, user);
  const oldKey = await mapPgErrors(() =>
    withUser(user, async (tx) => {
      const [cur] = await tx.select().from(notices).where(eq(notices.id, id));
      if (!cur) throw new ServiceError("not_found", "Notice not found.");
      if (i.expiresAt && cur.publishAt && i.expiresAt <= cur.publishAt) throw new ServiceError("invalid", "The notice must expire after it is published.");
      let attachmentKey = cur.attachmentKey;
      let attachmentName = cur.attachmentName;
      if (upload) {
        attachmentName = cleanFileName(upload.name.endsWith(".pdf") ? upload.name : `${upload.name}.pdf`);
        attachmentKey = `notices/${id}/${Date.now()}-${attachmentName}`;
        await putFile(attachmentKey, upload.data, "application/pdf");
      } else if (i.attachment === "remove") {
        attachmentKey = null;
        attachmentName = null;
      }
      const r = await tx
        .update(notices)
        .set({
          category: i.category,
          titleEn: clean(i.titleEn)!,
          bodyEn: clean(i.bodyEn)!,
          titleHi: clean(i.titleHi),
          bodyHi: clean(i.bodyHi),
          titleGu: clean(i.titleGu),
          bodyGu: clean(i.bodyGu),
          targetClassIds: i.targetClassIds ?? [],
          showOnWebsite: i.showOnWebsite ?? false,
          pinned: i.pinned ?? false,
          expiresAt: i.expiresAt ?? null,
          attachmentKey,
          attachmentName,
        })
        .where(eq(notices.id, id))
        .returning({ id: notices.id });
      if (!r.length) throw new ServiceError("not_found", "Notice not found (teachers can edit only their own).");
      await audit(tx, user, "notice.update", "notice", id, { attachment: upload ? "replaced" : i.attachment === "remove" ? "removed" : "kept" });
      return attachmentKey !== cur.attachmentKey ? cur.attachmentKey : null;
    }),
  );
  if (oldKey) await deleteFile(oldKey);
}

/** Take a published notice back to draft (hidden from parents and the website). */
export async function unpublishNotice(user: UserContext, id: string) {
  writer(user);
  return mapPgErrors(() =>
    withUser(user, async (tx) => {
      const r = await tx.update(notices).set({ publishAt: null }).where(and(eq(notices.id, id), isNotNull(notices.publishAt))).returning({ id: notices.id });
      if (!r.length) throw new ServiceError("invalid", "Notice not found or not published.");
      await audit(tx, user, "notice.unpublish", "notice", id);
    }),
  );
}

/** Record that the user opened a notice (read count). Safe to call repeatedly. */
export async function markNoticeRead(user: UserContext, id: string) {
  return withUser(user, async (tx) => {
    const [visible] = await tx.select({ id: notices.id }).from(notices).where(eq(notices.id, id));
    if (!visible) throw new ServiceError("not_found", "Notice not found.");
    await tx.insert(noticeReads).values({ noticeId: id, userId: user.id }).onConflictDoNothing();
  });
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
  pinned: boolean;
  expiresAt: Date | null;
  /** has this user opened it */
  read: boolean;
  /** staff and the notice's author: how many people opened it */
  readCount: number | null;
  publishAt: Date | null;
  createdBy: string;
  createdAt: Date;
  translations: Language[];
};

/**
 * Notices the user may see (RLS), in their language. Parents get pinned notices first and no expired
 * ones; staff and teachers also see drafts, scheduled and expired notices (their own, for teachers).
 */
export async function listNotices(user: UserContext, locale: Language, filter: { category?: NoticeCategory; limit?: number; id?: string } = {}): Promise<NoticeRow[]> {
  const parent = user.role === "parent" && !filter.id; // an old alert still opens an expired notice
  return withUser(user, async (tx) => {
    const found = await tx
      .select({
        n: notices,
        read: sql<boolean>`exists (select 1 from notice_reads r where r.notice_id = "notices"."id" and r.user_id = ${user.id})`,
        readCount: sql<number>`(select count(*) from notice_reads r where r.notice_id = "notices"."id")`.mapWith(Number),
      })
      .from(notices)
      .where(and(filter.id ? eq(notices.id, filter.id) : undefined, filter.category ? eq(notices.category, filter.category) : undefined, parent ? or(isNull(notices.expiresAt), gt(notices.expiresAt, new Date())) : undefined))
      .orderBy(...(parent ? [desc(notices.pinned)] : []), sql`${notices.publishAt} desc nulls first`, desc(notices.createdAt))
      .limit(filter.limit ?? 100);
    return found.map(({ n, read, readCount }) => ({
      id: n.id,
      category: n.category,
      ...noticeText(n, locale),
      hasAttachment: !!n.attachmentKey,
      attachmentName: n.attachmentName,
      targetClassIds: n.targetClassIds,
      showOnWebsite: n.showOnWebsite,
      pinned: n.pinned,
      expiresAt: n.expiresAt,
      read,
      readCount: isStaff(user.role) || n.createdBy === user.id ? readCount : null,
      publishAt: n.publishAt,
      createdBy: n.createdBy,
      createdAt: n.createdAt,
      translations: (["en", n.titleHi ? "hi" : null, n.titleGu ? "gu" : null] as (Language | null)[]).filter((x): x is Language => !!x),
    }));
  });
}

export async function getNotice(user: UserContext, id: string, locale: Language) {
  const [n] = await listNotices(user, locale, { id, limit: 1 });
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
  const schoolId = await websiteSchoolId(db);
  if (!schoolId) return [];
  return db
    .select({ id: notices.id, category: notices.category, titleEn: notices.titleEn, bodyEn: notices.bodyEn, titleHi: notices.titleHi, bodyHi: notices.bodyHi, titleGu: notices.titleGu, bodyGu: notices.bodyGu, publishAt: notices.publishAt, attachmentName: notices.attachmentName })
    .from(notices)
    .where(and(eq(notices.schoolId, schoolId), eq(notices.showOnWebsite, true), isNotNull(notices.publishAt), lte(notices.publishAt, new Date()), or(isNull(notices.expiresAt), gt(notices.expiresAt, new Date()))))
    .orderBy(desc(notices.pinned), desc(notices.publishAt))
    .limit(limit);
}

/**
 * Notices sent report (REP-06): for each published notice, how many parents were alerted, how many
 * alerts reached a phone, how many failed, and how many people opened it.
 */
export async function noticeReport(user: UserContext, limit = 100) {
  if (!isStaff(user.role)) throw new ServiceError("forbidden", "Only the office can see this report.");
  return withUser(user, (tx) =>
    tx
      .select({
        id: notices.id,
        title: notices.titleEn,
        category: notices.category,
        publishAt: notices.publishAt,
        wholeSchool: sql<boolean>`cardinality(${notices.targetClassIds}) = 0`,
        classes: sql<number>`cardinality(${notices.targetClassIds})`.mapWith(Number),
        alerted: sql<number>`(select count(*) from notifications x where x.dedupe_key like 'notice:' || "notices"."id" || ':%')`.mapWith(Number),
        delivered: sql<number>`(select count(distinct d.notification_id) from notification_deliveries d join notifications x on x.id = d.notification_id where x.dedupe_key like 'notice:' || "notices"."id" || ':%' and d.status = 'sent')`.mapWith(Number),
        failed: sql<number>`(select count(distinct d.notification_id) from notification_deliveries d join notifications x on x.id = d.notification_id where x.dedupe_key like 'notice:' || "notices"."id" || ':%' and d.status = 'failed')`.mapWith(Number),
        reads: sql<number>`(select count(*) from notice_reads r where r.notice_id = "notices"."id")`.mapWith(Number),
      })
      .from(notices)
      .where(and(isNotNull(notices.publishAt), lte(notices.publishAt, new Date())))
      .orderBy(desc(notices.publishAt))
      .limit(limit),
  );
}

/** All language versions of a notice, for the edit form (RLS: whoever may see it). */
export async function getNoticeForEdit(user: UserContext, id: string) {
  const [n] = await withUser(user, (tx) => tx.select().from(notices).where(eq(notices.id, id)));
  if (!n) throw new ServiceError("not_found", "Notice not found.");
  return {
    id: n.id,
    category: n.category,
    titleEn: n.titleEn,
    bodyEn: n.bodyEn,
    titleHi: n.titleHi,
    bodyHi: n.bodyHi,
    titleGu: n.titleGu,
    bodyGu: n.bodyGu,
    targetClassIds: n.targetClassIds,
    attachmentName: n.attachmentName,
    showOnWebsite: n.showOnWebsite,
    pinned: n.pinned,
    expiresAt: n.expiresAt ? new Date(n.expiresAt.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : null,
    createdBy: n.createdBy,
    publishAt: n.publishAt,
  };
}
