/** Student attendance report PDF (profile "Download report"). */
import { rgb } from "pdf-lib";
import { fit, GREEN, INK, letterhead, LINE, MUTED, NAVY, newDoc, RED, type School } from "./common";

export type AttendanceReportInput = {
  school: School;
  yearName: string;
  student: { name: string; className: string; rollNo: number; admissionNo: string };
  months: { label: string; present: number; absent: number }[];
  absences: { date: string; status: string; reason: string | null }[];
};

export async function renderAttendanceReport(i: AttendanceReportInput): Promise<Uint8Array> {
  const { doc, fonts } = await newDoc(`Attendance - ${i.student.name}`);
  const page = doc.addPage([595.28, 841.89]);
  const { width } = page.getSize();
  let y = await letterhead(doc, page, i.school, fonts);
  y -= 20;
  page.drawText(`ATTENDANCE REPORT  ·  ${i.yearName}`, { x: 40, y, size: 12, font: fonts.bold, color: INK });
  y -= 20;
  page.drawText(fit(`${i.student.name}  ·  Class ${i.student.className}  ·  Roll ${i.student.rollNo}  ·  Adm. ${i.student.admissionNo}`, fonts.reg, 10, width - 80), { x: 40, y, size: 10, font: fonts.reg, color: INK });
  const present = i.months.reduce((a, m) => a + m.present, 0);
  const absent = i.months.reduce((a, m) => a + m.absent, 0);
  const total = present + absent;
  y -= 26;
  page.drawText(`Present ${present}   Absent ${absent}   Days ${total}   Attendance ${total ? Math.round((present / total) * 1000) / 10 : 0}%`, { x: 40, y, size: 11, font: fonts.bold, color: NAVY });

  // Month-wise bars
  y -= 30;
  const chartH = 140;
  const barW = Math.min(34, (width - 100) / Math.max(1, i.months.length) - 8);
  const max = Math.max(1, ...i.months.map((m) => m.present + m.absent));
  page.drawLine({ start: { x: 40, y: y - chartH }, end: { x: width - 40, y: y - chartH }, thickness: 0.8, color: LINE });
  i.months.forEach((m, n) => {
    const x = 50 + n * (barW + 8);
    const hp = (m.present / max) * (chartH - 20);
    const ha = (m.absent / max) * (chartH - 20);
    page.drawRectangle({ x, y: y - chartH, width: barW, height: hp, color: GREEN });
    page.drawRectangle({ x, y: y - chartH + hp, width: barW, height: ha, color: RED });
    page.drawText(m.label, { x, y: y - chartH - 12, size: 7.5, font: fonts.reg, color: MUTED });
    if (m.present + m.absent) {
      const pct = `${Math.round((m.present / (m.present + m.absent)) * 100)}%`;
      page.drawText(pct, { x, y: y - chartH + hp + ha + 3, size: 7, font: fonts.reg, color: INK });
    }
  });
  page.drawRectangle({ x: width - 160, y: y - 8, width: 8, height: 8, color: GREEN });
  page.drawText("Present", { x: width - 148, y: y - 8, size: 8, font: fonts.reg, color: MUTED });
  page.drawRectangle({ x: width - 100, y: y - 8, width: 8, height: 8, color: RED });
  page.drawText("Absent", { x: width - 88, y: y - 8, size: 8, font: fonts.reg, color: MUTED });
  y -= chartH + 40;

  page.drawText("Absences", { x: 40, y, size: 11, font: fonts.bold, color: INK });
  y -= 16;
  if (!i.absences.length) page.drawText("No absences.", { x: 40, y, size: 10, font: fonts.reg, color: MUTED });
  for (const a of i.absences) {
    if (y < 60) break;
    page.drawRectangle({ x: 40, y: y - 4, width: width - 80, height: 16, color: rgb(0.98, 0.98, 0.99) });
    page.drawText(a.date.split("-").reverse().join("/"), { x: 46, y, size: 9.5, font: fonts.reg, color: INK });
    page.drawText(a.status, { x: 140, y, size: 9.5, font: fonts.reg, color: INK });
    page.drawText(a.reason ?? "-", { x: 230, y, size: 9.5, font: fonts.reg, color: MUTED });
    y -= 17;
  }
  return doc.save();
}
