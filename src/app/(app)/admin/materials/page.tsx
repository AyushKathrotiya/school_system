import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listMaterials, MATERIAL_TYPES } from "@/lib/services/materials";
import { listClasses } from "@/lib/services/classes";
import { fmtDateTime, OfficeHeader, OfficePage } from "@/components/office/office-page";
import { TYPE_STYLE } from "@/components/materials/material-bits";
import { Empty } from "@/components/ui/bits";
import type { MaterialType } from "@/db/schema";

export const metadata = { title: "Study materials" };
type SP = Promise<{ classId?: string; type?: string }>;
const TYPE_LABEL: Record<MaterialType, string> = { notes: "Notes", video: "Video", homework: "Homework", test: "Test" };

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Materials searchParams={searchParams} />
    </OfficePage>
  );
}

async function Materials({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const sp = await searchParams;
  const classes = await listClasses(me);
  const classId = classes.some((c) => c.id === sp.classId) ? sp.classId : undefined;
  const type = MATERIAL_TYPES.includes(sp.type as MaterialType) ? (sp.type as MaterialType) : undefined;
  const rows = await listMaterials(me, { classId, type, limit: 300 });
  return (
    <>
      <OfficeHeader title="Study materials" subtitle="Everything teachers have shared with parents and students." />
      <form method="get" className="mb-4 flex flex-wrap items-end">
        <label>
          Class
          <select name="classId" defaultValue={classId ?? ""}>
            <option value="">All classes</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          Type
          <select name="type" defaultValue={type ?? ""}>
            <option value="">All types</option>
            {MATERIAL_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <button className="btn btn-light mb-1.5">Filter</button>
      </form>
      {rows.length === 0 ? (
        <Empty>Nothing shared yet{classId || type ? " for this filter" : ""}.</Empty>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
          {rows.map((m) => {
            const T = TYPE_STYLE[m.type];
            return (
              <li key={m.id}>
                <Link href={`/admin/materials/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint">
                  <span className={`octagon flex h-10 w-10 shrink-0 items-center justify-center ${T.chip}`}><T.icon className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{m.title}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {m.className}, {m.subject}{m.chapter ? `, ${m.chapter}` : ""}. {TYPE_LABEL[m.type]} by {m.uploadedBy ?? "office"}
                    </span>
                  </span>
                  <span className="hidden whitespace-nowrap text-[13px] text-muted sm:block">{fmtDateTime(m.createdAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
