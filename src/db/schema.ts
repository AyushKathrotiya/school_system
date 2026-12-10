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
  boolean,
  date,
  index,
  integer,
  jsonb,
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
