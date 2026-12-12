"use server";

/**
 * Office actions for the School Blue office screens: teacher reminders, staff attendance, events and
 * photos, exams and results. Office only (admin, principal); messages are English (D-012).
 */
import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/ids";
import { enqueue } from "@/lib/queue";
import { todayIST } from "@/lib/dates";
import { ServiceError } from "@/lib/services/common";
import { nudgeTargets, markStaffAttendance, STAFF_STATUSES } from "@/lib/services/staff-attendance";
import * as ev from "@/lib/services/events";
import * as ex from "@/lib/services/exams";
import * as up from "@/lib/services/result-uploads";
import type { ContentState } from "./content";
import type { ExamStatus, StaffAttendanceStatus } from "@/db/schema";
import type { Upload } from "@/lib/storage";

const office = () => requireUser(["admin", "principal"]);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => str(f, k) || null;
const id = (f: FormData, k = "id") => {
  const v = str(f, k);
  if (!isUuid(v)) throw new ServiceError("invalid", "Not found.");
  return v;
};

async function run(fn: () => Promise<ContentState | string | void>): Promise<ContentState> {
  try {
    await office();
    const r = await fn();
    if (!(r && typeof r === "object" && r.redirectTo)) refresh();
    return typeof r === "string" ? { ok: true, message: r } : (r ?? { ok: true, message: "Saved." });
  } catch (e) {
    if (e instanceof ServiceError) return { error: e.message };
    console.error("office action failed", e);
    return { error: "Something went wrong. Please try again." };
  }
}

async function files(f: FormData, k: string): Promise<Upload[]> {
  const out: Upload[] = [];
  for (const v of f.getAll(k)) if (v instanceof File && v.size > 0) out.push({ name: v.name, data: Buffer.from(await v.arrayBuffer()) });
  return out;
}

/** "2026-12-20" + "10:30" in IST → Date */
function istDate(date: string, time: string | null) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ServiceError("invalid", "Choose the date.");
  const t = time && /^\d{2}:\d{2}$/.test(time) ? time : "09:00";
  return new Date(`${date}T${t}:00+05:30`);
}

// ---------- Today ----------

export async function nudgeAction(_: ContentState, f: FormData): Promise<ContentState> {
  return run(async () => {
    const user = await office();
    const ids = f.getAll("classId").map(String).filter(isUuid);
    const targets = await nudgeTargets(user, ids);
    await enqueue("alerts.nudge", { date: todayIST(), targets });
    const n = targets.filter((t) => t.teacherIds.length).length;
    return n ? `Reminder sent for ${n} ${n === 1 ? "class" : "classes"}.` : "These classes have no teacher assigned yet.";
  });
}

export async function staffAttendanceAction(_: ContentState, f: FormData): Promise<ContentState> {
  return run(async () => {
    const user = await office();
    const date = str(f, "date");
    const entries = [];
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("s:")) continue;
      const userId = k.slice(2);
      const status = String(v) as StaffAttendanceStatus;
      if (!isUuid(userId) || !STAFF_STATUSES.includes(status)) continue;
      entries.push({ userId, status, note: opt(f, `n:${userId}`) });
    }
    await markStaffAttendance(user, date, entries);
    return `Saved staff attendance for ${entries.length} people.`;
  });
}

// ---------- Events ----------

function eventInput(f: FormData): ev.EventInput {
  const endDate = opt(f, "endDate");
  return {
    title: str(f, "title"),
    description: opt(f, "description"),
    venue: opt(f, "venue"),
    startsAt: istDate(str(f, "date"), opt(f, "time")),
    endsAt: endDate ? istDate(endDate, opt(f, "endTime")) : null,
    showOnWebsite: f.get("showOnWebsite") === "on",
  };
}

export async function saveEventAction(_: ContentState, f: FormData): Promise<ContentState> {
  return run(async () => {
    const user = await office();
    if (str(f, "id")) {
      await ev.updateEvent(user, id(f), eventInput(f));
      return { ok: true, redirectTo: `/admin/events/${id(f)}` };
    }
    const newId = await ev.createEvent(user, eventInput(f));
    return { ok: true, redirectTo: `/admin/events/${newId}` };
  });
}

