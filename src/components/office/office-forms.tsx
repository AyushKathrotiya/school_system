"use client";

import { useState } from "react";
import { createExamAction, eventPhotosAction, examStepAction, saveEventAction, staffAttendanceAction } from "@/app/actions/office-content";
import { AppForm, Check, ChoiceChips, FileInput, Input, SubmitRow, TextArea } from "@/components/forms/app-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

// ---------- Staff attendance ----------

const STAFF_OPTIONS = [
  { value: "present", label: "Present", on: "peer-checked:bg-success peer-checked:border-success" },
  { value: "absent", label: "Absent", on: "peer-checked:bg-danger peer-checked:border-danger" },
  { value: "half_day", label: "Half day", on: "peer-checked:bg-warn-ink peer-checked:border-warn-ink" },
  { value: "leave", label: "Leave", on: "peer-checked:bg-primary peer-checked:border-primary" },
] as const;

export type StaffPerson = { userId: string; name: string; role: string; title: string | null; status: string | null; note: string | null };

/** One row per person: four status chips and an optional note. Unmarked people default to Present. */
export function StaffForm({ date, people }: { date: string; people: StaffPerson[] }) {
  return (
    <AppForm action={staffAttendanceAction}>
      {({ pending }) => (
        <>
          <input type="hidden" name="date" value={date} />
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)]">
            {people.map((p) => (
              <li key={p.userId} className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto_14rem] md:items-center">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{p.name}</p>
                  <p className="truncate text-xs text-muted">
                    {p.title || roleName(p.role)}
                    {!p.status && <span className="ml-2 text-warn-ink">Not marked yet</span>}
                  </p>
                </div>
                <fieldset className="plain flex flex-wrap gap-1.5" aria-label={`Status for ${p.name}`}>
                  {STAFF_OPTIONS.map((o) => (
                    <label key={o.value} className="plain relative">
                      <input type="radio" name={`s:${p.userId}`} value={o.value} defaultChecked={(p.status ?? "present") === o.value} className="peer sr-only" />
                      <span className={cn("inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-line bg-white px-3 text-[13px] font-medium transition peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40", o.on)}>
                        {o.label}
                      </span>
                    </label>
                  ))}
                </fieldset>
                <input name={`n:${p.userId}`} defaultValue={p.note ?? ""} placeholder="Note (optional)" aria-label={`Note for ${p.name}`} className="plain min-h-9 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-accent" />
              </li>
            ))}
          </ul>
          <SubmitRow>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save staff attendance"}</Button>
          </SubmitRow>
        </>
      )}
    </AppForm>
  );
}

function roleName(r: string) {
  return r === "admin" ? "Office" : r === "principal" ? "Principal" : r === "teacher" ? "Teacher" : r;
}

// ---------- Events ----------

export type EventExisting = { id: string; title: string; description: string | null; venue: string | null; date: string; time: string; endDate: string | null; endTime: string | null; showOnWebsite: boolean };

export function EventForm({ existing, onDone }: { existing?: EventExisting; onDone?: () => void }) {
  return (
    <AppForm action={saveEventAction} onResult={(s) => s?.ok && onDone?.()}>
      {({ pending }) => (
        <>
          {existing && <input type="hidden" name="id" value={existing.id} />}
          <Input name="title" label="Event name" required maxLength={150} defaultValue={existing?.title} placeholder="e.g. Annual Sports Day" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input name="date" type="date" label="Date" required defaultValue={existing?.date} />
            <Input name="time" type="time" label="Starts at" defaultValue={existing?.time ?? "09:00"} />
            <Input name="endDate" type="date" label="Ends on" optional="optional" defaultValue={existing?.endDate ?? ""} />
            <Input name="endTime" type="time" label="Ends at" optional="optional" defaultValue={existing?.endTime ?? ""} />
          </div>
          <Input name="venue" label="Venue" optional="optional" maxLength={150} defaultValue={existing?.venue ?? ""} placeholder="e.g. School ground" />
          <TextArea name="description" label="Details for parents" optional="optional" rows={4} maxLength={4000} defaultValue={existing?.description ?? ""} />
          <Check name="showOnWebsite" label="Show on the school website" hint="Only photos you mark as public appear on the website." defaultChecked={existing?.showOnWebsite ?? false} />
          <SubmitRow>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : existing ? "Save changes" : "Create event"}</Button>
          </SubmitRow>
        </>
      )}
    </AppForm>
  );
}

