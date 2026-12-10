-- Setup codes (D-015): the office issues codes through the restricted role; nobody can read the hash.
GRANT SELECT (password_set_at, setup_code_expires_at, setup_code_attempts) ON users TO school_app;
--> statement-breakpoint
GRANT UPDATE (setup_code_hash, setup_code_expires_at, setup_code_attempts, password_set_at) ON users TO school_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.guard_users() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'school_app' THEN
    IF NOT app.is_staff() AND (
         NEW.name IS DISTINCT FROM OLD.name OR NEW.phone IS DISTINCT FROM OLD.phone
      OR NEW.email IS DISTINCT FROM OLD.email OR NEW.title IS DISTINCT FROM OLD.title
      OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
      OR NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
      OR NEW.is_active IS DISTINCT FROM OLD.is_active
      OR NEW.password_set_at IS DISTINCT FROM OLD.password_set_at
      OR NEW.setup_code_hash IS DISTINCT FROM OLD.setup_code_hash
      OR NEW.setup_code_expires_at IS DISTINCT FROM OLD.setup_code_expires_at
      OR NEW.setup_code_attempts IS DISTINCT FROM OLD.setup_code_attempts) THEN
      RAISE EXCEPTION 'only the office can change account details' USING ERRCODE = '42501';
    END IF;
    IF app.is_staff() AND NEW.id = app.uid() AND NEW.is_active = false THEN
      RAISE EXCEPTION 'you cannot deactivate your own account' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- "Forgot password" requests: created by the public login screen (owner connection), handled by the office.
ALTER TABLE password_help_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT ON password_help_requests TO school_app;
--> statement-breakpoint
GRANT UPDATE (resolved_at, resolved_by, resolution) ON password_help_requests TO school_app;
--> statement-breakpoint
CREATE POLICY pwhelp_staff ON password_help_requests FOR ALL TO school_app
  USING (app.is_staff() AND school_id = app.school_id())
  WITH CHECK (app.is_staff() AND school_id = app.school_id());
