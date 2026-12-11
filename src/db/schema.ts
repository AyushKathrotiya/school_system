/**
 * Database schema (Drizzle ORM, PostgreSQL 16).
 *
 * Access control: every table that holds personal data has Row Level Security policies,
 * defined in the custom migration `src/db/migrations/*_rls.sql`. Requests made on behalf of a
 * logged-in user run through `withUser()` (src/lib/db.ts), which switches to the restricted
 * `school_app` role and sets `app.user_id` / `app.role` / `app.school_id` for the transaction.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------- Enums ----------
export const roleEnum = pgEnum("user_role", ["admin", "principal", "teacher", "parent", "student"]);
export const languageEnum = pgEnum("language", ["en", "hi", "gu"]);
export const relationEnum = pgEnum("guardian_relation", ["father", "mother", "guardian"]);
export const studentStatusEnum = pgEnum("student_status", ["active", "left"]);
export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "absent",
  "late",
  "leave",
]);
export const absenceReasonEnum = pgEnum("absence_reason", ["sick", "informed", "not_informed"]);
export const channelEnum = pgEnum("notification_channel", ["push", "sms", "whatsapp"]);
export const deliveryStatusEnum = pgEnum("delivery_status", ["queued", "sent", "failed", "skipped"]);

export const enrollmentOutcomeEnum = pgEnum("enrollment_outcome", ["promoted", "detained", "left", "passed_out"]);
export const examStatusEnum = pgEnum("exam_status", ["draft", "open", "locked", "published"]);
export const markStatusEnum = pgEnum("mark_status", ["scored", "absent", "exempt"]);
export const noticeCategoryEnum = pgEnum("notice_category", ["event", "exam", "holiday", "circular", "meeting", "admissions"]);
export const materialTypeEnum = pgEnum("material_type", ["notes", "video", "homework", "test"]);
export const invoiceStatusEnum = pgEnum("invoice_status", ["pending", "paid", "cancelled"]);
export const paymentStatusEnum = pgEnum("payment_status", ["created", "captured", "failed"]);
export const enquiryStatusEnum = pgEnum("enquiry_status", ["new", "contacted", "closed"]);
export const dataRequestKindEnum = pgEnum("data_request_kind", ["export", "delete"]);
export const staffAttendanceStatusEnum = pgEnum("staff_attendance_status", ["present", "absent", "half_day", "leave"]);

export type Role = (typeof roleEnum.enumValues)[number];
export type Language = (typeof languageEnum.enumValues)[number];
export type AttendanceStatus = (typeof attendanceStatusEnum.enumValues)[number];
export type AbsenceReason = (typeof absenceReasonEnum.enumValues)[number];

export type SchoolSettings = {
  /** "day" = one attendance per day (default); "period" = per period */
  attendanceMode: "day" | "period";
  /** "all" = notify present and absent; "absent_only" = only absent/late/leave */
  notifyMode: "all" | "absent_only";
  timezone: string;
  /** result rules (D-018); defaults in src/lib/services/grading.ts */
  passPercent?: number;
  gradeBands?: { grade: string; min: number }[];
  /** office may record cash/cheque payments; online gateway on/off (D-022) */
  onlineFees?: boolean;
};

