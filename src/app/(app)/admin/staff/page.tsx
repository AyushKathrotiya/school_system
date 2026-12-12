import { requireUser } from "@/lib/auth/session";
import { staffDay } from "@/lib/services/staff-attendance";
import { ServiceError } from "@/lib/services/common";
import { todayIST } from "@/lib/dates";
import { OfficeHeader, OfficePage } from "@/components/office/office-page";
import { StaffForm } from "@/components/office/office-forms";
import { Empty } from "@/components/ui/bits";

export const metadata = { title: "Staff attendance" };
type SP = Promise<{ date?: string }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <OfficePage>
      <Staff searchParams={searchParams} />
    </OfficePage>
  );
}

async function Staff({ searchParams }: { searchParams: SP }) {
  const me = await requireUser(["admin", "principal"]);
  const today = todayIST();
  const raw = (await searchParams).date;
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  const people = await staffDay(me, date).catch((e) => (e instanceof ServiceError ? [] : Promise.reject(e)));
  const marked = people.filter((p) => p.status);
  const count = (s: string) => marked.filter((p) => p.status === s).length;
  return (
    <>
      <OfficeHeader
        title="Staff attendance"
        subtitle={date === today ? "Today. Everyone starts as Present; change only those who are not." : "Showing an earlier day."}
        actions={
          <form method="get" className="flex items-end gap-2">
            <label className="!m-0">
              Day
              <input type="date" name="date" defaultValue={date} max={today} />
            </label>
            <button className="btn btn-light">Show</button>
          </form>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Present" value={count("present")} tone="text-success" />
        <Kpi label="Absent" value={count("absent")} tone="text-danger" />
        <Kpi label="Half day" value={count("half_day")} tone="text-warn-ink" />
        <Kpi label="On leave" value={count("leave")} tone="text-primary" />
      </div>
      {marked.length === 0 && people.length > 0 && <p className="mb-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn-ink">Not saved yet for this day.</p>}
      {people.length === 0 ? <Empty>No staff accounts yet. Add teachers under Accounts &amp; logins.</Empty> : <StaffForm key={date} date={date} people={people} />}
    </>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-[var(--radius-card)] bg-white px-4 py-3 shadow-[var(--shadow-card)]">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`font-head text-2xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}
