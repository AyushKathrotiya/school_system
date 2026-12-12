import Link from "next/link";
import type { Language, NoticeCategory } from "@/db/schema";
import type { NoticeRow } from "@/lib/services/notices";
import { formatDate, getT } from "@/lib/i18n";
import { Card } from "@/components/ui/card";
import { ChipLinks, Empty } from "@/components/ui/bits";
import { IconFile, IconMegaphone, IconPin } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/components/ui/cn";

export const CATEGORY_TONE: Record<NoticeCategory, string> = {
  event: "bg-sky/15 text-primary-dark",
  exam: "bg-danger-soft text-danger",
  holiday: "bg-warn-soft text-warn-ink",
  circular: "bg-soft text-primary",
  meeting: "bg-success-soft text-success",
  admissions: "bg-gold/25 text-primary-dark",
};

export function CategoryPill({ category, label }: { category: NoticeCategory; label: string }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", CATEGORY_TONE[category])}>{label}</span>;
}

/** Filterable notice list for parents and teachers. `base` is the list URL; items open `${base}/${id}`. */
export function NoticeList({
  notices,
  base,
  category,
  categories,
  locale,
  staffView,
}: {
  notices: NoticeRow[];
  base: string;
  category?: NoticeCategory;
  categories: NoticeCategory[];
  locale: Language;
  staffView?: boolean;
}) {
  const t = getT(locale, "notices");
  const tc = getT(locale, "common");
  return (
    <div className="space-y-4">
      <ChipLinks
        label={t("title")}
        items={[
          { href: base, label: tc("all"), active: !category },
          ...categories.map((c) => ({ href: `${base}?category=${c}`, label: t(`categories.${c}`), active: category === c })),
        ]}
      />
      {notices.length === 0 ? (
        <Empty icon={<IconMegaphone className="h-8 w-8" />}>{category ? t("emptyCategory") : t("empty")}</Empty>
      ) : (
        <Card className="divide-y divide-line p-0">
          {notices.map((n) => (
            <Link key={n.id} href={`${base}/${n.id}`} className={cn("flex gap-3 px-4 py-3.5 hover:bg-tint", !n.read && !staffView && "bg-soft/40")}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CategoryPill category={n.category} label={t(`categories.${n.category}`)} />
                  {n.pinned && (
                    <Pill tone="primary">
                      <IconPin className="h-3 w-3" /> {t("pinned")}
                    </Pill>
                  )}
                  {staffView && !n.publishAt && <Pill tone="warn">Draft</Pill>}
                </div>
                <p className={cn("mt-1.5 text-[15px] leading-snug", n.read || staffView ? "font-medium" : "font-semibold")}>{n.title}</p>
                <p className="mt-0.5 line-clamp-2 text-sm text-muted">{n.body}</p>
                <p className="mt-1.5 flex items-center gap-3 text-xs text-muted">
                  <span>{formatDate(n.publishAt ?? n.createdAt, locale, { day: "numeric", month: "short", year: "numeric" })}</span>
                  {n.hasAttachment && (
                    <span className="inline-flex items-center gap-1 text-primary">
                      <IconFile className="h-3.5 w-3.5" /> PDF
                    </span>
                  )}
                  {staffView && n.readCount !== null && <span>👁 {n.readCount}</span>}
                </p>
              </div>
              {!n.read && !staffView && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-gold-line" aria-label={t("new")} />}
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}

/** Full notice: body text and the attached PDF. */
export function NoticeDetail({ n, locale }: { n: NoticeRow; locale: Language }) {
  const t = getT(locale, "notices");
  const tc = getT(locale, "common");
  return (
    <article className="rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)] md:p-7">
      <div className="flex flex-wrap items-center gap-2">
        <CategoryPill category={n.category} label={t(`categories.${n.category}`)} />
        <span className="text-xs text-muted">{t("posted", { date: formatDate(n.publishAt ?? n.createdAt, locale, { day: "numeric", month: "long", year: "numeric" }) })}</span>
      </div>
      <h2 className="mt-3 font-head text-2xl font-bold leading-snug text-primary-dark">{n.title}</h2>
      {locale !== "en" && !n.translations.includes(locale) && <p className="mt-2 text-xs text-muted">{t("onlyEnglish")}</p>}
      <div className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink">{n.body}</div>
      {n.hasAttachment && (
        <a
          href={`/files/notice/${n.id}`}
          target="_blank"
          rel="noopener"
          className="mt-6 flex items-center gap-3 rounded-[var(--radius-btn)] border border-line p-3 hover:border-primary/40 hover:bg-tint"
        >
          <span className="octagon grid h-11 w-11 shrink-0 place-items-center bg-danger-soft text-danger">
            <IconFile className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{n.attachmentName ?? t("attachment")}</span>
            <span className="block text-xs text-muted">{t("attachment")}</span>
          </span>
          <span className="text-sm font-semibold text-primary">{tc("viewPdf")}</span>
        </a>
      )}
    </article>
  );
}