// ---------- School setup ----------
export const schools = pgTable("schools", {
  id: id(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  trustName: text("trust_name"),
  motto: text("motto"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  logoUrl: text("logo_url"),
  settings: jsonb("settings")
    .$type<SchoolSettings>()
    .notNull()
    .default({ attendanceMode: "day", notifyMode: "all", timezone: "Asia/Kolkata" }),
  createdAt: createdAt(),
});

export const academicYears = pgTable("academic_years", {
  id: id(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => schools.id),
  name: text("name").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  isCurrent: boolean("is_current").notNull().default(false),
});

export const houses = pgTable("houses", {
  id: id(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => schools.id),
  name: text("name").notNull(),
  /** colour key: red | blue | green | yellow (maps to design tokens) */
  color: text("color").notNull(),
  sortOrder: smallint("sort_order").notNull().default(0),
});

export const subjects = pgTable("subjects", {
  id: id(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => schools.id),
  name: text("name").notNull(),
});

export const holidays = pgTable(
  "holidays",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    date: date("date").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("holidays_school_date").on(t.schoolId, t.date)],
);

// ---------- Users & auth ----------
export const users = pgTable(
  "users",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    role: roleEnum("role").notNull(),
    name: text("name").notNull(),
    /** 10-digit Indian mobile number, used as login id for parents/teachers */
    phone: text("phone"),
    email: text("email"),
    /** subject shown for teachers, e.g. "English" */
    title: text("title"),
    passwordHash: text("password_hash").notNull(),
    /** legacy temporary-password flow; new accounts use setup codes instead (D-015) */
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    /** when the user last chose their own password (null = never: they need a setup code) */
    passwordSetAt: timestamp("password_set_at", { withTimezone: true }),
    /** one-time setup code (scrypt hash) for first login / forgotten password; see D-015 */
    setupCodeHash: text("setup_code_hash"),
    setupCodeExpiresAt: timestamp("setup_code_expires_at", { withTimezone: true }),
    setupCodeAttempts: smallint("setup_code_attempts").notNull().default(0),
    preferredLanguage: languageEnum("preferred_language").notNull().default("en"),
    notifyAttendance: boolean("notify_attendance").notNull().default(true),
    notifyHomework: boolean("notify_homework").notNull().default(true),
    notifyNotices: boolean("notify_notices").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("users_phone_unique").on(t.phone),
    uniqueIndex("users_email_unique").on(sql`lower(${t.email})`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 of the session token; the raw token only lives in the cookie */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

// ---------- Classes, students, guardians ----------
export const classes = pgTable(
  "classes",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYears.id),
    /** e.g. "7" or "Nursery" */
    grade: text("grade").notNull(),
    /** e.g. "B" */
    section: text("section").notNull(),
    classTeacherId: uuid("class_teacher_id").references(() => users.id),
    sortOrder: smallint("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("classes_year_grade_section").on(t.academicYearId, t.grade, t.section)],
);

/** Subject teachers (and class teachers) assigned to a class. */
export const teacherAssignments = pgTable(
  "teacher_assignments",
  {
    id: id(),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id").references(() => subjects.id),
    /** optional "08:00" style start time used to order today's classes */
    startsAt: text("starts_at"),
  },
  (t) => [uniqueIndex("teacher_assignments_unique").on(t.teacherId, t.classId, t.subjectId)],
);

export const students = pgTable(
  "students",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    admissionNo: text("admission_no").notNull(),
    rollNo: integer("roll_no").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    dob: date("dob"),
    bloodGroup: text("blood_group"),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id),
    houseId: uuid("house_id").references(() => houses.id),
    address: text("address"),
    photoUrl: text("photo_url"),
    /** DPDP / photo policy: may this child appear in public website photos? */
    publicPhotoConsent: boolean("public_photo_consent").notNull().default(false),
    status: studentStatusEnum("status").notNull().default("active"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("students_school_admission").on(t.schoolId, t.admissionNo),
    index("students_class").on(t.classId),
  ],
);

export const studentGuardians = pgTable(
  "student_guardians",
  {
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    relation: relationEnum("relation").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.userId] }), index("sg_user").on(t.userId)],
);

// ---------- Attendance ----------
export const attendanceSessions = pgTable(
  "attendance_sessions",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id),
    date: date("date").notNull(),
    /** 0 = day-wise attendance; 1..n = period number */
    period: smallint("period").notNull().default(0),
    markedBy: uuid("marked_by")
      .notNull()
      .references(() => users.id),
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    durationSeconds: integer("duration_seconds"),
  },
  (t) => [uniqueIndex("attendance_sessions_unique").on(t.classId, t.date, t.period)],
);

/** Teacher/staff attendance, marked by the office (DSH-11). One row per person per day. */
export const staffAttendance = pgTable(
  "staff_attendance",
  {
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    status: staffAttendanceStatusEnum("status").notNull(),
    note: text("note"),
    markedBy: uuid("marked_by")
      .notNull()
      .references(() => users.id),
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] }), index("staff_attendance_school_date").on(t.schoolId, t.date)],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: id(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => attendanceSessions.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    status: attendanceStatusEnum("status").notNull(),
    reason: absenceReasonEnum("reason"),
    /** free-text note, required by the app when the office corrects a past day */
    note: text("note"),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("attendance_records_unique").on(t.sessionId, t.studentId),
    index("attendance_records_student").on(t.studentId),
  ],
);

/** Written by a database trigger on every change to attendance_records. */
export const attendanceAudit = pgTable("attendance_audit", {
  id: id(),
  recordId: uuid("record_id").notNull(),
  sessionId: uuid("session_id").notNull(),
  studentId: uuid("student_id").notNull(),
  oldStatus: attendanceStatusEnum("old_status"),
  newStatus: attendanceStatusEnum("new_status").notNull(),
  oldReason: absenceReasonEnum("old_reason"),
  newReason: absenceReasonEnum("new_reason"),
  note: text("note"),
  changedBy: uuid("changed_by").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Notifications ----------
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    studentId: uuid("student_id").references(() => students.id),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    url: text("url"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    /** prevents sending the same alert twice (e.g. "att:2026-12-10:<student>:absent:<user>") */
    dedupeKey: text("dedupe_key").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notifications_dedupe").on(t.dedupeKey),
    index("notifications_user_created").on(t.userId, t.createdAt),
  ],
);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: id(),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    channel: channelEnum("channel").notNull(),
    status: deliveryStatusEnum("status").notNull().default("queued"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("deliveries_notification").on(t.notificationId)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("push_endpoint_unique").on(t.endpoint)],
);

