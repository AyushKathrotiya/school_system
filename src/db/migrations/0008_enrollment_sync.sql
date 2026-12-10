-- Keep student_enrollments in step with students.class_id / roll_no (D-017): whatever writes a
-- student (form, import, promotion), the enrolment row for that class's year follows.
CREATE OR REPLACE FUNCTION app.sync_enrollment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO student_enrollments (school_id, student_id, academic_year_id, class_id, roll_no)
  SELECT NEW.school_id, NEW.id, c.academic_year_id, NEW.class_id, NEW.roll_no FROM classes c WHERE c.id = NEW.class_id
  ON CONFLICT (student_id, academic_year_id) DO UPDATE SET class_id = EXCLUDED.class_id, roll_no = EXCLUDED.roll_no;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER students_sync_enrollment AFTER INSERT OR UPDATE OF class_id, roll_no ON students
FOR EACH ROW EXECUTE FUNCTION app.sync_enrollment();
