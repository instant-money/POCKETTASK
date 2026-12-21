-- Reproducible schema and authorization setup for a fresh project.
-- Provision a strong password for pocket_task_runtime privately after running this script.
-- This public script intentionally contains no password, password verifier, API key, or user record.
CREATE TABLE IF NOT EXISTS pocket_task.integration_keys (
  key_hash text PRIMARY KEY CHECK (length(key_hash)=64),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pocket_task.integration_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pocket_task.integration_keys FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
    EXECUTE format('REVOKE ALL ON pocket_task.integration_keys FROM %I',role_name);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='pocket_task_runtime') THEN
    CREATE ROLE pocket_task_runtime NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS NOINHERIT;
  END IF;
END $$;
GRANT USAGE ON SCHEMA pocket_task TO pocket_task_runtime;
GRANT SELECT, INSERT, UPDATE ON pocket_task.staff,pocket_task.customers TO pocket_task_runtime;
GRANT SELECT, INSERT, DELETE ON pocket_task.sessions TO pocket_task_runtime;
GRANT SELECT, INSERT ON pocket_task.payment_events TO pocket_task_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON pocket_task.limits TO pocket_task_runtime;
GRANT SELECT ON pocket_task.integration_keys TO pocket_task_runtime;
CREATE POLICY runtime_staff ON pocket_task.staff TO pocket_task_runtime USING (true) WITH CHECK (true);
CREATE POLICY runtime_customers ON pocket_task.customers TO pocket_task_runtime USING (true) WITH CHECK (true);
CREATE POLICY runtime_sessions ON pocket_task.sessions TO pocket_task_runtime USING (true) WITH CHECK (true);
CREATE POLICY runtime_payment_events ON pocket_task.payment_events TO pocket_task_runtime USING (true) WITH CHECK (true);
CREATE POLICY runtime_limits ON pocket_task.limits TO pocket_task_runtime USING (true) WITH CHECK (true);
CREATE POLICY runtime_integration_keys ON pocket_task.integration_keys FOR SELECT TO pocket_task_runtime USING (true);
