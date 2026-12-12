"use client";

import { IconDownload } from "@/components/ui/icons";

type Cls = { id: string; name: string };

/** Builds the /files/... download link from the form and opens it. Nothing is stored. */
function go(e: React.FormEvent<HTMLFormElement>, build: (f: FormData) => string) {
  e.preventDefault();
  window.location.href = build(new FormData(e.currentTarget));
}

const q = (o: Record<string, string | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

function ClassSelect({ classes, all = true, name = "classId" }: { classes: Cls[]; all?: boolean; name?: string }) {
  return (
    <label>
      Class
      <select name={name} required={!all}>
        {all && <option value="all">All classes</option>}
        {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  );
}

function Panel({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
      <h2 className="!mt-0 !mb-1">{title}</h2>
      <p className="mb-3 text-sm text-muted">{text}</p>
      {children}
    </section>
  );
}

const Btn = ({ children }: { children: React.ReactNode }) => (
  <button className="btn mt-1 self-start">
    <IconDownload className="h-4 w-4" /> {children}
  </button>
);

export function ReportForms({ classes, today, month }: { classes: Cls[]; today: string; month: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Panel title="Daily attendance" text="Who was present and absent on one day, class by class.">
        <form className="flex flex-wrap items-end" onSubmit={(e) => go(e, (f) => `/files/daily/${f.get("classId")}${q({ date: String(f.get("date")), format: String(f.get("format")) })}`)}>
          <label>Day<input type="date" name="date" defaultValue={today} max={today} required /></label>
          <ClassSelect classes={classes} />
          <label>File
            <select name="format" defaultValue="pdf"><option value="pdf">PDF</option><option value="xlsx">Excel</option></select>
          </label>
          <Btn>Download</Btn>
        </form>
      </Panel>
      <Panel title="Monthly register" text="The class register for a month, like the paper one, in Excel.">
        <form className="flex flex-wrap items-end" onSubmit={(e) => go(e, (f) => `/files/register/${f.get("classId")}${q({ month: String(f.get("month")) })}`)}>
          <ClassSelect classes={classes} all={false} />
          <label>Month<input type="month" name="month" defaultValue={month} max={month} required /></label>
          <Btn>Download</Btn>
        </form>
      </Panel>
      <Panel title="Low attendance" text="Students below a percentage for this year or chosen dates.">
        <form className="flex flex-wrap items-end" onSubmit={(e) => go(e, (f) => `/files/low-attendance/${f.get("classId")}${q({ below: String(f.get("below")), from: String(f.get("from") || ""), to: String(f.get("to") || "") })}`)}>
          <label>Below %<input type="number" name="below" min={1} max={100} defaultValue={75} className="w-24" required /></label>
          <ClassSelect classes={classes} />
          <label>From<input type="date" name="from" max={today} /></label>
          <label>To<input type="date" name="to" max={today} /></label>
          <Btn>Download Excel</Btn>
        </form>
      </Panel>
      <Panel title="Students and parents" text="Every student with guardian names and phone numbers.">
        <form className="flex flex-wrap items-end" onSubmit={(e) => go(e, (f) => `/files/students-export/${f.get("classId")}${q({ left: f.get("left") ? "1" : null })}`)}>
          <ClassSelect classes={classes} />
          <label className="inline"><input type="checkbox" name="left" /> Include students who left</label>
          <Btn>Download Excel</Btn>
        </form>
      </Panel>
    </div>
  );
}
