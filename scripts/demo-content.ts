/**
 * Dev only: fills the demo school with realistic content so every screen has something to show:
 * 30 school days of past attendance, notices (one with a PDF), homework and notes, event photos and
 * a published result PDF for Std 7. Safe to run twice (it stops if the content is already there).
 *
 *   npx tsx scripts/demo-content.ts
 */
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { closeDb, systemDb, type UserContext } from "@/lib/db";
import { attendanceRecords, attendanceSessions, classes, events, holidays, notices, students, subjects, users } from "@/db/schema";
import { todayIST } from "@/lib/dates";
import { createNotice } from "@/lib/services/notices";
import { createMaterial } from "@/lib/services/materials";
import { addPhotos, setCover } from "@/lib/services/events";
import { createUploadExam, saveResultFiles } from "@/lib/services/result-uploads";
import { publishExam, setExamStatus } from "@/lib/services/exams";
import { exams } from "@/db/schema";
import { currentYear } from "@/lib/services/school";

if (process.env.NODE_ENV === "production") throw new Error("demo-content is for development only");

const MARK = "Annual Day rehearsal timetable";

async function ctx(where: ReturnType<typeof eq>): Promise<UserContext> {
  const [u] = await systemDb.select({ id: users.id, role: users.role, schoolId: users.schoolId }).from(users).where(where);
  return u;
}

async function pdf(title: string, lines: string[]) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawRectangle({ x: 0, y: 772, width: 595, height: 70, color: rgb(0.086, 0.188, 0.416) });
  page.drawText("Pravinkumar G. Vora School", { x: 40, y: 800, size: 18, font: bold, color: rgb(1, 1, 1) });
  page.drawText(title, { x: 40, y: 730, size: 16, font: bold, color: rgb(0.086, 0.188, 0.416) });
  lines.forEach((l, i) => page.drawText(l, { x: 40, y: 700 - i * 20, size: 12, font }));
  return Buffer.from(await doc.save());
}

async function photo(label: string, hue: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},65%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},70%,35%)"/></linearGradient></defs>
    <rect width="1200" height="900" fill="url(#g)"/>
    <circle cx="${300 + (hue % 500)}" cy="380" r="160" fill="rgba(255,255,255,.18)"/>
    <text x="60" y="830" font-family="sans-serif" font-size="64" font-weight="700" fill="white">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}