/** "Forgot password" requests from the login screen, handled by the office (D-015). */
export const passwordHelpRequests = pgTable(
  "password_help_requests",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ip: text("ip"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    resolution: text("resolution"),
  },
  (t) => [index("pwhelp_open").on(t.schoolId, t.resolvedAt)],
);

// ---------- General audit log ----------
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    schoolId: uuid("school_id").references(() => schools.id),
    actorId: uuid("actor_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_created").on(t.createdAt)],
);

// ---------- Year-by-year enrolment (D-017) ----------
export type EnrollmentOutcome = (typeof enrollmentOutcomeEnum.enumValues)[number];
/** One row per student per academic year: the class they were in and how the year ended. */
export const studentEnrollments = pgTable(
  "student_enrollments",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYears.id),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id),
    rollNo: integer("roll_no"),
    /** null while the year is running */
    outcome: enrollmentOutcomeEnum("outcome"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("enrollments_student_year").on(t.studentId, t.academicYearId), index("enrollments_class").on(t.classId)],
);

// ---------- Exams, marks and results (D-018) ----------
export type ExamStatus = (typeof examStatusEnum.enumValues)[number];
export type StaffAttendanceStatus = (typeof staffAttendanceStatusEnum.enumValues)[number];
export type MarkStatus = (typeof markStatusEnum.enumValues)[number];
/** An exam for one standard (all divisions) in one year, e.g. "First Term" for Std 7. */
export const exams = pgTable(
  "exams",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYears.id),
    grade: text("grade").notNull(),
    name: text("name").notNull(),
    /** the year-end exam: its result pre-fills promotion */
    isAnnual: boolean("is_annual").notNull().default(false),
    /** marks = computed from entered marks; upload = the school uploads one PDF per student (D-027) */
    source: text("source", { enum: ["marks", "upload"] }).notNull().default("marks"),
    status: examStatusEnum("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("exams_year_grade_name").on(t.academicYearId, t.grade, t.name)],
);

export const examSubjects = pgTable(
  "exam_subjects",
  {
    id: id(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id),
    maxMarks: smallint("max_marks").notNull(),
    sortOrder: smallint("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("exam_subjects_unique").on(t.examId, t.subjectId)],
);

export const marks = pgTable(
  "marks",
  {
    examSubjectId: uuid("exam_subject_id")
      .notNull()
      .references(() => examSubjects.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    marks: numeric("marks", { precision: 5, scale: 1, mode: "number" }),
    status: markStatusEnum("status").notNull().default("scored"),
    enteredBy: uuid("entered_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.examSubjectId, t.studentId] })],
);

export const examResults = pgTable(
  "exam_results",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id),
    // Null for uploaded results (only the PDF is known).
    total: numeric("total", { precision: 7, scale: 1, mode: "number" }),
    maxTotal: integer("max_total"),
    percentage: numeric("percentage", { precision: 5, scale: 2, mode: "number" }),
    grade: text("grade"),
    passed: boolean("passed"),
    /** hidden from parents (school's choice, e.g. pending dues) */
    withheld: boolean("withheld").notNull().default(false),
    /** rank within the division (ties share a rank); null if not passed */
    rank: smallint("rank"),
    /** storage key of the generated report card PDF */
    fileKey: text("file_key"),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.examId, t.studentId] })],
);

// ---------- Notices (R3) ----------
export type NoticeCategory = (typeof noticeCategoryEnum.enumValues)[number];
export const notices = pgTable(
  "notices",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    category: noticeCategoryEnum("category").notNull(),
    titleEn: text("title_en").notNull(),
    bodyEn: text("body_en").notNull(),
    titleHi: text("title_hi"),
    bodyHi: text("body_hi"),
    titleGu: text("title_gu"),
    bodyGu: text("body_gu"),
    attachmentKey: text("attachment_key"),
    attachmentName: text("attachment_name"),
    /** empty = whole school */
    targetClassIds: uuid("target_class_ids").array().notNull().default(sql`'{}'::uuid[]`),
    showOnWebsite: boolean("show_on_website").notNull().default(false),
    pinned: boolean("pinned").notNull().default(false),
    /** hidden from lists after this time (still kept) */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    /** null = draft; a future time = scheduled */
    publishAt: timestamp("publish_at", { withTimezone: true }),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("notices_school_publish").on(t.schoolId, t.publishAt)],
);

