/**
 * Live office dashboard (DSH-07): when a class's attendance is saved, a small event is published on
 * Redis; the office dashboard listens through /api/live/attendance (Server-Sent Events) and refreshes.
 */
import { eq } from "drizzle-orm";
import { attendanceSessions } from "@/db/schema";
import { systemDb } from "@/lib/db";
import { redis } from "@/lib/redis";

export const liveChannel = (schoolId: string) => `school:${schoolId}:attendance`;

export type LiveAttendanceEvent = { type: "attendance.saved"; classId: string; date: string; at: string };

/** Publish "attendance saved" for a session. Never throws: the dashboard just refreshes later. */
export async function publishAttendanceSaved(sessionId: string) {
  try {
    const [s] = await systemDb
      .select({ schoolId: attendanceSessions.schoolId, classId: attendanceSessions.classId, date: attendanceSessions.date })
      .from(attendanceSessions)
      .where(eq(attendanceSessions.id, sessionId));
    if (!s) return 0;
    const event: LiveAttendanceEvent = { type: "attendance.saved", classId: s.classId, date: s.date, at: new Date().toISOString() };
    return await redis.publish(liveChannel(s.schoolId), JSON.stringify(event));
  } catch (e) {
    console.error("live publish failed", e);
    return 0;
  }
}
