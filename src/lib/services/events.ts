/**
 * Events and photo albums (R4). Upcoming events show date, time and venue (a reminder goes to
 * parents the day before); past events keep their album, year after year. Photos are resized on
 * upload (max 1600 px, ~200 KB) with a small thumbnail. Only photos the office approves
 * (is_public) can appear on the public website.
 */
import { and, asc, count, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import sharp from "sharp";
import { eventPhotos, events } from "@/db/schema";
import { withUser, type DB, type UserContext } from "@/lib/db";
import { deleteFile, MB, putFile, sniff, type Upload } from "@/lib/storage";
import { audit, clean, isStaff, mapPgErrors, ServiceError, staffTx } from "./common";
import { websiteSchoolId } from "./school";

export type EventInput = { title: string; description?: string | null; venue?: string | null; startsAt: Date; endsAt?: Date | null; showOnWebsite?: boolean };

function check(i: EventInput) {
  if (!clean(i.title)) throw new ServiceError("invalid", "Title is required.");
  if (!(i.startsAt instanceof Date) || Number.isNaN(i.startsAt.getTime())) throw new ServiceError("invalid", "Start date and time are required.");
  if (i.endsAt && i.endsAt < i.startsAt) throw new ServiceError("invalid", "The event cannot end before it starts.");
}

export async function createEvent(user: UserContext, i: EventInput) {
  check(i);
  return staffTx(user, async (tx) => {
    const [e] = await tx
      .insert(events)
      .values({ schoolId: user.schoolId, title: clean(i.title)!, description: clean(i.description), venue: clean(i.venue), startsAt: i.startsAt, endsAt: i.endsAt ?? null, showOnWebsite: i.showOnWebsite ?? false, createdBy: user.id })
      .returning({ id: events.id });
    await audit(tx, user, "event.create", "event", e.id, { title: i.title });
    return e.id;
  });
}

export async function updateEvent(user: UserContext, id: string, i: EventInput) {
  check(i);
  return staffTx(user, async (tx) => {
    const r = await tx
      .update(events)
      .set({ title: clean(i.title)!, description: clean(i.description), venue: clean(i.venue), startsAt: i.startsAt, endsAt: i.endsAt ?? null, showOnWebsite: i.showOnWebsite ?? false, reminderSentAt: null })
      .where(eq(events.id, id))
      .returning({ id: events.id });
    if (!r.length) throw new ServiceError("not_found", "Event not found.");
    await audit(tx, user, "event.update", "event", id);
  });
}

export async function deleteEvent(user: UserContext, id: string) {
  const keys = await staffTx(user, async (tx) => {
    const photos = await tx.select({ f: eventPhotos.fileKey, t: eventPhotos.thumbKey }).from(eventPhotos).where(eq(eventPhotos.eventId, id));
    const r = await tx.delete(events).where(eq(events.id, id)).returning({ title: events.title });
    if (!r.length) throw new ServiceError("not_found", "Event not found.");
    await audit(tx, user, "event.delete", "event", id, { title: r[0].title, photos: photos.length });
    return photos.flatMap((p) => [p.f, p.t]);
  });
  await Promise.all(keys.map((k) => deleteFile(k)));
}

export async function listEvents(user: UserContext, when: "upcoming" | "past" | "all" = "all") {
  return withUser(user, async (tx) => {
    const now = new Date();
    const rows = await tx
      .select({
        id: events.id,
        title: events.title,
        venue: events.venue,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        showOnWebsite: events.showOnWebsite,
        coverPhotoId: events.coverPhotoId,
        photos: sql<number>`(select count(*) from event_photos p where p.event_id = "events"."id")`.mapWith(Number),
      })
      .from(events)
      .where(when === "upcoming" ? gt(events.startsAt, now) : when === "past" ? lte(events.startsAt, now) : undefined)
      .orderBy(when === "upcoming" ? asc(events.startsAt) : desc(events.startsAt));
    return rows;
  });
}

export async function getEvent(user: UserContext, id: string) {
  return withUser(user, async (tx) => {
    const [e] = await tx.select().from(events).where(eq(events.id, id));
    if (!e) throw new ServiceError("not_found", "Event not found.");
    const photos = await tx
      .select({ id: eventPhotos.id, width: eventPhotos.width, height: eventPhotos.height, isPublic: eventPhotos.isPublic, uploadedBy: eventPhotos.uploadedBy, createdAt: eventPhotos.createdAt })
      .from(eventPhotos)
      .where(eq(eventPhotos.eventId, id))
      .orderBy(asc(eventPhotos.createdAt));
    return { ...e, photos };
  });
}

const MAX_PHOTOS = 30;

/** Upload photos (office or teachers). Each is checked, auto-rotated, resized and re-encoded (removes location data). */
export async function addPhotos(user: UserContext, eventId: string, files: Upload[]) {
  if (!isStaff(user.role) && user.role !== "teacher") throw new ServiceError("forbidden", "Only the office and teachers can add photos.");
  if (!files.length) throw new ServiceError("invalid", "Choose some photos.");
  if (files.length > MAX_PHOTOS) throw new ServiceError("invalid", `Upload at most ${MAX_PHOTOS} photos at a time.`);
  const prepared: { full: { data: Buffer; info: { width: number; height: number } }; thumb: Buffer }[] = [];
  for (const f of files) {
    if (f.data.length > 15 * MB) throw new ServiceError("invalid", `${f.name} is larger than 15 MB.`);
    const kind = sniff(f.data);
    if (kind !== "jpg" && kind !== "png" && kind !== "webp") throw new ServiceError("invalid", `${f.name} is not a JPG, PNG or WebP photo.`);
    const img = sharp(f.data, { failOn: "error" }).rotate();
    const full = await img.clone().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    const thumb = await img.clone().resize({ width: 400, height: 400, fit: "cover" }).jpeg({ quality: 70 }).toBuffer();
    prepared.push({ full, thumb });
  }
  return mapPgErrors(() =>
    withUser(user, async (tx) => {
      const [e] = await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId));
      if (!e) throw new ServiceError("not_found", "Event not found.");
      const ids: string[] = [];
      for (const p of prepared) {
        const id = crypto.randomUUID();
        const fileKey = `events/${eventId}/${id}.jpg`;
        const thumbKey = `events/${eventId}/${id}_t.jpg`;
        await putFile(fileKey, p.full.data, "image/jpeg");
        await putFile(thumbKey, p.thumb, "image/jpeg");
        await tx.insert(eventPhotos).values({ id, eventId, fileKey, thumbKey, width: p.full.info.width, height: p.full.info.height, uploadedBy: user.id });
        ids.push(id);
      }
      const [{ n }] = await tx.select({ n: count() }).from(eventPhotos).where(eq(eventPhotos.eventId, eventId));
      if (isStaff(user.role)) await tx.update(events).set({ coverPhotoId: sql`coalesce(${events.coverPhotoId}, ${ids[0]}::uuid)` }).where(eq(events.id, eventId));
      await audit(tx, user, "event.photos_add", "event", eventId, { added: ids.length, total: n });
      return ids;
    }),
  );
}

