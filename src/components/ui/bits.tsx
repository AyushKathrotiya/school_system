import Link from "next/link";
import { cn } from "./cn";

/** Row of filter chips that are links (works without JavaScript, keeps the URL shareable). */
export function ChipLinks({ items, label }: { items: { href: string; label: string; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-2 pb-1">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              scroll={false}
              aria-current={i.active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors",
                i.active ? "border-primary-dark bg-primary-dark text-white" : "border-line bg-white text-ink hover:border-primary/40",
              )}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Empty list: say what will appear here. */
export function Empty({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] border border-dashed border-line bg-white/60 px-6 py-10 text-center text-sm text-muted">
      {icon && <span className="text-primary/50">{icon}</span>}
      {children}
    </div>
  );
}

/** Coloured octagon chip holding an icon (the emblem's shape). */
export function IconChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("octagon grid h-10 w-10 shrink-0 place-items-center bg-soft text-primary", className)}>{children}</span>;
}

/** Big number + label, used in summary strips. */
export function Stat({ value, label, className }: { value: React.ReactNode; label: string; className?: string }) {
  return (
    <div className="px-1 text-center">
      <p className={cn("text-2xl font-bold tabular-nums", className)}>{value}</p>
      <p className="text-[11px] leading-tight text-muted md:text-xs">{label}</p>
    </div>
  );
}

/** Children picker for parents with more than one child. */
export function ChildTabs({ kids, current, hrefFor, label }: { kids: { id: string; firstName: string }[]; current: string; hrefFor: (id: string) => string; label: string }) {
  if (kids.length < 2) return null;
  return <ChipLinks label={label} items={kids.map((k) => ({ href: hrefFor(k.id), label: k.firstName, active: k.id === current }))} />;
}