async function main() {
  const admin = await ctx(eq(users.email, "admin@pgvora.test"));
  const kavita = await ctx(eq(users.phone, "9800000001"));
  const nilesh = await ctx(eq(users.phone, "9800000002"));
  if ((await systemDb.select({ id: notices.id }).from(notices).where(eq(notices.titleEn, MARK))).length) {
    console.log("Demo content is already there.");
    return;
  }
  const year = await systemDb.transaction((tx) => currentYear(tx, admin.schoolId));
  const cls = await systemDb.select().from(classes).where(eq(classes.academicYearId, year.id));
  const byName = (n: string) => cls.find((c) => `${c.grade}-${c.section}` === n)!;
  const subj = await systemDb.select().from(subjects).where(eq(subjects.schoolId, admin.schoolId));
  const subject = (n: string) => subj.find((s) => s.name === n)!.id;

  // 1. Past attendance: the last 30 school days before today (no Sundays or holidays).
  const hol = new Set((await systemDb.select({ d: holidays.date }).from(holidays)).map((h) => h.d));
  const today = todayIST();
  const days: string[] = [];
  for (let d = new Date(`${today}T00:00:00Z`); days.length < 30; ) {
    d = new Date(d.getTime() - 86400_000);
    const iso = d.toISOString().slice(0, 10);
    if (iso < year.startDate) break;
    if (d.getUTCDay() !== 0 && !hol.has(iso)) days.push(iso);
  }
  let rnd = 7;
  const random = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  for (const c of cls) {
    const kids = await systemDb.select({ id: students.id, first: students.firstName }).from(students).where(and(eq(students.classId, c.id), eq(students.status, "active")));
    if (!kids.length) continue;
    for (const date of days) {
      const [s] = await systemDb
        .insert(attendanceSessions)
        .values({ schoolId: c.schoolId, classId: c.id, date, period: 0, markedBy: c.classTeacherId ?? admin.id, markedAt: new Date(`${date}T02:05:00Z`), durationSeconds: 20 + Math.floor(random() * 25) })
        .onConflictDoNothing()
        .returning({ id: attendanceSessions.id });
      if (!s) continue;
      await systemDb.insert(attendanceRecords).values(
        kids.map((k) => {
          const absent = random() < (k.first === "Ananya" ? 0.2 : 0.05);
          return { sessionId: s.id, studentId: k.id, status: absent ? ("absent" as const) : ("present" as const), reason: absent ? (["sick", "informed", "not_informed"] as const)[Math.floor(random() * 3)] : null, updatedBy: c.classTeacherId ?? admin.id };
        }),
      );
    }
  }
  console.log(`Attendance: ${days.length} days for ${cls.length} classes`);

  // 2. Notices.
  await createNotice(admin, {
    category: "event",
    titleEn: MARK,
    bodyEn: "Rehearsals for Annual Day start on Monday after school, 1:30 to 3:00 pm, in the school hall.\nStudents taking part should bring water and a light snack. The full timetable is attached.",
    titleHi: "वार्षिक दिवस रिहर्सल समय-सारणी",
    bodyHi: "वार्षिक दिवस की रिहर्सल सोमवार से स्कूल के बाद दोपहर 1:30 से 3:00 बजे तक स्कूल हॉल में होगी।\nभाग लेने वाले विद्यार्थी पानी और हल्का नाश्ता साथ लाएँ। पूरी समय-सारणी संलग्न है।",
    titleGu: "વાર્ષિક દિવસ રિહર્સલ સમયપત્રક",
    bodyGu: "વાર્ષિક દિવસનું રિહર્સલ સોમવારથી શાળા પછી બપોરે 1:30 થી 3:00 સુધી શાળાના હૉલમાં થશે.\nભાગ લેનાર વિદ્યાર્થીઓ પાણી અને હળવો નાસ્તો સાથે લાવે. સંપૂર્ણ સમયપત્રક જોડેલ છે.",
    publish: "now",
    pinned: true,
    showOnWebsite: true,
    attachment: { name: "annual-day-rehearsals.pdf", data: await pdf("Annual Day rehearsals", ["Monday to Friday, 1:30 to 3:00 pm", "Std 1 to 4: dance", "Std 5 to 7: drama", "Std 8 to 10: choir and anchoring"]) },
  });
  await createNotice(admin, {
    category: "exam",
    titleEn: "Second term exam timetable",
    bodyEn: "Second term exams for Std 5 to 10 begin on 12 January. Please see the attached timetable. Students must carry their hall ticket every day.",
    titleHi: "द्वितीय सत्र परीक्षा समय-सारणी",
    bodyHi: "कक्षा 5 से 10 की द्वितीय सत्र परीक्षाएँ 12 जनवरी से शुरू होंगी। समय-सारणी संलग्न है। विद्यार्थी हर दिन प्रवेश पत्र साथ लाएँ।",
    publish: "now",
    attachment: { name: "term-2-timetable.pdf", data: await pdf("Second term exam timetable", ["12 Jan  English", "13 Jan  Maths", "14 Jan  Science", "15 Jan  Social Studies", "16 Jan  Hindi / Gujarati"]) },
  });
  await createNotice(admin, { category: "circular", titleEn: "Winter uniform from 1 December", bodyEn: "Students may wear the school sweater from 1 December. Please label sweaters with the child's name and class.", publish: "now" });
  await createNotice(kavita, { category: "meeting", titleEn: "7-B reading week", bodyEn: "Next week each child in 7-B will read one short story aloud. Please help them choose a story at home.", targetClassIds: [byName("7-B").id], publish: "now" });
  console.log("Notices: 4");

  // 3. Materials for 7-B.
  const c7b = byName("7-B").id;
  const inDays = (n: number) => new Date(Date.parse(today) + n * 86400_000).toISOString().slice(0, 10);
  await createMaterial(kavita, { classId: c7b, subjectId: subject("English"), chapter: "Ch 4 · The Little Bird", title: "Write a paragraph about your favourite bird", description: "About 120 words. Use at least three describing words.", type: "homework", dueDate: inDays(2) });
  await createMaterial(kavita, { classId: c7b, subjectId: subject("English"), chapter: "Ch 4 · The Little Bird", title: "Chapter 4 notes", type: "notes", file: { name: "english-ch4-notes.pdf", data: await pdf("English · Chapter 4 notes", ["Summary of the story", "New words and meanings", "Questions and answers"]) } });
  await createMaterial(nilesh, { classId: c7b, subjectId: subject("Maths"), chapter: "Ch 6 · Fractions", title: "Exercise 6.2, questions 1 to 10", type: "homework", dueDate: inDays(4) });
  await createMaterial(nilesh, { classId: c7b, subjectId: subject("Maths"), chapter: "Ch 6 · Fractions", title: "Adding fractions, explained", type: "video", videoUrl: "https://www.youtube.com/watch?v=5juto2ze8Lg" });
  await createMaterial(nilesh, { classId: c7b, subjectId: subject("Maths"), chapter: "Ch 6 · Fractions", title: "Fractions class test", description: "20 marks, 30 minutes. Covers 6.1 and 6.2.", type: "test", dueDate: inDays(6) });
  console.log("Materials: 5");

  // 4. Photos for the past event.
  const [past] = await systemDb.select().from(events).where(eq(events.title, "Sports Day"));
  if (past) {
    const files = [];
    for (let i = 0; i < 8; i++) files.push({ name: `sports-${i + 1}.jpg`, data: await photo(`Sports Day ${i + 1}`, 20 + i * 40) });
    const ids = await addPhotos(admin, past.id, files);
    await setCover(admin, past.id, ids[0]);
    console.log("Photos: 8");
  }

  // 5. A published result PDF for every Std 7 student.
  const examId = await createUploadExam(admin, { grade: "7", name: "First Term" });
  const kids7 = await systemDb
    .select({ first: students.firstName, last: students.lastName, roll: students.rollNo, section: classes.section })
    .from(students)
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(and(eq(classes.academicYearId, year.id), eq(classes.grade, "7"), eq(students.status, "active")));
  const files = [];
  for (const k of kids7) files.push({ name: `7${k.section}_${k.roll}.pdf`, data: await pdf(`First Term report card: ${k.first} ${k.last}`, [`Class 7-${k.section}, Roll ${k.roll}`, "English  A", "Maths  A", "Science  B+", "Result: Passed"]) });
  await saveResultFiles(admin, examId, files);
  await publishExam(admin, examId);
  console.log(`Results: ${files.length} report cards published`);

  // 6. Open the seeded "Unit Test 1" so teachers can try marks entry.
  const [ut] = await systemDb.select().from(exams).where(and(eq(exams.name, "Unit Test 1"), eq(exams.status, "draft")));
  if (ut) await setExamStatus(admin, ut.id, "open");
}

main()
  .then(() => closeDb())
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
