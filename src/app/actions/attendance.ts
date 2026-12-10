"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { AttendanceError, saveAttendance } from "@/lib/attendance";
import { enqueueAttendanceNotify } from "@/lib/queue";
import { redis } from "@/lib/redis";
import { getT } from "@/lib/i18n";

const Input = z.object({
  classId: z.string().uuid(),
  absentIds: z.array(z.string().uuid()).max(200),
  durationSeconds: z.number().min(0).max(36000),
});

export type SaveResult = { error?: string } | undefined;

export async function saveAttendanceAction(raw: z.infer<typeof Input>): Promise<SaveResult> {
  const user = await requireUser(["teacher", "admin", "principal"]);
  const t = getT(user.preferredLanguage, "attendance");
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { error: t("errors.generic") };

  let result;
  try {
    result = await saveAttendance(user, parsed.data);
  } catch (e) {
    if (e instanceof AttendanceError && e.code === "forbidden") return { error: t("errors.forbidden") };
    console.error("saveAttendance failed", e);
    return { error: t("errors.generic") };
  }

  // After commit: queue parent alerts and tell live dashboards. If Redis is briefly down the
  // attendance is still saved; the alert job can be re-queued from the office screen later.
  try {
    await enqueueAttendanceNotify(result.sessionId);
    await redis.publish(`school:${user.schoolId}:attendance`, JSON.stringify({ classId: parsed.data.classId, sessionId: result.sessionId }));
  } catch (e) {
    console.error("enqueue attendance notify failed", e);
  }

  redirect(`/teacher/attendance/${parsed.data.classId}/saved?s=${result.sessionId}${result.created ? "" : "&u=1"}`);
}
