-- Uploaded result PDFs, withheld results, notice read receipts, staff attendance (D-027).
ALTER TABLE exams ADD CONSTRAINT exams_source_check CHECK (source IN ('marks', 'upload'));
--> statement-breakpoint
-- A result the school withholds is invisible to parents, even after publishing.
DROP POLICY results_parent ON exam_results;
--> statement-breakpoint
CREATE POLICY results_parent ON exam_results FOR SELECT TO school_app
  USING (NOT withheld AND student_id IN (SELECT app.my_student_ids()) AND exam_id IN (SELECT app.published_exam_ids()));
--> statement-breakpoint

-- ---------- Notice read receipts ----------
ALTER TABLE notice_reads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT ON notice_reads TO school_app;
--> statement-breakpoint
-- Anyone may record that they opened a notice they can see (the subquery is itself filtered by notices RLS).
CREATE POLICY notice_reads_own_insert ON notice_reads FOR INSERT TO school_app
  WITH CHECK (user_id = app.uid() AND notice_id IN (SELECT id FROM notices));
--> statement-breakpoint
-- Own rows; the office sees reads for the school's notices; a teacher sees reads for notices they wrote.
CREATE POLICY notice_reads_select ON notice_reads FOR SELECT TO school_app
  USING (user_id = app.uid()
         OR (app.is_staff() AND notice_id IN (SELECT id FROM notices WHERE school_id = app.school_id()))
         OR (app.role() = 'teacher' AND notice_id IN (SELECT id FROM notices WHERE created_by = app.uid())));
--> statement-breakpoint

-- ---------- Staff attendance ----------
ALTER TABLE staff_attendance ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_attendance TO school_app;
--> statement-breakpoint
CREATE POLICY staff_attendance_staff ON staff_attendance FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id() AND marked_by = app.uid()
              AND user_id IN (SELECT id FROM users WHERE school_id = app.school_id() AND role <> 'parent'));
--> statement-breakpoint
CREATE POLICY staff_attendance_own ON staff_attendance FOR SELECT TO school_app
  USING (user_id = app.uid());
