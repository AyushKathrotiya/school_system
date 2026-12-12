import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getEvent } from "@/lib/services/events";
import { ServiceError } from "@/lib/services/common";
import { isUuid } from "@/lib/ids";
import { eventPhotosAction } from "@/app/actions/office-content";
import { fmtDateTime, OfficeHeader, OfficePage } from "@/components/office/office-page";
import { EventEditToggle, PhotoManager, PhotoUpload } from "@/components/office/office-forms";
import { ConfirmAction } from "@/components/forms/delete-button";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";

export const metadata = { title: "Event" };
type P = Promise<{ id: string }>;

export default function Page({ params }: { params: P }) {
  return (
    <OfficePage>
      <Event params={params} />
    </OfficePage>
  );
}

/** Date → "YYYY-MM-DD" and "HH:MM" in India time, for the edit form. */
function ist(d: Date | null) {
  if (!d) return { date: null, time: null };
  const s = new Date(d.getTime() + 5.5 * 3600_000).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

async function Event({ params }: { params: P }) {
  const me = await requireUser(["admin", "principal"]);
  const { id } = await params;
  const e = isUuid(id) ? await getEvent(me, id).catch((err) => (err instanceof ServiceError ? null : Promise.reject(err))) : null;
  if (!e) return <Empty>Event not found.</Empty>;
  const s = ist(e.startsAt);
  const end = ist(e.endsAt);
  const shown = e.photos.filter((p) => p.isPublic).length;
  return (
    <>
      <OfficeHeader
        title={e.title}
        subtitle={
          <>
            <Link href="/admin/events" className="link">All events</Link> · {fmtDateTime(e.startsAt)}
            {e.venue ? ` · ${e.venue}` : ""}
          </>
        }
        actions={
          <>
            <EventEditToggle existing={{ id: e.id, title: e.title, description: e.description, venue: e.venue, date: s.date!, time: s.time!, endDate: end.date, endTime: end.time, showOnWebsite: e.showOnWebsite }} />
            <ConfirmAction action={eventPhotosAction} fields={{ eventId: e.id, do: "deleteEvent" }} confirm="Delete this event and all its photos?" label="Delete event" pendingLabel="Deleting…" />
          </>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <Pill tone="primary">{e.photos.length} photos</Pill>
        <Pill tone={e.showOnWebsite ? "success" : "neutral"}>{e.showOnWebsite ? `On website · ${shown} public photos` : "Not on website"}</Pill>
      </div>
      {e.description && <p className="mb-5 max-w-3xl whitespace-pre-line rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-card)]">{e.description}</p>}
      <section className="mb-6 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
        <PhotoUpload eventId={e.id} />
      </section>
      <h2>Album</h2>
      {e.photos.length ? <PhotoManager eventId={e.id} photos={e.photos} coverId={e.coverPhotoId} /> : <Empty>No photos yet.</Empty>}
    </>
  );
}
