/**
 * Private file downloads. Every request is checked with the user's own database permissions
 * (withUser → RLS): a parent gets only their child's report card, receipt or class materials.
 *   /files/result/<examId>/<studentId>   report card PDF (published results only, for parents)
 *   /files/notice/<noticeId>             notice PDF
 *   /files/material/<materialId>         study material file
 *   /files/photo/<photoId>, /files/thumb/<photoId>
 *   /files/receipt/<invoiceId>           fee receipt PDF (generated)
 *   /files/attendance/<studentId>        attendance report PDF (generated)
 *   /files/register/<classId>?month=YYYY-MM   monthly register (Excel, office)
 *   /files/fees-export/all               fee collection (Excel, office)
 *   /files/daily/<classId|all>?date=YYYY-MM-DD&format=pdf|xlsx   daily attendance report (office)
 *   /files/low-attendance/<classId|all>?below=75&from=&to=      students below X % (Excel, office)
 *   /files/students-export/<classId|all>?left=1                 student & guardian data (Excel, office)
 */
import { and, eq } from "drizzle-orm";
import { eventPhotos, examResults, materials, notices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { withUser, type UserContext } from "@/lib/db";
import { getFile } from "@/lib/storage";
import { receiptPdf } from "@/lib/services/fees";
import { env } from "@/lib/env";
import {
  dailyAttendancePdf,
  dailyAttendanceXlsx,
  feeCollectionXlsx,
  lowAttendanceXlsx,
  monthlyRegisterXlsx,
  studentAttendancePdf,
  studentsExportXlsx,
} from "@/lib/services/reports";
import { ServiceError } from "@/lib/services/common";

const UUID = /^[0-9a-f-]{36}$/;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function send(body: Buffer | Uint8Array, type: string, name: string, inline = true) {
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function stored(user: UserContext, key: string | null | undefined, name: string) {
  if (!key) return null;
  const f = await getFile(key);
  return f ? send(f.body, f.contentType, name) : null;
}

async function handle(user: UserContext, kind: string, id: string[], url: URL): Promise<Response | null> {
  if (!id.every((x) => UUID.test(x) || x === "all")) return null;
  switch (kind) {
    case "result": {
      const [examId, studentId] = id;
      const [r] = await withUser(user, (tx) => tx.select({ key: examResults.fileKey }).from(examResults).where(and(eq(examResults.examId, examId), eq(examResults.studentId, studentId))));
      return stored(user, r?.key, "report-card.pdf");
    }
    case "notice": {
      const [n] = await withUser(user, (tx) => tx.select({ key: notices.attachmentKey, name: notices.attachmentName }).from(notices).where(eq(notices.id, id[0])));
      return stored(user, n?.key, n?.name ?? "notice.pdf");
    }
    case "material": {
      const [m] = await withUser(user, (tx) => tx.select({ key: materials.fileKey, name: materials.fileName }).from(materials).where(eq(materials.id, id[0])));
      return stored(user, m?.key, m?.name ?? "file");
    }
    case "photo":
    case "thumb": {
      const [p] = await withUser(user, (tx) => tx.select({ f: eventPhotos.fileKey, t: eventPhotos.thumbKey }).from(eventPhotos).where(eq(eventPhotos.id, id[0])));
      return stored(user, kind === "photo" ? p?.f : p?.t, `${id[0]}.jpg`);
    }
    case "receipt": {
      if (!env.FEES_ENABLED) return new Response("Not found", { status: 404 });
      const r = await receiptPdf(user, id[0]);
      return send(r.pdf, "application/pdf", r.fileName);
    }
    case "attendance": {
      const r = await studentAttendancePdf(user, id[0]);
      return send(r.pdf, "application/pdf", r.fileName);
    }
    case "register": {
      const r = await monthlyRegisterXlsx(user, id[0], url.searchParams.get("month") ?? "");
      return send(r.data, XLSX, r.fileName, false);
    }
    case "fees-export": {
      if (!env.FEES_ENABLED) return new Response("Not found", { status: 404 });
      const r = await feeCollectionXlsx(user);
      return send(r.data, XLSX, r.fileName, false);
    }
    case "daily": {
      const classId = id[0] === "all" ? undefined : id[0];
      const date = url.searchParams.get("date") ?? undefined;
      if (url.searchParams.get("format") === "xlsx") {
        const r = await dailyAttendanceXlsx(user, date, classId);
        return send(r.data, XLSX, r.fileName, false);
      }
      const r = await dailyAttendancePdf(user, date, classId);
      return send(r.pdf, "application/pdf", r.fileName);
    }
    case "low-attendance": {
      const below = url.searchParams.get("below");
      const r = await lowAttendanceXlsx(user, {
        below: below ? Number(below) : undefined,
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined,
        classId: id[0] === "all" ? undefined : id[0],
      });
      return send(r.data, XLSX, r.fileName, false);
    }
    case "students-export": {
      const r = await studentsExportXlsx(user, { classId: id[0] === "all" ? undefined : id[0], includeLeft: url.searchParams.get("left") === "1" });
      return send(r.data, XLSX, r.fileName, false);
    }
  }
  return null;
}

export async function GET(req: Request, ctx: { params: Promise<{ kind: string; id: string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Please log in.", { status: 401 });
  const { kind, id } = await ctx.params;
  try {
    return (await handle(user, kind, id, new URL(req.url))) ?? new Response("Not found.", { status: 404 });
  } catch (e) {
    if (e instanceof ServiceError) return new Response(e.message, { status: e.code === "forbidden" ? 403 : e.code === "not_found" ? 404 : 400 });
    throw e;
  }
}
