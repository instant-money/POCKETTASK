-- Private schema: customer and staff information is server-only.
CREATE SCHEMA IF NOT EXISTS pocket_task;
REVOKE ALL ON SCHEMA pocket_task FROM PUBLIC;

CREATE TABLE IF NOT EXISTS pocket_task.staff (
        id uuid PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
        password_hash text NOT NULL, role text NOT NULL CHECK (role IN ('super','agent')),
        telegram text, active boolean NOT NULL DEFAULT true,
        last_assigned timestamptz, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS staff_telegram_unique ON pocket_task.staff (lower(telegram)) WHERE telegram IS NOT NULL;
      CREATE TABLE IF NOT EXISTS pocket_task.customers (
        id uuid PRIMARY KEY, code text UNIQUE NOT NULL, name text NOT NULL, email text NOT NULL,
        assigned_to uuid NOT NULL REFERENCES pocket_task.staff(id), telegram text NOT NULL,
        verified_at timestamptz, verified_by uuid REFERENCES pocket_task.staff(id),
        status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('paid','unpaid')),
        amount_paise bigint NOT NULL DEFAULT 0 CHECK (amount_paise >= 0), paid_by uuid REFERENCES pocket_task.staff(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS customers_assigned_idx ON pocket_task.customers(assigned_to, created_at DESC);
      CREATE TABLE IF NOT EXISTS pocket_task.sessions (
        token_hash text PRIMARY KEY, staff_id uuid NOT NULL REFERENCES pocket_task.staff(id),
        expires_at timestamptz NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pocket_task.payment_events (
        id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES pocket_task.customers(id), actor_id uuid NOT NULL REFERENCES pocket_task.staff(id),
        old_status text NOT NULL, new_status text NOT NULL, old_amount_paise bigint NOT NULL, new_amount_paise bigint NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS pocket_task.limits (
        key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
      );

-- Deny direct REST/API access even if schema exposure is accidentally changed.
ALTER TABLE pocket_task.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE pocket_task.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE pocket_task.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE pocket_task.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE pocket_task.limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA pocket_task FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA pocket_task FROM %I', role_name);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA pocket_task FROM %I', role_name);
  END LOOP;
END $$;
