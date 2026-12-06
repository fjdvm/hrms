import type { Database } from "./database";

// One statement, so the switch to Resigned, the resignation's completion and the Activity row happen together or not at all, and a second run
// finds nothing left to do. The Employee audit trigger records the status change as "System" (no actor is set). A person is due when their active
// resignation's last working day is before today's Manila date, so the switch lands just after midnight following the last working day.
const COMPLETE = `
WITH due AS (
  UPDATE public.hrms_resignations r SET status = 'Completed', completed_at = clock_timestamp()
  FROM public.hrms_employees e
  WHERE e.id = r.employee_id AND r.status = 'Active' AND r.last_working_day < $1::date AND e.status IN ('Probationary', 'Regular')
  RETURNING r.id, r.employee_id
), moved AS (
  UPDATE public.hrms_employees e SET status = 'Resigned' FROM due d WHERE e.id = d.employee_id RETURNING e.id
), logged AS (
  INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, new_value)
  SELECT d.employee_id, 'system', 'System', 'edit', 'resignation', jsonb_build_object('event', 'completed') FROM due d
)
SELECT count(*)::int AS resigned FROM moved`;

/** Switches every Employee whose last working day has passed to Resigned, as of `today` (a Manila date). Idempotent. */
export async function completeDueResignations(db: Database, today: string): Promise<number> {
  const { rows } = await db.query<{ resigned: number }>(COMPLETE, [today]);
  return rows[0].resigned;
}
