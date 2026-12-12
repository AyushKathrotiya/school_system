import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { search } from "@/lib/services/reports";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { Empty } from "@/components/ui/bits";
import { Pill } from "@/components/ui/pill";
import { IconSearch } from "@/components/ui/icons";

export const metadata = { title: "Search" };
type SP = Promise<{ q?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Search searchParams={searchParams} />
    </OfficePage>
  );
}

async function Search({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const q = ((await searchParams).q ?? "").slice(0, 80);
  const r = await search(me, q);
  const total = r.students.length + r.classes.length + r.teachers.length;
  return (
    <>
      <OfficeHeader title="Search" />
      <form method="get" role="search" className="mb-5 flex max-w-xl items-center gap-2 rounded-2xl border border-line bg-white px-4 shadow-[var(--shadow-card)] focus-within:border-accent">
        <IconSearch className="h-5 w-5 shrink-0 text-muted" />
        <input name="q" defaultValue={q} autoFocus placeholder="Student name, admission no., class or teacher" aria-label="Search" className="plain min-h-12 w-full min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
        <button className="btn">Search</button>
      </form>
      {q.trim().length < 2 ? (
        <Empty>Type at least two letters.</Empty>
      ) : total === 0 ? (
        <Empty>Nothing found for “{q}”. Try part of the name or the admission number.</Empty>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Group title="Students" n={r.students.length} className="lg:col-span-2">
            {r.students.map((s) => (
              <Item key={s.id} href={`/admin/students/${s.id}`} title={`${s.firstName} ${s.lastName}`} sub={`${s.className}, roll ${s.rollNo ?? "—"}, adm. ${s.admissionNo}`} badge={s.status === "left" ? <Pill>Left</Pill> : null} />
            ))}
          </Group>
          <div className="space-y-5">
            <Group title="Classes" n={r.classes.length}>
              {r.classes.map((c) => <Item key={c.id} href={`/admin/attendance?classId=${c.id}`} title={c.name} sub="Open today's attendance" />)}
            </Group>
            <Group title="Teachers" n={r.teachers.length}>
              {r.teachers.map((t) => <Item key={t.id} href={`/admin/accounts/${t.id}`} title={t.name} sub={[t.title, t.phone].filter(Boolean).join(", ")} />)}
            </Group>
          </div>
        </div>
      )}
    </>
  );
}

function Group({ title, n, className, children }: { title: string; n: number; className?: string; children: React.ReactNode }) {
  if (!n) return null;
  return (
    <section className={className}>
      <h2 className="!mt-0">{title} <span className="text-sm font-normal text-muted">({n})</span></h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">{children}</ul>
    </section>
  );
}

function Item({ href, title, sub, badge }: { href: string; title: string; sub: string; badge?: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">{title}</span>
          <span className="block truncate text-[13px] text-muted">{sub}</span>
        </span>
        {badge}
      </Link>
    </li>
  );
}
