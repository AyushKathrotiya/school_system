/**
 * Result rules (D-018). Defaults follow the Maharashtra State Board pattern; the school can change
 * them in Settings (school.settings.passPercent / gradeBands).
 */
import type { MarkStatus, SchoolSettings } from "@/db/schema";

export const DEFAULT_PASS_PERCENT = 35;
export const DEFAULT_GRADE_BANDS = [
  { grade: "A1", min: 91 },
  { grade: "A2", min: 81 },
  { grade: "B1", min: 71 },
  { grade: "B2", min: 61 },
  { grade: "C1", min: 51 },
  { grade: "C2", min: 41 },
  { grade: "D", min: 33 },
  { grade: "E1", min: 21 },
  { grade: "E2", min: 0 },
];

export function rules(settings: Partial<SchoolSettings> | null | undefined) {
  const bands = [...(settings?.gradeBands?.length ? settings.gradeBands : DEFAULT_GRADE_BANDS)].sort((a, b) => b.min - a.min);
  return { passPercent: settings?.passPercent ?? DEFAULT_PASS_PERCENT, bands };
}

export function gradeFor(percent: number, bands: { grade: string; min: number }[]): string {
  return bands.find((b) => percent >= b.min)?.grade ?? bands[bands.length - 1]?.grade ?? "-";
}

export type SubjectMark = { subjectId: string; maxMarks: number; marks: number | null; status: MarkStatus };
export type SubjectOutcome = SubjectMark & { percent: number | null; grade: string; passed: boolean; counted: boolean };
export type StudentOutcome = { total: number; maxTotal: number; percentage: number; grade: string; passed: boolean; subjects: SubjectOutcome[] };

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * One student's result. Exempt subjects are left out of totals. Absent counts as 0 and fails that
 * subject. Overall pass = every counted subject at or above the pass percentage.
 */
export function computeOutcome(marks: SubjectMark[], r: ReturnType<typeof rules>): StudentOutcome {
  let total = 0;
  let maxTotal = 0;
  let passed = true;
  const subjects = marks.map((m): SubjectOutcome => {
    if (m.status === "exempt") return { ...m, percent: null, grade: "EX", passed: true, counted: false };
    const got = m.status === "absent" ? 0 : (m.marks ?? 0);
    const percent = m.maxMarks > 0 ? (got / m.maxMarks) * 100 : 0;
    const ok = percent >= r.passPercent && m.status !== "absent";
    total += got;
    maxTotal += m.maxMarks;
    if (!ok) passed = false;
    return { ...m, percent: round(percent, 2), grade: m.status === "absent" ? "AB" : gradeFor(percent, r.bands), passed: ok, counted: true };
  });
  const percentage = maxTotal > 0 ? round((total / maxTotal) * 100, 2) : 0;
  return { total: round(total, 1), maxTotal, percentage, grade: gradeFor(percentage, r.bands), passed: maxTotal > 0 && passed, subjects };
}

/** Standard competition ranking among students who passed (1, 2, 2, 4). Others get null. */
export function rankStudents<T extends { studentId: string; percentage: number; passed: boolean }>(rows: T[]): Map<string, number | null> {
  const ranks = new Map<string, number | null>();
  const passed = rows.filter((r) => r.passed).sort((a, b) => b.percentage - a.percentage);
  passed.forEach((r, i) => {
    const prev = passed[i - 1];
    ranks.set(r.studentId, prev && prev.percentage === r.percentage ? ranks.get(prev.studentId)! : i + 1);
  });
  for (const r of rows) if (!r.passed) ranks.set(r.studentId, null);
  return ranks;
}
