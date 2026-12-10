-- Row Level Security.
--
-- The app connects as the table owner (role from DATABASE_URL). For every request made on behalf of a
-- logged-in user, src/lib/db.ts#withUser() runs:  SET LOCAL ROLE school_app;  and sets
-- app.user_id / app.role / app.school_id. school_app is NOT the owner and has no BYPASSRLS, so
-- every policy below applies. Background jobs and login run as the owner (no user context).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'school_app') THEN
    CREATE ROLE school_app NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
GRANT school_app TO CURRENT_USER;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO school_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO school_app;
--> statement-breakpoint

-- ---------- Context helpers ----------
CREATE OR REPLACE FUNCTION app.uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.role() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.role', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.school_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.school_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.is_staff() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT app.role() IN ('admin', 'principal') $$;
--> statement-breakpoint

-- SECURITY DEFINER: runs as owner (bypasses RLS) so policies can use them without recursion.
CREATE OR REPLACE FUNCTION app.my_student_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT student_id FROM student_guardians WHERE user_id = app.uid() $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.my_children_class_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT DISTINCT s.class_id FROM students s
   JOIN student_guardians sg ON sg.student_id = s.id
   WHERE sg.user_id = app.uid() $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.my_class_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM classes WHERE class_teacher_id = app.uid()
   UNION
   SELECT class_id FROM teacher_assignments WHERE teacher_id = app.uid() $$;
--> statement-breakpoint
-- Guardians of students in the teacher's classes (so a teacher can see parent contacts).
CREATE OR REPLACE FUNCTION app.my_class_guardian_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT sg.user_id FROM student_guardians sg
   JOIN students s ON s.id = sg.student_id
   WHERE s.class_id IN (SELECT app.my_class_ids()) $$;
--> statement-breakpoint
-- Teachers of the parent's children (class teacher + subject teachers).
CREATE OR REPLACE FUNCTION app.my_children_teacher_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT class_teacher_id FROM classes
     WHERE id IN (SELECT app.my_children_class_ids()) AND class_teacher_id IS NOT NULL
   UNION
   SELECT teacher_id FROM teacher_assignments WHERE class_id IN (SELECT app.my_children_class_ids()) $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.session_class_id(p_session uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT class_id FROM attendance_sessions WHERE id = p_session $$;
--> statement-breakpoint

-- ---------- Grants (table-level; rows are filtered by policies) ----------
GRANT SELECT ON schools, academic_years, houses, subjects, holidays, classes, teacher_assignments,
  students, student_guardians, users, attendance_sessions, attendance_records, attendance_audit,
  notifications, push_subscriptions, audit_log TO school_app;
--> statement-breakpoint
GRANT INSERT, UPDATE ON attendance_sessions, attendance_records TO school_app;
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON push_subscriptions TO school_app;
--> statement-breakpoint
GRANT UPDATE (read_at) ON notifications TO school_app;
--> statement-breakpoint
-- Users may change only their own preferences through the app role.
GRANT UPDATE (preferred_language, notify_attendance, notify_homework, notify_notices) ON users TO school_app;
--> statement-breakpoint
-- school_app can never read password hashes.
REVOKE SELECT (password_hash) ON users FROM school_app;
--> statement-breakpoint
REVOKE SELECT ON users FROM school_app;
--> statement-breakpoint
GRANT SELECT (id, school_id, role, name, phone, email, title, must_change_password, preferred_language,
  notify_attendance, notify_homework, notify_notices, is_active, last_login_at, created_at)
  ON users TO school_app;
--> statement-breakpoint

-- ---------- Enable RLS ----------
ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE academic_years ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE houses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE teacher_assignments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE student_guardians ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE attendance_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE attendance_audit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notification_deliveries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

-- ---------- Policies ----------
-- School-wide reference data: anyone logged in to the school may read.
CREATE POLICY school_read ON schools FOR SELECT TO school_app USING (id = app.school_id());
--> statement-breakpoint
CREATE POLICY ay_read ON academic_years FOR SELECT TO school_app USING (school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY houses_read ON houses FOR SELECT TO school_app USING (school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY subjects_read ON subjects FOR SELECT TO school_app USING (school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY holidays_read ON holidays FOR SELECT TO school_app USING (school_id = app.school_id());
--> statement-breakpoint

-- Users: self; staff see everyone in the school; teachers see staff + guardians of their students;
-- parents see the teachers of their children.
CREATE POLICY users_read ON users FOR SELECT TO school_app USING (
  school_id = app.school_id() AND (
    id = app.uid()
    OR app.is_staff()
    OR (app.role() = 'teacher' AND (role IN ('admin', 'principal', 'teacher') OR id IN (SELECT app.my_class_guardian_ids())))
    OR (app.role() = 'parent' AND id IN (SELECT app.my_children_teacher_ids()))
  )
);
--> statement-breakpoint
CREATE POLICY users_update_self ON users FOR UPDATE TO school_app
  USING (id = app.uid()) WITH CHECK (id = app.uid());
--> statement-breakpoint

-- Classes: staff all; teachers all class names in the school (student data is still restricted);
-- parents only their children's classes.
CREATE POLICY classes_read ON classes FOR SELECT TO school_app USING (
  school_id = app.school_id() AND (
    app.is_staff() OR app.role() = 'teacher' OR id IN (SELECT app.my_children_class_ids())
  )
);
--> statement-breakpoint
CREATE POLICY ta_read ON teacher_assignments FOR SELECT TO school_app USING (
  app.is_staff() OR teacher_id = app.uid() OR class_id IN (SELECT app.my_children_class_ids())
);
--> statement-breakpoint

-- Students: staff all; teachers their classes; parents ONLY their own children.
CREATE POLICY students_read ON students FOR SELECT TO school_app USING (
  school_id = app.school_id() AND (
    app.is_staff()
    OR (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()))
    OR (app.role() = 'parent' AND id IN (SELECT app.my_student_ids()))
  )
);
--> statement-breakpoint
CREATE POLICY sg_read ON student_guardians FOR SELECT TO school_app USING (
  app.is_staff()
  OR user_id = app.uid()
  OR (app.role() = 'teacher' AND student_id IN (SELECT id FROM students WHERE class_id IN (SELECT app.my_class_ids())))
);
--> statement-breakpoint

-- Attendance sessions.
CREATE POLICY as_read ON attendance_sessions FOR SELECT TO school_app USING (
  school_id = app.school_id() AND (
    app.is_staff()
    OR (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()))
    OR (app.role() = 'parent' AND class_id IN (SELECT app.my_children_class_ids()))
  )
);
--> statement-breakpoint
CREATE POLICY as_write ON attendance_sessions FOR INSERT TO school_app WITH CHECK (
  school_id = app.school_id() AND (
    app.is_staff() OR (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()))
  )
);
--> statement-breakpoint
CREATE POLICY as_update ON attendance_sessions FOR UPDATE TO school_app
  USING (school_id = app.school_id() AND (app.is_staff() OR (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()))))
  WITH CHECK (school_id = app.school_id() AND (app.is_staff() OR (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()))));
