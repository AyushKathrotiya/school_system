/** Report card PDF generated from marks (D-018). */
import { rgb } from "pdf-lib";
import { fit, GREEN, INK, latin, letterhead, LINE, MUTED, NAVY, newDoc, RED, type School } from "./common";
import type { StudentOutcome } from "@/lib/services/grading";

export type ReportCardInput = {
  school: School;
  examName: string;
  yearName: string;
  student: { name: string; className: string; rollNo: number | null; admissionNo: string; dob: string | null };
  subjects: { name: string; maxMarks: number }[];
  outcome: StudentOutcome;
  rank: number | null;
  classSize: number;
  attendance: { present: number; total: number } | null;
  passPercent: number;
};

export async function renderReportCard(i: ReportCardInput): Promise<Uint8Array> {
  const { doc, fonts } = await newDoc(`${i.examName} - ${i.student.name}`);
  const page = doc.addPage([595.28, 841.89]); // A4
  const { width } = page.getSize();
  let y = await letterhead(doc, page, i.school, fonts);

  const title = `PROGRESS REPORT  ·  ${i.examName.toUpperCase()}  ·  ${i.yearName}`;
  y -= 18;
  page.drawText(latin(title), { x: (width - fonts.bold.widthOfTextAtSize(latin(title), 12)) / 2, y, size: 12, font: fonts.bold, color: INK });

  // Student details
  y -= 30;
  const info: [string, string][] = [
    ["Name", i.student.name],
    ["Class", i.student.className],
    ["Roll No.", i.student.rollNo != null ? String(i.student.rollNo) : "-"],
    ["Admission No.", i.student.admissionNo],
    ["Date of birth", i.student.dob ? i.student.dob.split("-").reverse().join("/") : "-"],
  ];
  info.forEach(([k, v], n) => {
    const col = n % 2;
    const row = Math.floor(n / 2);
    const x = 40 + col * 260;
    const yy = y - row * 17;
    page.drawText(`${k}:`, { x, y: yy, size: 10, font: fonts.reg, color: MUTED });
    page.drawText(fit(v, fonts.bold, 10, 170), { x: x + 85, y: yy, size: 10, font: fonts.bold, color: INK });
  });
  y -= Math.ceil(info.length / 2) * 17 + 16;

  // Marks table
  const cols = [
    { title: "Subject", x: 40, w: 205 },
    { title: "Max", x: 245, w: 70 },
    { title: "Obtained", x: 315, w: 80 },
    { title: "Grade", x: 395, w: 70 },
    { title: "Result", x: 465, w: 90 },
  ];
  const rowH = 22;
  page.drawRectangle({ x: 40, y: y - rowH + 6, width: width - 80, height: rowH, color: rgb(0.92, 0.94, 0.98) });
  for (const c of cols) page.drawText(c.title, { x: c.x + 6, y: y - 9, size: 10, font: fonts.bold, color: NAVY });
  y -= rowH;
  i.outcome.subjects.forEach((s, n) => {
    const name = i.subjects[n]?.name ?? "";
    const obtained = s.status === "absent" ? "Absent" : s.status === "exempt" ? "Exempt" : String(s.marks ?? 0);
    const result = !s.counted ? "-" : s.passed ? "Pass" : "Needs improvement";
    const cells = [name, String(s.maxMarks), obtained, s.grade, result];
    cells.forEach((v, k) =>
      page.drawText(fit(v, fonts.reg, 10, cols[k].w - 10), { x: cols[k].x + 6, y: y - 9, size: 10, font: fonts.reg, color: k === 4 && s.counted && !s.passed ? RED : INK }),
    );
    page.drawLine({ start: { x: 40, y: y - rowH + 6 }, end: { x: width - 40, y: y - rowH + 6 }, thickness: 0.6, color: LINE });
    y -= rowH;
  });

  // Totals
  y -= 6;
  page.drawRectangle({ x: 40, y: y - rowH + 6, width: width - 80, height: rowH, color: rgb(0.96, 0.97, 0.99) });
  page.drawText("Total", { x: cols[0].x + 6, y: y - 9, size: 10, font: fonts.bold, color: INK });
  page.drawText(String(i.outcome.maxTotal), { x: cols[1].x + 6, y: y - 9, size: 10, font: fonts.bold, color: INK });
  page.drawText(String(i.outcome.total), { x: cols[2].x + 6, y: y - 9, size: 10, font: fonts.bold, color: INK });
  page.drawText(i.outcome.grade, { x: cols[3].x + 6, y: y - 9, size: 10, font: fonts.bold, color: INK });
  y -= rowH + 18;

  const summary: [string, string][] = [
    ["Percentage", `${i.outcome.percentage.toFixed(2)}%`],
    ["Overall grade", i.outcome.grade],
    ["Rank in class", i.rank ? `${i.rank} of ${i.classSize}` : "-"],
    ["Attendance", i.attendance && i.attendance.total > 0 ? `${i.attendance.present} / ${i.attendance.total} days (${Math.round((i.attendance.present / i.attendance.total) * 100)}%)` : "-"],
  ];
  summary.forEach(([k, v], n) => {
    page.drawText(`${k}:`, { x: 40, y: y - n * 17, size: 10, font: fonts.reg, color: MUTED });
    page.drawText(v, { x: 140, y: y - n * 17, size: 10, font: fonts.bold, color: INK });
  });
  const verdict = i.outcome.passed ? "PASS" : "NOT CLEARED";
  page.drawRectangle({ x: width - 190, y: y - 40, width: 150, height: 46, borderColor: i.outcome.passed ? GREEN : RED, borderWidth: 1.5 });
  page.drawText("Result", { x: width - 180, y: y - 8, size: 9, font: fonts.reg, color: MUTED });
  page.drawText(verdict, { x: width - 180, y: y - 30, size: 16, font: fonts.bold, color: i.outcome.passed ? GREEN : RED });
  y -= summary.length * 17 + 24;

  page.drawText(`Pass mark: ${i.passPercent}% in each subject. AB = absent, EX = exempt.`, { x: 40, y, size: 8.5, font: fonts.reg, color: MUTED });
  y -= 40;
  page.drawText("Remarks:", { x: 40, y, size: 10, font: fonts.reg, color: MUTED });
  page.drawLine({ start: { x: 95, y: y - 2 }, end: { x: width - 40, y: y - 2 }, thickness: 0.6, color: LINE });

  for (const [n, label] of ["Class Teacher", "Principal", "Parent"].entries()) {
    const x = 40 + n * 180;
    page.drawLine({ start: { x, y: 90 }, end: { x: x + 140, y: 90 }, thickness: 0.8, color: INK });
    page.drawText(label, { x, y: 76, size: 9, font: fonts.reg, color: MUTED });
  }
  page.drawText("Computer-generated report card.", { x: 40, y: 40, size: 7.5, font: fonts.reg, color: MUTED });
  return doc.save();
}
