import Link from "next/link";
import type { Language } from "@/db/schema";
import { formatDate, formatTime, getT } from "@/lib/i18n";
import { Card, SectionTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/bits";
import { IconClock, IconImage, IconPin } from "@/components/ui/icons";

type EventRow = { id: string; title: string; venue: string | null; startsAt: Date; endsAt: Date | null; coverPhotoId: string | null; photos: number };

function DateBlock({ d, locale }: { d: Date; locale: Language }) {
  return (
    <span className="octagon grid h-14 w-14 shrink-0 place-items-center bg-primary-dark text-center leading-none text-white">
      <span>
        <span className="block text-lg font-bold">{formatDate(d, locale, { day: "numeric" })}</span>
        <span className="block text-[10px] uppercase text-gold">{formatDate(d, locale, { month: "short" })}</span>
      </span>
    </span>
  );
}

export function EventLists({ upcoming, past, base, locale }: { upcoming: EventRow[]; past: EventRow[]; base: string; locale: Language }) {
  const t = getT(locale, "events");
  return (
    <>
      <section>
        <SectionTitle>{t("upcoming")}</SectionTitle>
        {upcoming.length === 0 ? (
          <Empty>{t("noUpcoming")}</Empty>
        ) : (
          <Card className="divide-y divide-line p-0">
            {upcoming.map((e) => (
              <Link key={e.id} href={`${base}/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
                <DateBlock d={e.startsAt} locale={locale} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{e.title}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                    <span className="inline-flex items-center gap-1">
                      <IconClock className="h-3.5 w-3.5" />
                      {formatDate(e.startsAt, locale, { weekday: "short" })} {formatTime(e.startsAt, locale)}
                    </span>
                    {e.venue && (
                      <span className="inline-flex items-center gap-1">
                        <IconPin className="h-3.5 w-3.5" />
                        {e.venue}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            ))}
          </Card>
        )}
      </section>
      <section>
        <SectionTitle>{t("past")}</SectionTitle>
        {past.length === 0 ? (
          <Empty icon={<IconImage className="h-8 w-8" />}>{t("noPast")}</Empty>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {past.map((e) => (
              <li key={e.id}>
                <Link href={`${base}/${e.id}`} className="group block overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
                  <span className="relative block aspect-[4/3] bg-soft">
                    {e.coverPhotoId ? (
                      // eslint-disable-next-line @next/next/no-img-element -- private, RLS-checked file route
                      <img src={`/files/thumb/${e.coverPhotoId}`} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
                    ) : (
                      <span className="grid h-full place-items-center text-primary/40">
                        <IconImage className="h-10 w-10" />
                      </span>
                    )}
                  </span>
                  <span className="block p-3">
                    <span className="line-clamp-2 block text-sm font-semibold leading-snug">{e.title}</span>
                    <span className="mt-1 block text-xs text-muted">
                      {formatDate(e.startsAt, locale, { day: "numeric", month: "short", year: "numeric" })} · {t("photos", { count: e.photos })}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function EventDetail({
  e,
  locale,
}: {
  e: { title: string; description: string | null; venue: string | null; startsAt: Date; endsAt: Date | null; photos: { id: string }[] };
  locale: Language;
}) {
  const t = getT(locale, "events");
  return (
    <div className="space-y-4">
      <Card className="p-5 md:p-7">
        <div className="flex items-start gap-4">
          <DateBlock d={e.startsAt} locale={locale} />
          <div className="min-w-0">
            <h2 className="font-head text-2xl font-bold leading-snug text-primary-dark">{e.title}</h2>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span className="inline-flex items-center gap-1">
                <IconClock className="h-4 w-4" />
                {formatDate(e.startsAt, locale, { weekday: "long", day: "numeric", month: "long" })}, {formatTime(e.startsAt, locale)}
              </span>
              {e.venue && (
                <span className="inline-flex items-center gap-1">
                  <IconPin className="h-4 w-4" />
                  {e.venue}
                </span>
              )}
            </p>
          </div>
        </div>
        {e.description && <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed">{e.description}</p>}
      </Card>
      {e.photos.length === 0 ? (
        <Empty icon={<IconImage className="h-8 w-8" />}>{t("noPhotos")}</Empty>
      ) : (
        <section>
          <SectionTitle>{t("photos", { count: e.photos.length })}</SectionTitle>
          <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">
            {e.photos.map((p) => (
              <li key={p.id}>
                <a href={`/files/photo/${p.id}`} target="_blank" rel="noopener" className="block aspect-square overflow-hidden rounded-lg bg-soft">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, RLS-checked file route */}
                  <img src={`/files/thumb/${p.id}`} alt="" loading="lazy" className="h-full w-full object-cover transition hover:scale-[1.04]" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
