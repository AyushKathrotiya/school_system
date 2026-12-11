-- Office can see the alerts sent from its school and whether they were delivered (REP-06 report).
CREATE POLICY notif_staff_read ON notifications FOR SELECT TO school_app
  USING (app.is_staff() AND school_id = app.school_id());
--> statement-breakpoint
GRANT SELECT ON notification_deliveries TO school_app;
--> statement-breakpoint
CREATE POLICY deliveries_staff_read ON notification_deliveries FOR SELECT TO school_app
  USING (app.is_staff() AND notification_id IN (SELECT id FROM notifications WHERE school_id = app.school_id()));