--> statement-breakpoint

-- Attendance records: parents ONLY their own children.
CREATE POLICY ar_read ON attendance_records FOR SELECT TO school_app USING (
  app.is_staff()
  OR (app.role() = 'teacher' AND app.session_class_id(session_id) IN (SELECT app.my_class_ids()))
  OR (app.role() = 'parent' AND student_id IN (SELECT app.my_student_ids()))
);
--> statement-breakpoint
CREATE POLICY ar_insert ON attendance_records FOR INSERT TO school_app WITH CHECK (
  app.is_staff() OR (app.role() = 'teacher' AND app.session_class_id(session_id) IN (SELECT app.my_class_ids()))
);
--> statement-breakpoint
CREATE POLICY ar_update ON attendance_records FOR UPDATE TO school_app
  USING (app.is_staff() OR (app.role() = 'teacher' AND app.session_class_id(session_id) IN (SELECT app.my_class_ids())))
  WITH CHECK (app.is_staff() OR (app.role() = 'teacher' AND app.session_class_id(session_id) IN (SELECT app.my_class_ids())));
--> statement-breakpoint
CREATE POLICY aa_read ON attendance_audit FOR SELECT TO school_app USING (
  app.is_staff() OR (app.role() = 'teacher' AND app.session_class_id(session_id) IN (SELECT app.my_class_ids()))
);
--> statement-breakpoint

-- Notifications and push subscriptions: own rows only.
CREATE POLICY notif_own ON notifications FOR SELECT TO school_app USING (user_id = app.uid());
--> statement-breakpoint
CREATE POLICY notif_mark_read ON notifications FOR UPDATE TO school_app
  USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());
--> statement-breakpoint
CREATE POLICY push_own ON push_subscriptions FOR ALL TO school_app
  USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());
--> statement-breakpoint
CREATE POLICY audit_staff ON audit_log FOR SELECT TO school_app
  USING (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
-- sessions and notification_deliveries: no policy => no access for school_app.

-- ---------- Attendance audit trigger (cannot be bypassed by the app) ----------
CREATE OR REPLACE FUNCTION app.audit_attendance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO attendance_audit (record_id, session_id, student_id, old_status, new_status, old_reason, new_reason, changed_by)
    VALUES (NEW.id, NEW.session_id, NEW.student_id, NULL, NEW.status, NULL, NEW.reason, NEW.updated_by);
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.reason IS DISTINCT FROM OLD.reason THEN
    INSERT INTO attendance_audit (record_id, session_id, student_id, old_status, new_status, old_reason, new_reason, changed_by)
    VALUES (NEW.id, NEW.session_id, NEW.student_id, OLD.status, NEW.status, OLD.reason, NEW.reason, NEW.updated_by);
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER attendance_records_audit
AFTER INSERT OR UPDATE ON attendance_records
FOR EACH ROW EXECUTE FUNCTION app.audit_attendance();
