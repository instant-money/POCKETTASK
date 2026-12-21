-- Existing registrations are preserved. Add a monotonic, transaction-serialized
-- round-robin position, seeded from the previous least-recent assignment order.
ALTER TABLE pocket_task.staff ADD COLUMN IF NOT EXISTS assignment_turn bigint NOT NULL DEFAULT 0;
WITH ranked AS (
  SELECT id, row_number() OVER (ORDER BY last_assigned ASC NULLS FIRST, created_at ASC, id ASC) AS turn_no
  FROM pocket_task.staff
  WHERE role='agent'
)
UPDATE pocket_task.staff s SET assignment_turn=r.turn_no
FROM ranked r WHERE s.id=r.id AND s.assignment_turn=0;