/** Collapsible "Edit details" panel around EventForm. */
export function EventEditToggle({ existing }: { existing: EventExisting }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="!m-0">Edit event</h2>
        <button type="button" onClick={() => setOpen(false)} className="text-sm font-medium text-primary underline">Cancel</button>
      </div>
      <EventForm existing={existing} onDone={() => setOpen(false)} />
    </div>
  ) : (
    <button type="button" onClick={() => setOpen(true)} className="btn btn-light">Edit details</button>
  );
}

export function PhotoUpload({ eventId }: { eventId: string }) {
  const [key, setKey] = useState(0);
  return (
    <AppForm action={eventPhotosAction} onResult={(s) => s?.ok && setKey((k) => k + 1)} className="space-y-3">
      {({ pending }) => (
        <>
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="do" value="upload" />
          <FileInput key={key} name="photos" label="Add photos" hint="JPG or PNG, up to 30 at a time. They are resized and location data is removed." accept="image/jpeg,image/png,image/webp" multiple required />
          <Button type="submit" disabled={pending} className="min-h-11 text-sm">{pending ? "Uploading…" : "Upload photos"}</Button>
        </>
      )}
    </AppForm>
  );
}

export type PhotoRow = { id: string; isPublic: boolean };

/** Tick photos, then show or hide them on the website. Each photo can be the cover or be deleted. */
export function PhotoManager({ eventId, photos, coverId }: { eventId: string; photos: PhotoRow[]; coverId: string | null }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  return (
    <div className="space-y-3">
      <AppForm action={eventPhotosAction} onResult={(s) => s?.ok && setPicked(new Set())} className="space-y-3">
        {({ pending }) => (
          <>
            <input type="hidden" name="eventId" value={eventId} />
            {[...picked].map((id) => <input key={id} type="hidden" name="photoId" value={id} />)}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted">{picked.size ? `${picked.size} selected` : "Tick photos to choose which appear on the website."}</span>
              <button type="submit" name="do" value="public" disabled={pending || !picked.size} className="btn">Show on website</button>
              <button type="submit" name="do" value="private" disabled={pending || !picked.size} className="btn btn-light">Hide from website</button>
            </div>
          </>
        )}
      </AppForm>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p) => (
          <li key={p.id} className={cn("overflow-hidden rounded-xl bg-white shadow-[var(--shadow-card)] ring-2", picked.has(p.id) ? "ring-accent" : "ring-transparent")}>
            <label className="plain relative block aspect-[4/3] cursor-pointer bg-soft">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, RLS-checked file route */}
              <img src={`/files/thumb/${p.id}`} alt="" loading="lazy" className="h-full w-full object-cover" />
              <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} className="absolute left-2 top-2 h-5 w-5 accent-primary" aria-label="Select photo" />
              <span className="absolute right-2 top-2 flex gap-1">
                {coverId === p.id && <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-semibold text-primary-dark">Cover</span>}
                {p.isPublic && <span className="rounded-full bg-success px-2 py-0.5 text-[11px] font-semibold text-white">Website</span>}
              </span>
            </label>
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-[13px]">
              <a href={`/files/photo/${p.id}`} target="_blank" rel="noopener" className="font-medium text-primary underline">Open</a>
              <span className="flex gap-1">
                {coverId !== p.id && <MiniAction eventId={eventId} photoId={p.id} op="cover" label="Make cover" />}
                <MiniAction eventId={eventId} photoId={p.id} op="deletePhoto" label="Delete" confirm="Delete this photo?" danger />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MiniAction({ eventId, photoId, op, label, confirm, danger }: { eventId: string; photoId: string; op: string; label: string; confirm?: string; danger?: boolean }) {
  return (
    <AppForm action={eventPhotosAction} confirm={confirm} className="contents">
      {({ pending }) => (
        <>
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="photoId" value={photoId} />
          <input type="hidden" name="do" value={op} />
          <button type="submit" disabled={pending} className={cn("rounded-md px-2 py-1 font-medium", danger ? "text-danger hover:bg-danger-soft" : "text-primary hover:bg-soft")}>
            {label}
          </button>
        </>
      )}
    </AppForm>
  );
}

// ---------- Exams & results ----------

export function CreateExamForm({ grades, subjects }: { grades: string[]; subjects: { id: string; name: string }[] }) {
  const [source, setSource] = useState("marks");
  return (
    <AppForm action={createExamAction}>
      {({ pending }) => (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="exam-grade" className="plain mb-1.5 block text-sm font-medium text-ink">Standard</label>
              <select id="exam-grade" name="grade" required className="plain min-h-12 w-full rounded-xl border border-line bg-white px-3.5 text-base">
                {grades.map((g) => <option key={g} value={g}>Std {g}</option>)}
              </select>
            </div>
            <Input name="name" label="Exam name" required maxLength={80} placeholder="e.g. First Term" />
          </div>
          <ChoiceChips
            name="source"
            legend="How results are made"
            defaultValue="marks"
            onChange={setSource}
            options={[
              { value: "marks", label: "Teachers enter marks" },
              { value: "upload", label: "Upload report card PDFs" },
            ]}
          />
          {source === "marks" && (
            <fieldset className="plain">
              <legend className="mb-1.5 float-none text-sm font-medium text-ink">Subjects and maximum marks</legend>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {subjects.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2">
                    <input id={`sub-${s.id}`} type="checkbox" name="subjectId" value={s.id} defaultChecked className="h-5 w-5 accent-primary" />
                    <label htmlFor={`sub-${s.id}`} className="plain min-w-0 flex-1 truncate text-sm font-medium">{s.name}</label>
                    <input name={`max:${s.id}`} type="number" min={1} max={1000} defaultValue={100} aria-label={`Maximum marks for ${s.name}`} className="plain w-20 rounded-lg border border-line px-2 py-1.5 text-right text-sm" />
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          <Check name="isAnnual" label="Annual exam" hint="Used for year-end promotion." />
          <SubmitRow>
            <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create exam"}</Button>
          </SubmitRow>
        </>
      )}
    </AppForm>
  );
}

/** One exam step button (open marks, lock, compute, publish …). */
export function ExamStep({ examId, op, status, label, confirm, tone = "primary" }: { examId: string; op: string; status?: string; label: string; confirm?: string; tone?: "primary" | "light" | "danger" | "gold" }) {
  return (
    <AppForm action={examStepAction} confirm={confirm} className="inline-flex flex-col gap-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="examId" value={examId} />
          <input type="hidden" name="do" value={op} />
          {status && <input type="hidden" name="status" value={status} />}
          <button type="submit" disabled={pending} className={cn("btn", tone === "light" && "btn-light", tone === "danger" && "btn-danger", tone === "gold" && "btn-gold")}>
            {pending ? "Working…" : label}
          </button>
        </>
      )}
    </AppForm>
  );
}

export function ResultRowAction({ examId, studentId, op, label, confirm }: { examId: string; studentId: string; op: string; label: string; confirm?: string }) {
  return (
    <AppForm action={examStepAction} confirm={confirm} className="contents">
      {({ pending }) => (
        <>
          <input type="hidden" name="examId" value={examId} />
          <input type="hidden" name="studentId" value={studentId} />
          <input type="hidden" name="do" value={op} />
          <button type="submit" disabled={pending} className="rounded-md px-2 py-1 text-[13px] font-medium text-primary hover:bg-soft">{label}</button>
        </>
      )}
    </AppForm>
  );
}

export function ResultUpload({ examId, grade }: { examId: string; grade: string }) {
  const [key, setKey] = useState(0);
  return (
    <AppForm action={examStepAction} onResult={(s) => s?.ok && setKey((k) => k + 1)} className="space-y-3">
      {({ pending }) => (
        <>
          <input type="hidden" name="examId" value={examId} />
          <input type="hidden" name="do" value="upload" />
          <FileInput
            key={key}
            name="pdfs"
            label="Report card PDFs"
            hint={`Name each file by class and roll number, e.g. ${grade}A_12.pdf. Admission numbers also work.`}
            accept="application/pdf"
            multiple
            required
          />
          <Button type="submit" disabled={pending} className="min-h-11 text-sm">{pending ? "Uploading…" : "Upload and match"}</Button>
        </>
      )}
    </AppForm>
  );
}
