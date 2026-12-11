/** Daily attendance report PDF (REP-01): class-wise counts and the absent list, for the school or one class. */
import { rgb, type PDFPage } from "pdf-lib";
import { fit, GREEN, INK, letterhead, LINE, MUTED, NAVY, newDoc, RED, type School } from "./common";

export type DailyReportInput = {
  school: School;
  /** "Whole school" or "Class 7-B" */
  scope: string;
  date: string;
  totals: { students: number; present: number; absent: number; classesMarked: number; classes: number };
  classes: { name: string; total: number; present: number; absent: number; markedAt: Date | null; markedBy: string | null }[];
  absentees: { name: string; className: string; rollNo: number | null; status: string; reason: string | null; phone: string | null }[];
};

const A4: [number, number] = [595.28, 841.89];
const dmy = (d: string) => d.split("-").reverse().join("/");
const time = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export async function renderDailyReport(i: DailyReportInput): Promise<Uint8Array> {
  const { doc, fonts } = await newDoc(`Daily attendance ${i.date}`);
  let page: PDFPage = doc.addPage(A4);
  const { width } = page.getSize();
  let y = await letterhead(doc, page, i.school, fonts);
  const text = (t: string, x: number, size = 9.5, bold = false, color = INK, max = width - x - 40) =>
    page.drawText(fit(t, bold ? fonts.bold : fonts.reg, size, max), { x, y, size, font: bold ? fonts.bold : fonts.reg, color });
  /** Start a new page when fewer than `need` points are left; repeat the section heading. */
  const room = (need: number, heading?: () => void) => {
    if (y - need > 50) return;
    page = doc.addPage(A4);
    y = A4[1] - 50;
    text(`Daily attendance, ${dmy(i.date)} (continued)`, 40, 9, false, MUTED);
    y -= 22;
    heading?.();
  };

  y -= 20;
  text(`DAILY ATTENDANCE REPORT  ·  ${dmy(i.date)}`, 40, 12, true);
  y -= 16;
  text(i.scope, 40, 10, false, MUTED);
  y -= 24;
  const t = i.totals;
  const pct = t.present + t.absent ? Math.round((t.present / (t.present + t.absent)) * 1000) / 10 : null;
  text(`Present ${t.present}   Absent ${t.absent}   Students ${t.students}   Attendance ${pct === null ? "-" : `${pct}%${t.classesMarked < t.classes ? " of marked classes" : ""}`}   Classes marked ${t.classesMarked}/${t.classes}`, 40, 10.5, true, NAVY);

  // Class-wise table
  const cols = [40, 150, 215, 280, 345, 420];
  const classHead = () => {
    ["Class", "Students", "Present", "Absent", "%", "Marked"].forEach((h, n) => text(h, cols[n], 9, true, MUTED));
    y -= 6;
    page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.8, color: LINE });
    y -= 14;
  };
  y -= 30;
  text("Class-wise", 40, 11, true);
  y -= 18;
  classHead();
  for (const c of i.classes) {
    room(16, classHead);
    const p = c.present + c.absent ? `${Math.round((c.present / (c.present + c.absent)) * 100)}%` : "-";
    text(c.name, cols[0], 9.5, true);
    text(String(c.total), cols[1]);
    text(c.markedAt ? String(c.present) : "-", cols[2], 9.5, false, GREEN);
    text(c.markedAt ? String(c.absent) : "-", cols[3], 9.5, false, c.absent ? RED : INK);
    text(c.markedAt ? p : "-", cols[4]);
    text(c.markedAt ? `${time(c.markedAt)}${c.markedBy ? `, ${c.markedBy}` : ""}` : "Not marked", cols[5], 9.5, false, c.markedAt ? INK : RED);
    y -= 16;
  }

  // Absent list
  const aCols = [40, 210, 260, 300, 370, 460];
  const absentHead = () => {
    ["Student", "Class", "Roll", "Status", "Reason", "Parent phone"].forEach((h, n) => text(h, aCols[n], 9, true, MUTED));
    y -= 6;
    page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.8, color: LINE });
    y -= 14;
  };
  y -= 18;
  room(60);
  text(`Absent today (${i.absentees.length})`, 40, 11, true);
  y -= 18;
  if (!i.absentees.length) {
    text("Nobody is marked absent.", 40, 10, false, MUTED);
  } else {
    absentHead();
    i.absentees.forEach((a, n) => {
      room(16, absentHead);
      if (n % 2 === 0) page.drawRectangle({ x: 36, y: y - 4, width: width - 72, height: 16, color: rgb(0.98, 0.98, 0.99) });
      text(a.name, aCols[0], 9.5, false, INK, aCols[1] - aCols[0] - 8);
      text(a.className, aCols[1]);
      text(a.rollNo === null ? "-" : String(a.rollNo), aCols[2]);
      text(a.status === "leave" ? "Leave" : "Absent", aCols[3], 9.5, false, RED);
      text(a.reason ?? "-", aCols[4], 9.5, false, MUTED, aCols[5] - aCols[4] - 8);
      text(a.phone ?? "-", aCols[5]);
      y -= 16;
    });
  }

  const pages = doc.getPages();
  pages.forEach((p, n) =>
    p.drawText(`Page ${n + 1} of ${pages.length}`, { x: width - 100, y: 28, size: 8, font: fonts.reg, color: MUTED }),
  );
  return doc.save();
}
