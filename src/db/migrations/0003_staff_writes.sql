-- Milestone 2: office (admin / principal) can manage the school through the restricted app role.
--
-- Every write below still runs as `school_app` inside withUser(), so Row Level Security applies to
-- the office too: they can only touch rows of their own school. Teachers and parents get no new
-- write access except what they already had (attendance for their classes, own preferences).

-- ---------- Attendance audit now also records the note (and note-only edits) ----------
CREATE OR REPLACE FUNCTION app.audit_attendance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO attendance_audit (record_id, session_id, student_id, old_status, new_status, old_reason, new_reason, note, changed_by)
    VALUES (NEW.id, NEW.session_id, NEW.student_id, NULL, NEW.status, NULL, NEW.reason, NEW.note, NEW.updated_by);
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.reason IS DISTINCT FROM OLD.reason
        OR NEW.note IS DISTINCT FROM OLD.note THEN
    INSERT INTO attendance_audit (record_id, session_id, student_id, old_status, new_status, old_reason, new_reason, note, changed_by)
    VALUES (NEW.id, NEW.session_id, NEW.student_id, OLD.status, NEW.status, OLD.reason, NEW.reason, NEW.note, NEW.updated_by);
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

-- ---------- Users: office creates accounts, resets passwords, deactivates ----------
GRANT INSERT ON users TO school_app;
--> statement-breakpoint
GRANT UPDATE (name, phone, email, title, password_hash, must_change_password, is_active) ON users TO school_app;
--> statement-breakpoint
CREATE POLICY users_staff_insert ON users FOR INSERT TO school_app
  WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY users_staff_update ON users FOR UPDATE TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
-- users_update_self (from 0001) lets anyone update their own row, and the column grants above are
-- table-wide, so this trigger makes sure a non-office user can only ever change their preferences,
-- and that office staff cannot lock themselves out.
CREATE OR REPLACE FUNCTION app.guard_users() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'school_app' THEN
    IF NOT app.is_staff() AND (
         NEW.name IS DISTINCT FROM OLD.name OR NEW.phone IS DISTINCT FROM OLD.phone
      OR NEW.email IS DISTINCT FROM OLD.email OR NEW.title IS DISTINCT FROM OLD.title
      OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
      OR NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
      OR NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
      RAISE EXCEPTION 'only the office can change account details' USING ERRCODE = '42501';
    END IF;
    IF app.is_staff() AND NEW.id = app.uid() AND NEW.is_active = false THEN
      RAISE EXCEPTION 'you cannot deactivate your own account' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER users_guard BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION app.guard_users();
--> statement-breakpoint

-- ---------- School settings and reference data ----------
GRANT UPDATE (name, short_name, trust_name, motto, address, phone, email, logo_url, settings) ON schools TO school_app;
--> statement-breakpoint
CREATE POLICY school_staff_update ON schools FOR UPDATE TO school_app
  USING (app.is_staff() AND id = app.school_id()) WITH CHECK (app.is_staff() AND id = app.school_id());
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON academic_years, houses, subjects, holidays, classes, teacher_assignments,
  students, student_guardians TO school_app;
--> statement-breakpoint
CREATE POLICY ay_staff ON academic_years FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY houses_staff ON houses FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY subjects_staff ON subjects FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY holidays_staff ON holidays FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.school_class_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM classes WHERE school_id = app.school_id() $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.school_user_ids(p_role text) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM users WHERE school_id = app.school_id() AND role::text = p_role $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.school_student_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM students WHERE school_id = app.school_id() $$;
--> statement-breakpoint
CREATE POLICY classes_staff ON classes FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id()
              AND (class_teacher_id IS NULL OR class_teacher_id IN (SELECT app.school_user_ids('teacher'))));
--> statement-breakpoint
CREATE POLICY ta_staff ON teacher_assignments FOR ALL TO school_app
  USING (app.is_staff() AND class_id IN (SELECT app.school_class_ids()))
  WITH CHECK (app.is_staff() AND class_id IN (SELECT app.school_class_ids())
              AND teacher_id IN (SELECT app.school_user_ids('teacher')));
--> statement-breakpoint
CREATE POLICY students_staff ON students FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND class_id IN (SELECT app.school_class_ids()));
--> statement-breakpoint
CREATE POLICY sg_staff ON student_guardians FOR ALL TO school_app
  USING (app.is_staff() AND student_id IN (SELECT app.school_student_ids()))
  WITH CHECK (app.is_staff() AND student_id IN (SELECT app.school_student_ids())
              AND user_id IN (SELECT app.school_user_ids('parent')));
--> statement-breakpoint

-- ---------- Audit log: anyone may append entries about their own actions ----------
GRANT INSERT ON audit_log TO school_app;
--> statement-breakpoint
CREATE POLICY audit_insert_own ON audit_log FOR INSERT TO school_app
  WITH CHECK (actor_id = app.uid() AND school_id = app.school_id());