/** Approve (or withdraw) photos for the public website. Office only. */
export async function setPhotosPublic(user: UserContext, photoIds: string[], isPublic: boolean) {
  if (!photoIds.length) return 0;
  return staffTx(user, async (tx) => {
    const r = await tx.update(eventPhotos).set({ isPublic }).where(inArray(eventPhotos.id, photoIds)).returning({ id: eventPhotos.id, eventId: eventPhotos.eventId });
    if (r.length) await audit(tx, user, isPublic ? "event.photos_public" : "event.photos_private", "event", r[0].eventId, { photos: r.length });
    return r.length;
  });
}

export async function setCover(user: UserContext, eventId: string, photoId: string) {
  return staffTx(user, async (tx) => {
    const [p] = await tx.select({ id: eventPhotos.id }).from(eventPhotos).where(and(eq(eventPhotos.id, photoId), eq(eventPhotos.eventId, eventId)));
    if (!p) throw new ServiceError("not_found", "Photo not found in this event.");
    await tx.update(events).set({ coverPhotoId: photoId }).where(eq(events.id, eventId));
  });
}

export async function deletePhoto(user: UserContext, photoId: string) {
  const keys = await mapPgErrors(() =>
    withUser(user, async (tx) => {
      const r = await tx.delete(eventPhotos).where(eq(eventPhotos.id, photoId)).returning({ f: eventPhotos.fileKey, t: eventPhotos.thumbKey, eventId: eventPhotos.eventId });
      if (!r.length) throw new ServiceError("not_found", "Photo not found (teachers can remove only their own).");
      await tx.update(events).set({ coverPhotoId: null }).where(and(eq(events.id, r[0].eventId), eq(events.coverPhotoId, photoId)));
      await audit(tx, user, "event.photo_delete", "event", r[0].eventId);
      return [r[0].f, r[0].t];
    }),
  );
  await Promise.all(keys.map((k) => deleteFile(k)));
}

/** Public website gallery: events marked for the website with their approved photos only. */
export async function publicGallery(db: DB) {
  const schoolId = await websiteSchoolId(db);
  if (!schoolId) return [];
  const list = await db.select().from(events).where(and(eq(events.schoolId, schoolId), eq(events.showOnWebsite, true))).orderBy(desc(events.startsAt));
  if (!list.length) return [];
  const photos = await db
    .select({ id: eventPhotos.id, eventId: eventPhotos.eventId, width: eventPhotos.width, height: eventPhotos.height })
    .from(eventPhotos)
    .where(and(inArray(eventPhotos.eventId, list.map((e) => e.id)), eq(eventPhotos.isPublic, true)));
  return list.map((e) => ({ id: e.id, title: e.title, venue: e.venue, startsAt: e.startsAt, description: e.description, photos: photos.filter((p) => p.eventId === e.id) }));
}
