-- Access rules for enrolment, exams/results, notices, events, materials, fees, enquiries and privacy.
-- Same model as 0001/0003: staff = whole school, teachers = their classes, parents = their children.

-- Parents keep seeing their children's past classes (D-017).
CREATE OR REPLACE FUNCTION app.my_children_class_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT s.class_id FROM students s JOIN student_guardians sg ON sg.student_id = s.id WHERE sg.user_id = app.uid()
   UNION
   SELECT e.class_id FROM student_enrollments e JOIN student_guardians sg ON sg.student_id = e.student_id WHERE sg.user_id = app.uid() $$;
--> statement-breakpoint
-- Enrol every existing student in the current year.
INSERT INTO student_enrollments (school_id, student_id, academic_year_id, class_id, roll_no)
SELECT s.school_id, s.id, c.academic_year_id, s.class_id, s.roll_no
FROM students s JOIN classes c ON c.id = s.class_id
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE student_enrollments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON student_enrollments TO school_app;
--> statement-breakpoint
CREATE POLICY enr_staff ON student_enrollments FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND class_id IN (SELECT app.school_class_ids()) AND student_id IN (SELECT app.school_student_ids()));
--> statement-breakpoint
CREATE POLICY enr_read ON student_enrollments FOR SELECT TO school_app
  USING (class_id IN (SELECT app.my_class_ids()) OR student_id IN (SELECT app.my_student_ids()));
--> statement-breakpoint

-- ---------- Exams ----------
CREATE OR REPLACE FUNCTION app.school_exam_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM exams WHERE school_id = app.school_id() $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.published_exam_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM exams WHERE school_id = app.school_id() AND status = 'published' $$;
--> statement-breakpoint
-- May the current teacher enter this mark? Exam open for entry, student in a class of theirs where
-- they are class teacher or teach that subject.
CREATE OR REPLACE FUNCTION app.can_enter_mark(p_exam_subject uuid, p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (
     SELECT 1 FROM exam_subjects es
     JOIN exams e ON e.id = es.exam_id AND e.status = 'open' AND e.school_id = app.school_id()
     JOIN students s ON s.id = p_student
     JOIN classes c ON c.id = s.class_id AND c.academic_year_id = e.academic_year_id AND c.grade = e.grade
     WHERE es.id = p_exam_subject
       AND (c.class_teacher_id = app.uid()
            OR EXISTS (SELECT 1 FROM teacher_assignments ta WHERE ta.teacher_id = app.uid() AND ta.class_id = c.id
                       AND (ta.subject_id = es.subject_id OR ta.subject_id IS NULL)))) $$;
--> statement-breakpoint
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE exam_subjects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE marks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE exam_results ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON exams, exam_subjects, marks, exam_results TO school_app;
--> statement-breakpoint
CREATE POLICY exams_read ON exams FOR SELECT TO school_app USING (school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY exams_staff ON exams FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY es_read ON exam_subjects FOR SELECT TO school_app USING (exam_id IN (SELECT app.school_exam_ids()));
--> statement-breakpoint
CREATE POLICY es_staff ON exam_subjects FOR ALL TO school_app
  USING (app.is_staff() AND exam_id IN (SELECT app.school_exam_ids()))
  WITH CHECK (app.is_staff() AND exam_id IN (SELECT app.school_exam_ids()));
--> statement-breakpoint
CREATE POLICY marks_staff ON marks FOR ALL TO school_app
  USING (app.is_staff() AND student_id IN (SELECT app.school_student_ids()))
  WITH CHECK (app.is_staff() AND student_id IN (SELECT app.school_student_ids()));
--> statement-breakpoint
CREATE POLICY marks_teacher_read ON marks FOR SELECT TO school_app
  USING (app.role() = 'teacher' AND student_id IN (SELECT id FROM students WHERE class_id IN (SELECT app.my_class_ids())));
--> statement-breakpoint
CREATE POLICY marks_teacher_insert ON marks FOR INSERT TO school_app
  WITH CHECK (app.role() = 'teacher' AND entered_by = app.uid() AND app.can_enter_mark(exam_subject_id, student_id));
--> statement-breakpoint
CREATE POLICY marks_teacher_update ON marks FOR UPDATE TO school_app
  USING (app.role() = 'teacher' AND app.can_enter_mark(exam_subject_id, student_id))
  WITH CHECK (entered_by = app.uid() AND app.can_enter_mark(exam_subject_id, student_id));
--> statement-breakpoint
CREATE POLICY marks_parent ON marks FOR SELECT TO school_app
  USING (student_id IN (SELECT app.my_student_ids())
         AND exam_subject_id IN (SELECT id FROM exam_subjects WHERE exam_id IN (SELECT app.published_exam_ids())));
--> statement-breakpoint
CREATE POLICY results_staff ON exam_results FOR ALL TO school_app
  USING (app.is_staff() AND exam_id IN (SELECT app.school_exam_ids()))
  WITH CHECK (app.is_staff() AND exam_id IN (SELECT app.school_exam_ids()));
--> statement-breakpoint
CREATE POLICY results_teacher ON exam_results FOR SELECT TO school_app
  USING (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()));
--> statement-breakpoint
CREATE POLICY results_parent ON exam_results FOR SELECT TO school_app
  USING (student_id IN (SELECT app.my_student_ids()) AND exam_id IN (SELECT app.published_exam_ids()));
--> statement-breakpoint

-- ---------- Notices ----------
ALTER TABLE notices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON notices TO school_app;
--> statement-breakpoint
CREATE POLICY notices_staff ON notices FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND created_by = app.uid()
              AND target_class_ids <@ ARRAY(SELECT app.school_class_ids()));