/** Who opened a notice (read count, NOT-12). */
export const noticeReads = pgTable(
  "notice_reads",
  {
    noticeId: uuid("notice_id")
      .notNull()
      .references(() => notices.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.noticeId, t.userId] })],
);

// ---------- Events & photos (R4) ----------
export const events = pgTable(
  "events",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    title: text("title").notNull(),
    description: text("description"),
    venue: text("venue"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    coverPhotoId: uuid("cover_photo_id"),
    showOnWebsite: boolean("show_on_website").notNull().default(false),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("events_school_starts").on(t.schoolId, t.startsAt)],
);

export const eventPhotos = pgTable(
  "event_photos",
  {
    id: id(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull(),
    thumbKey: text("thumb_key").notNull(),
    width: integer("width"),
    height: integer("height"),
    /** approved for the public website gallery */
    isPublic: boolean("is_public").notNull().default(false),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("event_photos_event").on(t.eventId)],
);

// ---------- Study materials ----------
export type MaterialType = (typeof materialTypeEnum.enumValues)[number];
export const materials = pgTable(
  "materials",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id),
    chapter: text("chapter"),
    title: text("title").notNull(),
    description: text("description"),
    type: materialTypeEnum("type").notNull(),
    fileKey: text("file_key"),
    fileName: text("file_name"),
    videoUrl: text("video_url"),
    dueDate: date("due_date"),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("materials_class_created").on(t.classId, t.createdAt)],
);

// ---------- Fees (R5) ----------
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];
/** A fee item for a standard in a year, e.g. "Term 1 tuition" ₹12,000 due 15 Jun. Amounts in paise. */
export const feeStructures = pgTable("fee_structures", {
  id: id(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => schools.id),
  academicYearId: uuid("academic_year_id")
    .notNull()
    .references(() => academicYears.id),
  grade: text("grade").notNull(),
  name: text("name").notNull(),
  amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
  dueDate: date("due_date").notNull(),
  createdAt: createdAt(),
});

export const feeInvoices = pgTable(
  "fee_invoices",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    structureId: uuid("structure_id").references(() => feeStructures.id),
    title: text("title").notNull(),
    amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
    dueDate: date("due_date").notNull(),
    status: invoiceStatusEnum("status").notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    receiptNo: text("receipt_no"),
    lastReminderAt: timestamp("last_reminder_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("invoices_student_structure").on(t.studentId, t.structureId),
    uniqueIndex("invoices_receipt_no").on(t.schoolId, t.receiptNo),
    index("invoices_status_due").on(t.schoolId, t.status, t.dueDate),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => feeInvoices.id),
    /** "razorpay" or "offline" (cash / cheque / bank transfer recorded by the office) */
    gateway: text("gateway").notNull(),
    orderId: text("order_id"),
    paymentId: text("payment_id"),
    amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
    status: paymentStatusEnum("status").notNull().default("created"),
    method: text("method"),
    note: text("note"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    raw: jsonb("raw").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payments_order").on(t.orderId), uniqueIndex("payments_payment").on(t.paymentId), index("payments_invoice").on(t.invoiceId)],
);

/** Webhook deliveries already processed (idempotency: the gateway retries). */
export const webhookEvents = pgTable("webhook_events", {
  id: text("id").primaryKey(),
  gateway: text("gateway").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Website enquiries ----------
export const admissionEnquiries = pgTable(
  "admission_enquiries",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id),
    studentName: text("student_name").notNull(),
    classApplying: text("class_applying").notNull(),
    parentName: text("parent_name").notNull(),
    mobile: text("mobile").notNull(),
    message: text("message"),
    status: enquiryStatusEnum("status").notNull().default("new"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("enquiries_school_created").on(t.schoolId, t.createdAt)],
);

// ---------- Privacy (DPDP Act 2023) ----------
export const consents = pgTable(
  "consents",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** version of the privacy notice that was accepted */
    version: text("version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
    ip: text("ip"),
  },
  (t) => [uniqueIndex("consents_user_version").on(t.userId, t.version)],
);

export const dataRequests = pgTable("data_requests", {
  id: id(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => schools.id),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: dataRequestKindEnum("kind").notNull(),
  note: text("note"),
  createdAt: createdAt(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: uuid("resolved_by").references(() => users.id),
});
