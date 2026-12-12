import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listEvents } from "@/lib/services/events";
import { fmtDateTime, OfficeHeader, OfficePage } from "@/components/office/office-page";
import { EventForm } from "@/components/office/office-forms";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";
import { IconImage } from "@/components/ui/icons";

export const metadata = { title: "Events & photos" };

export default function Page() {
  return (
    <OfficePage>
      <Events />
    </OfficePage>
  );
}

type Row = Awaited<ReturnType<typeof listEvents>>[number];

async function Events() {
  const me = await requireUser(["admin", "principal"]);
  const [upcoming, past] = await Promise.all([listEvents(me, "upcoming"), listEvents(me, "past")]);
  return (
    <>
      <OfficeHeader title="Events & photos" subtitle="Upcoming events reach parents' app; past events keep their photo albums." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <section>
            <h2 className="!mt-0">Upcoming</h2>
            {upcoming.length ? <EventGrid rows={upcoming} /> : <Empty>No upcoming events. Create one with the form.</Empty>}
          </section>
          <section>
            <h2>Past events</h2>
            {past.length ? <EventGrid rows={past} /> : <Empty>No past events yet.</Empty>}
          </section>
        </div>
        <aside id="new" className="h-fit rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)] lg:sticky lg:top-6">
          <h2 className="!mt-0">New event</h2>
          <EventForm />
        </aside>
      </div>
    </>
  );
}

function EventGrid({ rows }: { rows: Row[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {rows.map((e) => (
        <li key={e.id}>
          <Link href={`/admin/events/${e.id}`} className="flex h-full overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)] transition hover:ring-2 hover:ring-accent/40">
            <span className="flex w-24 shrink-0 items-center justify-center bg-soft text-primary">
              {e.coverPhotoId ? (
                // eslint-disable-next-line @next/next/no-img-element -- private, RLS-checked file route
                <img src={`/files/thumb/${e.coverPhotoId}`} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <IconImage className="h-7 w-7" />
              )}
            </span>
            <span className="min-w-0 flex-1 p-3">
              <span className="block truncate font-semibold text-ink">{e.title}</span>
              <span className="block text-[13px] text-muted">{fmtDateTime(e.startsAt)}</span>
              {e.venue && <span className="block truncate text-[13px] text-muted">{e.venue}</span>}
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                <Pill tone="primary">{e.photos} {e.photos === 1 ? "photo" : "photos"}</Pill>
                {e.showOnWebsite && <Pill tone="success">On website</Pill>}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
