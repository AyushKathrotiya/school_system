"use server";

/**
 * Teacher (and office) content actions: study materials, notices and marks. Each checks the role on
 * the server, calls the service (which runs under RLS) and queues parent alerts where needed.
 * Successful creates return `redirectTo` and the client navigates (see CLAUDE.md working notes).
 */
import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { getT } from "@/lib/i18n";
import { isUuid } from "@/lib/ids";
import { enqueue } from "@/lib/queue";
import { ServiceError } from "@/lib/services/common";
import * as mat from "@/lib/services/materials";
import * as notice from "@/lib/services/notices";
import { parseMarkCell, saveMarks, type MarkEntry } from "@/lib/services/exams";
import type { MaterialType, NoticeCategory } from "@/db/schema";
import type { Upload } from "@/lib/storage";

export type ContentState = { ok?: boolean; error?: string; message?: string; redirectTo?: string; bad?: string[] } | undefined;

const writer = () => requireUser(["teacher", "admin", "principal"]);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string) => str(f, k) || null;

async function upload(f: FormData, k: string): Promise<Upload | null> {
  const v = f.get(k);
  if (!(v instanceof File) || v.size === 0) return null;
  return { name: v.name, data: Buffer.from(await v.arrayBuffer()) };
}

async function guard(fn: () => Promise<ContentState>): Promise<ContentState> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ServiceError) return { error: e.message };
    console.error("content action failed", e);
    const u = await requireUser();
    return { error: getT(u.preferredLanguage, "common")("genericError") };
  }
}

async function queue(job: Parameters<typeof enqueue>[0], data: Parameters<typeof enqueue>[1]) {
  try {
    await enqueue(job, data);
  } catch (e) {
    console.error("could not queue alerts", e); // saved anyway; the worker log shows the miss
  }
}

const homeFor = (role: string) => (role === "teacher" ? "/teacher" : "/admin");

// ---------- Materials ----------

export async function shareMaterialAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const classId = str(f, "classId");
    const subjectId = str(f, "subjectId");
    if (!isUuid(classId) || !isUuid(subjectId)) throw new ServiceError("invalid", "Choose the class and subject.");
    const id = await mat.createMaterial(user, {
      classId,
      subjectId,
      chapter: opt(f, "chapter"),
      title: str(f, "title"),
      description: opt(f, "description"),
      type: str(f, "type") as MaterialType,
      videoUrl: opt(f, "videoUrl"),
      dueDate: opt(f, "dueDate"),
      file: await upload(f, "file"),
    });
    if (f.get("notify") === "on") await queue("alerts.material", { materialId: id });
    return { ok: true, redirectTo: `${homeFor(user.role)}/materials/${id}` };
  });
}

export async function editMaterialAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const id = str(f, "id");
    if (!isUuid(id)) throw new ServiceError("invalid", "Material not found.");
    await mat.updateMaterial(user, id, {
      chapter: opt(f, "chapter"),
      title: str(f, "title"),
      description: opt(f, "description"),
      videoUrl: opt(f, "videoUrl"),
      dueDate: opt(f, "dueDate"),
      file: await upload(f, "file"),
    });
    return { ok: true, redirectTo: `${homeFor(user.role)}/materials/${id}` };
  });
}

export async function deleteMaterialAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const id = str(f, "id");
    if (!isUuid(id)) throw new ServiceError("invalid", "Material not found.");
    await mat.deleteMaterial(user, id);
    return { ok: true, redirectTo: `${homeFor(user.role)}/materials` };
  });
}

// ---------- Notices ----------

function noticeFields(f: FormData) {
  const expires = opt(f, "expiresAt");
  return {
    category: str(f, "category") as NoticeCategory,
    titleEn: str(f, "titleEn"),
    bodyEn: str(f, "bodyEn"),
    titleHi: opt(f, "titleHi"),
    bodyHi: opt(f, "bodyHi"),
    titleGu: opt(f, "titleGu"),
    bodyGu: opt(f, "bodyGu"),
    targetClassIds: f.getAll("targetClassIds").map(String).filter(isUuid),
    showOnWebsite: f.get("showOnWebsite") === "on",
    pinned: f.get("pinned") === "on",
    expiresAt: expires ? new Date(`${expires}T23:59:59+05:30`) : null,
  };
}

export async function postNoticeAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const draft = str(f, "intent") === "draft";
    const { id, notifyNow } = await notice.createNotice(user, { ...noticeFields(f), publish: draft ? "draft" : "now", attachment: await upload(f, "attachment") });
    if (notifyNow) await queue("alerts.notice", { noticeId: id });
    return { ok: true, redirectTo: `${homeFor(user.role)}/notices/${id}` };
  });
}

export async function editNoticeAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const id = str(f, "id");
    if (!isUuid(id)) throw new ServiceError("invalid", "Notice not found.");
    const file = await upload(f, "attachment");
    await notice.updateNotice(user, id, { ...noticeFields(f), attachment: file ?? (f.get("removeAttachment") === "on" ? "remove" : "keep") });
    return { ok: true, redirectTo: `${homeFor(user.role)}/notices/${id}` };
  });
}

export async function noticeStateAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const id = str(f, "id");
    if (!isUuid(id)) throw new ServiceError("invalid", "Notice not found.");
    const t = getT(user.preferredLanguage, "common");
    switch (str(f, "do")) {
      case "publish": {
        await notice.publishNotice(user, id);
        await queue("alerts.notice", { noticeId: id });
        refresh();
        return { ok: true, message: getT(user.preferredLanguage, "post")("sent") };
      }
      case "unpublish":
        await notice.unpublishNotice(user, id);
        refresh();
        return { ok: true, message: t("saved") };
      case "delete":
        await notice.deleteNotice(user, id);
        return { ok: true, redirectTo: `${homeFor(user.role)}/notices` };
      default:
        throw new ServiceError("invalid", "Unknown action.");
    }
  });
}

// ---------- Marks ----------

/** Saves the typed cells of one mark sheet. Cells are named `m:<studentId>`; empty cells are skipped. */
export async function saveMarksAction(_: ContentState, f: FormData): Promise<ContentState> {
  const user = await writer();
  return guard(async () => {
    const examSubjectId = str(f, "examSubjectId");
    const classId = str(f, "classId");
    const max = Number(str(f, "maxMarks"));
    if (!isUuid(examSubjectId) || !isUuid(classId) || !(max > 0)) throw new ServiceError("invalid", "Mark sheet not found.");
    const tm = getT(user.preferredLanguage, "marks");
    const entries: MarkEntry[] = [];
    const bad: string[] = [];
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("m:")) continue;
      const studentId = k.slice(2);
      if (!isUuid(studentId)) continue;
      const cell = parseMarkCell(String(v), max);
      if (cell === "invalid") bad.push(studentId);
      else if (cell) entries.push({ studentId, ...cell });
    }
    if (bad.length) return { error: tm("invalid", { max }), bad };
    const n = entries.length ? await saveMarks(user, examSubjectId, classId, entries) : 0;
    refresh();
    return { ok: true, message: tm("savedCount", { count: n }) };
  });
}
