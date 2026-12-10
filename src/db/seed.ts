/**
 * Development seed data, based on the mockups shown to the school.
 * Run: npm run db:seed   (wipes and recreates all data in the database from DATABASE_URL)
 *
 * Demo logins (password for all who have set one: School@123):
 *   Office admin   admin@pgvora.test
 *   Principal      principal@pgvora.test
 *   Teacher        9800000001  Mrs. Kavita Shah (Class teacher 7-B, English)
 *   Teacher        9800000002  Mr. Nilesh Patel (Maths)
 *   Parent         9800000011  Rajesh Patel (Aarav 7-B, Riya 3-A)
 *   Parent         9800000012  Meena Patel  (same children; not set up yet: use /setup with code 246 810)
 *   Other parents (981xxxxxxx) have not set up their accounts: print login slips to give them codes.
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as s from "./schema";
import { hashPassword, randomSecret } from "../lib/auth/password";

const DEMO_SETUP_CODE = "246810";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema: s });

const FIRST = ["Aarav", "Diya", "Kabir", "Ananya", "Vihaan", "Isha", "Rohan", "Saanvi", "Arjun", "Myra",
  "Krish", "Aanya", "Dhruv", "Kavya", "Yash", "Jiya", "Om", "Pari", "Reyansh", "Tanvi", "Aditya", "Nisha",
  "Harsh", "Riddhi", "Parth", "Sneha", "Meet", "Khushi", "Neel", "Prisha", "Jay", "Hetvi", "Ved", "Mahi",
  "Rudra", "Siya", "Darsh", "Navya", "Aryan", "Zoya"];
const LAST = ["Patel", "Shah", "Mehta", "Joshi", "Desai", "Parmar", "Trivedi", "Rana", "Chauhan", "Bhatt",
  "Solanki", "Thakkar", "Vora", "Jain", "Doshi", "Gandhi", "Modi", "Pandya", "Kapadia", "Sheth"];
const HOUSES = ["red", "blue", "green", "yellow"] as const;
const BLOOD = ["A+", "B+", "O+", "AB+", "A-", "B-", "O-"];

async function main() {
  console.log("Seeding…");
  await db.execute(sql`TRUNCATE schools, users, sessions RESTART IDENTITY CASCADE`);

  const pw = await hashPassword("School@123");
  const unusable = await hashPassword(randomSecret()); // nobody knows it: the account needs a setup code
  const now = new Date();

  const [school] = await db
    .insert(s.schools)
    .values({
      name: "Pravinkumar G. Vora School",
      shortName: "PGV School",
      trustName: "Sai Kiran Charitable Trust",
      motto: "Knowledge is Strength Supreme",
      address: "Mira Road (E), Thane – 401 107, Maharashtra",
      phone: "022 2811 0819",
      email: "pgvoraschool@gmail.com",
    })
    .returning();

  const [year] = await db
    .insert(s.academicYears)
    .values({ schoolId: school.id, name: "2026–27", startDate: "2026-06-08", endDate: "2027-04-30", isCurrent: true })
    .returning();

  const houseRows = await db
    .insert(s.houses)
    .values(HOUSES.map((c, i) => ({ schoolId: school.id, name: c[0].toUpperCase() + c.slice(1), color: c, sortOrder: i })))
    .returning();
  const house = Object.fromEntries(houseRows.map((h) => [h.color, h.id])) as Record<(typeof HOUSES)[number], string>;

  const subjectRows = await db
    .insert(s.subjects)
    .values(["English", "Maths", "Science", "Social Studies", "Gujarati", "Hindi", "Grammar"].map((name) => ({ schoolId: school.id, name })))
    .returning();
  const subject = Object.fromEntries(subjectRows.map((r) => [r.name, r.id]));

  // Staff
  const staff = await db
    .insert(s.users)
    .values([
      { schoolId: school.id, role: "admin", name: "Office Admin", email: "admin@pgvora.test", passwordHash: pw, passwordSetAt: now },
      { schoolId: school.id, role: "principal", name: "Principal", email: "principal@pgvora.test", passwordHash: pw, passwordSetAt: now },
      { schoolId: school.id, role: "teacher", name: "Mrs. Kavita Shah", phone: "9800000001", title: "English", passwordHash: pw, passwordSetAt: now },
      { schoolId: school.id, role: "teacher", name: "Mr. Nilesh Patel", phone: "9800000002", title: "Maths", passwordHash: pw, passwordSetAt: now },
      { schoolId: school.id, role: "teacher", name: "Mrs. Vaishali Mehta", phone: "9800000003", title: "Science", passwordHash: pw, passwordSetAt: now },
    ])
    .returning();
  const [, , kavita, nilesh, vaishali] = staff;

  // Classes
  const classDefs = [
    { grade: "3", section: "A", teacher: vaishali.id, order: 30 },
    { grade: "4", section: "A", teacher: vaishali.id, order: 40 },
    { grade: "6", section: "C", teacher: nilesh.id, order: 63 },
    { grade: "7", section: "A", teacher: nilesh.id, order: 71 },
    { grade: "7", section: "B", teacher: kavita.id, order: 72 },
    { grade: "9", section: "A", teacher: nilesh.id, order: 91 },
  ];
  const classRows = await db
    .insert(s.classes)
    .values(classDefs.map((c) => ({ schoolId: school.id, academicYearId: year.id, grade: c.grade, section: c.section, classTeacherId: c.teacher, sortOrder: c.order })))
    .returning();
  const cls = Object.fromEntries(classRows.map((c) => [`${c.grade}-${c.section}`, c.id]));

  // Kavita's timetable today matches the mockup: 7-B, 9-A, 6-C, 7-A.
  await db.insert(s.teacherAssignments).values([
    { teacherId: kavita.id, classId: cls["7-B"], subjectId: subject.English, startsAt: "07:30" },
    { teacherId: kavita.id, classId: cls["9-A"], subjectId: subject.English, startsAt: "08:15" },
    { teacherId: kavita.id, classId: cls["6-C"], subjectId: subject.Grammar, startsAt: "10:00" },
    { teacherId: kavita.id, classId: cls["7-A"], subjectId: subject.English, startsAt: "11:30" },
    { teacherId: nilesh.id, classId: cls["7-B"], subjectId: subject.Maths, startsAt: "09:00" },
    { teacherId: vaishali.id, classId: cls["3-A"], subjectId: subject.Science, startsAt: "07:30" },
  ]);

  // Students. 7-B uses the mockup names first, with Aarav at roll 12 as in the brief.
  const named7B: [string, string, (typeof HOUSES)[number]][] = [
    ["Diya", "Shah", "red"], ["Kabir", "Mehta", "green"], ["Ananya", "Joshi", "yellow"], ["Vihaan", "Desai", "red"],
    ["Isha", "Parmar", "blue"], ["Rohan", "Trivedi", "green"], ["Saanvi", "Rana", "yellow"], ["Arjun", "Chauhan", "blue"],
    ["Myra", "Bhatt", "red"], ["Krish", "Jain", "green"], ["Aanya", "Doshi", "yellow"],
  ];
  let admission = 1000;
  type NewStudent = typeof s.students.$inferInsert;
  const studentValues: NewStudent[] = [];
  const mk = (classKey: string, roll: number, first: string, last: string, h: (typeof HOUSES)[number]): NewStudent => ({
    schoolId: school.id,
    admissionNo: `PGV${++admission}`,
    rollNo: roll,
    firstName: first,
    lastName: last,
    classId: cls[classKey],
    houseId: house[h],
    dob: `20${classKey.startsWith("3") ? "18" : classKey.startsWith("4") ? "17" : classKey.startsWith("6") ? "15" : classKey.startsWith("7") ? "14" : "12"}-0${(roll % 9) + 1}-1${roll % 10}`,
    bloodGroup: BLOOD[roll % BLOOD.length],
    address: `${(roll * 7) % 300 + 1}, Shanti Nagar, Mira Road (E), Thane 401107`,
  });

  // Generated filler names must never repeat a mockup name (e.g. a second "Aarav Patel") or each other.
  const used = new Set(["Aarav Patel", "Riya Patel", "Riya Thakkar", "Dev Solanki", ...named7B.map(([f, l]) => `${f} ${l}`)]);
  const filler = (i: number, j: number): [string, string] => {
    for (let k = 0; ; k++) {
      const name: [string, string] = [FIRST[(i + k) % FIRST.length], LAST[(j + k * 3) % LAST.length]];
      if (!used.has(name.join(" "))) {
        used.add(name.join(" "));
        return name;
      }
    }
  };

  for (let roll = 1; roll <= 40; roll++) {
    if (roll === 12) studentValues.push(mk("7-B", 12, "Aarav", "Patel", "blue"));
    else if (roll <= 11) studentValues.push(mk("7-B", roll, ...named7B[roll - 1]));
    else studentValues.push(mk("7-B", roll, ...filler(roll * 3, roll * 7), HOUSES[roll % 4]));
  }
  const fill = (classKey: string, count: number, special: Record<number, [string, string, (typeof HOUSES)[number]]> = {}) => {
    for (let roll = 1; roll <= count; roll++) {
      const sp = special[roll];
      studentValues.push(sp ? mk(classKey, roll, ...sp) : mk(classKey, roll, ...filler(roll * 5 + classKey.length, roll * 11 + count), HOUSES[(roll + 1) % 4]));
    }
  };
  fill("3-A", 30, { 8: ["Riya", "Patel", "green"] });
  fill("4-A", 30, { 5: ["Riya", "Thakkar", "green"] });
  fill("6-C", 32);
  fill("7-A", 36);
  fill("9-A", 34, { 3: ["Dev", "Solanki", "red"] });

  const studentRows = await db.insert(s.students).values(studentValues).returning();

  // Guardians: the Patel parents share two children; every other student gets one parent login.
  const [rajesh, meena] = await db
    .insert(s.users)
    .values([
      { schoolId: school.id, role: "parent", name: "Rajesh Patel", phone: "9800000011", passwordHash: pw, passwordSetAt: now },
      {
        schoolId: school.id,
        role: "parent",
        name: "Meena Patel",
        phone: "9800000012",
        passwordHash: unusable,
        preferredLanguage: "gu",
        // Demo of the first-login flow (D-015): a known setup code, valid 30 days from seeding.
        setupCodeHash: await hashPassword(DEMO_SETUP_CODE),
        setupCodeExpiresAt: new Date(Date.now() + 30 * 86400_000),
      },
    ])
    .returning();
  const aarav = studentRows.find((r) => r.firstName === "Aarav" && r.lastName === "Patel")!;
  const riya = studentRows.find((r) => r.firstName === "Riya" && r.lastName === "Patel")!;
  await db.insert(s.studentGuardians).values([
    { studentId: aarav.id, userId: rajesh.id, relation: "father", isPrimary: true },
    { studentId: riya.id, userId: rajesh.id, relation: "father", isPrimary: true },
    { studentId: aarav.id, userId: meena.id, relation: "mother" },
    { studentId: riya.id, userId: meena.id, relation: "mother" },
  ]);

  const others = studentRows.filter((r) => r.id !== aarav.id && r.id !== riya.id);
  const parentUsers = await db
    .insert(s.users)
    .values(
      others.map((st, i) => ({
        schoolId: school.id,
        role: "parent" as const,
        name: `${["Mahesh", "Suresh", "Nitin", "Kiran", "Jignesh", "Hitesh", "Paresh", "Alpesh"][i % 8]} ${st.lastName}`,
        phone: `981${String(i + 1).padStart(7, "0")}`,
        passwordHash: unusable,
        preferredLanguage: (["en", "hi", "gu"] as const)[i % 3],
      })),
    )
    .returning();
  await db.insert(s.studentGuardians).values(
    others.map((st, i) => ({ studentId: st.id, userId: parentUsers[i].id, relation: "father" as const, isPrimary: true })),
  );

  await db.insert(s.holidays).values([
    { schoolId: school.id, date: "2026-12-25", name: "Christmas" },
    { schoolId: school.id, date: "2027-01-26", name: "Republic Day" },
  ]);

  // Demo content for the other modules: a notice, events, a fee term and a draft exam.
  const admin = staff[0];
  const day = 86400_000;
  await db.insert(s.notices).values([
    {
      schoolId: school.id,
      category: "holiday",
      titleEn: "Christmas holiday",
      bodyEn: "School will remain closed on 25 December.",
      titleHi: "क्रिसमस की छुट्टी",
      bodyHi: "25 दिसंबर को स्कूल बंद रहेगा।",
      titleGu: "નાતાલની રજા",
      bodyGu: "25 ડિસેમ્બરે શાળા બંધ રહેશે.",
      showOnWebsite: true,
      publishAt: now,
      notifiedAt: now,
      createdBy: admin.id,
    },
    { schoolId: school.id, category: "meeting", titleEn: "7-B parent–teacher meeting", bodyEn: "Saturday, 10 am, in Class 7-B.", targetClassIds: [cls["7-B"]], publishAt: now, notifiedAt: now, createdBy: kavita.id },
  ]);
  await db.insert(s.events).values([
    { schoolId: school.id, title: "Annual Day", venue: "School hall", description: "Songs, dances and prize distribution.", startsAt: new Date(now.getTime() + 20 * day), showOnWebsite: true, createdBy: admin.id },
    { schoolId: school.id, title: "Sports Day", venue: "School ground", startsAt: new Date(now.getTime() - 30 * day), showOnWebsite: true, createdBy: admin.id },
  ]);
  const [fee] = await db
    .insert(s.feeStructures)
    .values({ schoolId: school.id, academicYearId: year.id, grade: "7", name: "Term 1 fees", amountPaise: 650000, dueDate: "2026-07-15" })
    .returning();
  const grade7 = studentRows.filter((r) => r.classId === cls["7-A"] || r.classId === cls["7-B"]);
  await db.insert(s.feeInvoices).values(grade7.map((st) => ({ schoolId: school.id, studentId: st.id, structureId: fee.id, title: fee.name, amountPaise: fee.amountPaise, dueDate: fee.dueDate })));
  const [exam] = await db.insert(s.exams).values({ schoolId: school.id, academicYearId: year.id, grade: "7", name: "Unit Test 1", status: "draft", createdBy: admin.id }).returning();
  await db.insert(s.examSubjects).values(["English", "Maths", "Science"].map((n, i) => ({ examId: exam.id, subjectId: subject[n], maxMarks: 25, sortOrder: i })));

  console.log(`Seeded ${studentRows.length} students, ${parentUsers.length + 2} parents, ${classRows.length} classes.`);
  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  await pool.end();
  process.exit(1);
});