--> statement-breakpoint
CREATE POLICY notices_teacher_own ON notices FOR ALL TO school_app
  USING (app.role() = 'teacher' AND created_by = app.uid())
  WITH CHECK (app.role() = 'teacher' AND created_by = app.uid() AND school_id = app.school_id()
              AND cardinality(target_class_ids) > 0 AND target_class_ids <@ ARRAY(SELECT app.my_class_ids()));
--> statement-breakpoint
CREATE POLICY notices_read_published ON notices FOR SELECT TO school_app
  USING (school_id = app.school_id() AND publish_at IS NOT NULL AND publish_at <= now()
         AND (app.role() = 'teacher' OR cardinality(target_class_ids) = 0
              OR target_class_ids && ARRAY(SELECT app.my_children_class_ids())));
--> statement-breakpoint

-- ---------- Events & photos ----------
CREATE OR REPLACE FUNCTION app.school_event_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM events WHERE school_id = app.school_id() $$;
--> statement-breakpoint
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE event_photos ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON events, event_photos TO school_app;
--> statement-breakpoint
CREATE POLICY events_read ON events FOR SELECT TO school_app USING (school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY events_staff ON events FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY photos_read ON event_photos FOR SELECT TO school_app USING (event_id IN (SELECT app.school_event_ids()));
--> statement-breakpoint
CREATE POLICY photos_staff ON event_photos FOR ALL TO school_app
  USING (app.is_staff() AND event_id IN (SELECT app.school_event_ids()))
  WITH CHECK (app.is_staff() AND event_id IN (SELECT app.school_event_ids()));
--> statement-breakpoint
-- Teachers may add photos (never approve them for the website) and remove their own.
CREATE POLICY photos_teacher_insert ON event_photos FOR INSERT TO school_app
  WITH CHECK (app.role() = 'teacher' AND uploaded_by = app.uid() AND is_public = false AND event_id IN (SELECT app.school_event_ids()));
--> statement-breakpoint
CREATE POLICY photos_teacher_delete ON event_photos FOR DELETE TO school_app
  USING (app.role() = 'teacher' AND uploaded_by = app.uid());
--> statement-breakpoint

-- ---------- Study materials ----------
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON materials TO school_app;
--> statement-breakpoint
CREATE POLICY materials_staff ON materials FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND class_id IN (SELECT app.school_class_ids()));
--> statement-breakpoint
CREATE POLICY materials_teacher_read ON materials FOR SELECT TO school_app
  USING (app.role() = 'teacher' AND class_id IN (SELECT app.my_class_ids()));
--> statement-breakpoint
CREATE POLICY materials_teacher_write ON materials FOR ALL TO school_app
  USING (app.role() = 'teacher' AND uploaded_by = app.uid() AND class_id IN (SELECT app.my_class_ids()))
  WITH CHECK (app.role() = 'teacher' AND uploaded_by = app.uid() AND school_id = app.school_id() AND class_id IN (SELECT app.my_class_ids()));
--> statement-breakpoint
CREATE POLICY materials_parent ON materials FOR SELECT TO school_app
  USING (app.role() = 'parent' AND class_id IN (SELECT app.my_children_class_ids()));
--> statement-breakpoint

-- ---------- Fees ----------
CREATE SEQUENCE IF NOT EXISTS receipt_seq;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE receipt_seq TO school_app;
--> statement-breakpoint
ALTER TABLE fee_structures ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fee_invoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON fee_structures, fee_invoices TO school_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON payments TO school_app;
--> statement-breakpoint
CREATE POLICY fs_staff ON fee_structures FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
CREATE POLICY inv_staff ON fee_invoices FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND student_id IN (SELECT app.school_student_ids()));
--> statement-breakpoint
CREATE POLICY inv_parent ON fee_invoices FOR SELECT TO school_app USING (student_id IN (SELECT app.my_student_ids()));
--> statement-breakpoint
CREATE POLICY pay_staff ON payments FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND gateway = 'offline' AND created_by = app.uid());
--> statement-breakpoint
CREATE POLICY pay_parent ON payments FOR SELECT TO school_app
  USING (invoice_id IN (SELECT id FROM fee_invoices WHERE student_id IN (SELECT app.my_student_ids())));
--> statement-breakpoint

-- ---------- Enquiries (inserted by the public website through the owner connection) ----------
ALTER TABLE admission_enquiries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, UPDATE (status) ON admission_enquiries TO school_app;
--> statement-breakpoint
CREATE POLICY enq_staff ON admission_enquiries FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint

-- ---------- Privacy ----------
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE data_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT ON consents, data_requests TO school_app;
--> statement-breakpoint
GRANT UPDATE (resolved_at, resolved_by) ON data_requests TO school_app;
--> statement-breakpoint
CREATE POLICY consents_own ON consents FOR ALL TO school_app
  USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());
--> statement-breakpoint
CREATE POLICY consents_staff ON consents FOR SELECT TO school_app
  USING (app.is_staff() AND user_id IN (SELECT id FROM users WHERE school_id = app.school_id()));
--> statement-breakpoint
CREATE POLICY dr_own ON data_requests FOR ALL TO school_app
  USING (user_id = app.uid()) WITH CHECK (user_id = app.uid() AND school_id = app.school_id() AND resolved_at IS NULL);
--> statement-breakpoint
CREATE POLICY dr_staff ON data_requests FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id()) WITH CHECK (app.is_staff() AND school_id = app.school_id());
