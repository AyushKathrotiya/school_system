import Link from "next/link";
import type { Language, MaterialType } from "@/db/schema";
import { formatDate, getT } from "@/lib/i18n";
import { todayIST } from "@/lib/dates";
import { Card } from "@/components/ui/card";
import { IconBook, IconClipboard, IconFile, IconPlay } from "@/components/ui/icons";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/components/ui/cn";

export const TYPE_STYLE: Record<MaterialType, { icon: (p: { className?: string }) => React.ReactElement; chip: string }> = {
  notes: { icon: IconFile, chip: "bg-soft text-primary" },
  video: { icon: IconPlay, chip: "bg-danger-soft text-danger" },
  homework: { icon: IconBook, chip: "bg-warn-soft text-warn-ink" },
  test: { icon: IconClipboard, chip: "bg-success-soft text-success" },
};

export type MaterialRow = {
  id: string;
  title: string;
  subject: string;
  chapter: string | null;
  type: MaterialType;
  dueDate: string | null;
  className: string;
  createdAt: Date;
  uploadedBy: string | null;
};

export function MaterialItem({ m, href, locale, showClass, extra }: { m: MaterialRow; href: string; locale: Language; showClass?: boolean; extra?: React.ReactNode }) {
  const t = getT(locale, "materials");
  const tp = getT(locale, "parent");
  const S = TYPE_STYLE[m.type];
  const overdue = m.dueDate && m.dueDate < todayIST();
  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-3">
        <span className={cn("octagon grid h-10 w-10 shrink-0 place-items-center", S.chip)}>
          <S.icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{m.title}</span>
          <span className="block truncate text-xs text-muted">
            {[showClass ? m.className : null, m.subject, m.chapter, t(`types.${m.type}`)].filter(Boolean).join(" · ")}
          </span>
        </span>
        {m.dueDate && (
          <Pill tone={overdue ? "neutral" : "warn"} className="shrink-0">
            {tp("dueOn", { date: formatDate(m.dueDate, locale, { day: "numeric", month: "short" }) })}
          </Pill>
        )}
      </Link>
      {extra}
    </div>
  );
}

export function MaterialCards({ children }: { children: React.ReactNode }) {
  return <Card className="divide-y divide-line p-0">{children}</Card>;
}

function youtubeId(url: string) {
  const m = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{6,})/);
  return m?.[1] ?? null;
}

export function MaterialDetail({
  m,
  locale,
}: {
  m: MaterialRow & { description: string | null; fileName: string | null; videoUrl: string | null };
  locale: Language;
}) {
  const t = getT(locale, "materials");
  const tp = getT(locale, "parent");
  const S = TYPE_STYLE[m.type];
  const yt = m.videoUrl ? youtubeId(m.videoUrl) : null;
  return (
    <article className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
      {yt && (
        <div className="aspect-video bg-ink">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${yt}`}
            title={m.title}
            className="h-full w-full"
            allow="accelerometer; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}
      <div className="p-5 md:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", S.chip)}>
            <S.icon className="h-3.5 w-3.5" /> {t(`types.${m.type}`)}
          </span>
          <span className="text-xs text-muted">{[m.className, m.subject].join(" · ")}</span>
          {m.dueDate && <Pill tone="warn">{tp("dueOn", { date: formatDate(m.dueDate, locale, { weekday: "short", day: "numeric", month: "short" }) })}</Pill>}
        </div>
        <h2 className="mt-3 font-head text-2xl font-bold leading-snug text-primary-dark">{m.title}</h2>
        {m.chapter && (
          <p className="mt-1 text-sm text-muted">
            {t("chapter")}: {m.chapter}
          </p>
        )}
        {m.description && <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed">{m.description}</p>}
        <p className="mt-4 text-xs text-muted">
          {m.uploadedBy && t("by", { name: m.uploadedBy })} · {formatDate(m.createdAt, locale, { day: "numeric", month: "short", year: "numeric" })}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {m.fileName && (
            <a href={`/files/material/${m.id}`} target="_blank" rel="noopener" className="inline-flex min-h-12 items-center gap-2 rounded-[var(--radius-btn)] bg-primary px-5 font-semibold text-white hover:bg-primary-dark">
              <IconFile className="h-5 w-5" /> {t("openFile")}
            </a>
          )}
          {m.videoUrl && (
            <a href={m.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-[var(--radius-btn)] bg-soft px-5 font-semibold text-primary hover:bg-line">
              <IconPlay className="h-5 w-5" /> {t("watch")}
            </a>
          )}
        </div>
        {m.fileName && <p className="mt-2 text-xs text-muted">{m.fileName}</p>}
      </div>
    </article>
  );
}