export async function eventPhotosAction(_: ContentState, f: FormData): Promise<ContentState> {
  return run(async () => {
    const user = await office();
    const eventId = id(f, "eventId");
    switch (str(f, "do")) {
      case "upload": {
        const list = await files(f, "photos");
        const ids = await ev.addPhotos(user, eventId, list);
        return `Added ${ids.length} ${ids.length === 1 ? "photo" : "photos"}.`;
      }
      case "public":
      case "private": {
        const ids = f.getAll("photoId").map(String).filter(isUuid);
        if (!ids.length) throw new ServiceError("invalid", "Tick the photos first.");
        await ev.setPhotosPublic(user, ids, str(f, "do") === "public");
        return str(f, "do") === "public" ? `${ids.length} shown on the website.` : `${ids.length} hidden from the website.`;
      }
      case "cover":
        await ev.setCover(user, eventId, id(f, "photoId"));
        return "Cover photo set.";
      case "deletePhoto":
        await ev.deletePhoto(user, id(f, "photoId"));
        return "Photo deleted.";
      case "deleteEvent":
        await ev.deleteEvent(user, eventId);
        return { ok: true, redirectTo: "/admin/events" };
      default:
        throw new ServiceError("invalid", "Unknown action.");
    }
  });
}

// ---------- Exams & results ----------

export async function createExamAction(_: ContentState, f: FormData): Promise<ContentState> {
  return run(async () => {
    const user = await office();
    const grade = str(f, "grade");
    const name = str(f, "name");
    const isAnnual = f.get("isAnnual") === "on";
    if (str(f, "source") === "upload") {
      const examId = await up.createUploadExam(user, { grade, name, isAnnual });
      return { ok: true, redirectTo: `/admin/results/${examId}` };
    }
    const subjects = f
      .getAll("subjectId")
      .map(String)
      .filter(isUuid)
      .map((s) => ({ subjectId: s, maxMarks: Number(str(f, `max:${s}`)) || 0 }));
    const examId = await ex.createExam(user, { grade, name, isAnnual, subjects });
    return { ok: true, redirectTo: `/admin/results/${examId}` };
  });
}

export async function examStepAction(_: ContentState, f: FormData): Promise<ContentState> {
  return run(async () => {
    const user = await office();
    const examId = id(f, "examId");
    switch (str(f, "do")) {
      case "status":
        await ex.setExamStatus(user, examId, str(f, "status") as ExamStatus);
        return "Exam updated.";
      case "compute": {
        await ex.computeResults(user, examId);
        return "Results computed. Check them below, then publish.";
      }
      case "publish":
        await ex.publishExam(user, examId);
        await enqueue("alerts.result", { examId });
        return "Published. Parents are being notified.";
      case "upload": {
        const list = await files(f, "pdfs");
        const r = await up.saveResultFiles(user, examId, list);
        const skipped = r.skipped.map((m) => `${m.fileName}: ${"reason" in m ? m.reason : "not matched"}`);
        return skipped.length
          ? { ok: true, message: `Saved ${r.saved} report cards. Not saved: ${skipped.join("; ")}` }
          : `Saved ${r.saved} report cards.`;
      }
      case "removeFile":
        await up.removeResultFile(user, examId, id(f, "studentId"));
        return "Report card removed.";
      case "withhold":
      case "release": {
        const studentId = id(f, "studentId");
        const visible = await ex.setResultWithheld(user, examId, studentId, str(f, "do") === "withhold");
        if (visible) await enqueue("alerts.result", { examId });
        return str(f, "do") === "withhold" ? "Result withheld." : "Result released.";
      }
      case "delete":
        await ex.deleteExam(user, examId);
        return { ok: true, redirectTo: "/admin/results" };
      default:
        throw new ServiceError("invalid", "Unknown action.");
    }
  });
}
