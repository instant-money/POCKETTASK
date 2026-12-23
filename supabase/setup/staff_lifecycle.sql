-- Additive lifecycle metadata. NULL password_ready identifies a legacy account.
ALTER TABLE pocket_task.staff ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE pocket_task.staff ADD COLUMN IF NOT EXISTS password_ready boolean;
CREATE INDEX IF NOT EXISTS staff_sessions_idx ON pocket_task.sessions(staff_id);
