import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { cleanResignationRemark, resignationEmail, type RecordResignationInput } from "./resignation-terms";
import type { Staff } from "./portal/client";

type Actor = Pick<Staff, "id" | "username" | "name">;
/** What the module read before the write: the Employee as the Staff member saw it, and the person to email. */
export type ResignationFacts = { employeeId: number; name: string | null; email: string | null };

/**
 * Records a resignation in one statement, so the resignation, its letter, the Activity row, the Audit event and the confirmation email happen
 * together or not at all. Returns the new resignation's id, or null when nothing changed: the Employee is not Probationary or Regular, already
 * has an active resignation, or the letter is not this Staff member's pending upload. The reason and rehire remark are stored on the row only;
 * the event and the email never carry them.
 */
export async function recordResignation(db: Database, staff: Actor, input: RecordResignationInput, facts: ResignationFacts): Promise<string | null> {
  const email = input.emailEmployee && facts.email && facts.name
    ? JSON.stringify({ to: facts.email, app: "careers", ...resignationEmail({ name: facts.name, lastWorkingDay: input.lastWorkingDay }) })
    : null;
  const remark = cleanResignationRemark(input.rehireRemark);
  const values: unknown[] = [facts.employeeId, input.letterFileId, input.receivedOn, input.lastWorkingDay, input.reason, input.rehireEligible, remark || null,
    input.emailEmployee, email, staff.id ?? staff.username, staff.name, staff.username];
  const audit = auditStep({
    module: "Employee Information", action: "resignation.recorded", staff,
    target: { type: "employee", id: String(facts.employeeId), display_name: `Employee ${facts.employeeId}` },
    description: `${staff.name} recorded a resignation.`,
  }, values.length + 1, `(SELECT c.id AS resignation_id, c.employee_id, c.last_working_day - c.received_on AS notice_days FROM created c) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'resignation_id', src.resignation_id,
      'notice_days', src.notice_days, 'employee_notified', $9::jsonb IS NOT NULL))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ id: string | null }>(`
    WITH target AS (
      SELECT e.id, e.offer_id FROM public.hrms_employees e
      WHERE e.id = $1 AND e.status IN ('Probationary', 'Regular')
        AND NOT EXISTS (SELECT 1 FROM public.hrms_resignations r WHERE r.employee_id = e.id AND r.status = 'Active')
        AND EXISTS (SELECT 1 FROM public.hrms_resignation_files p WHERE p.file_id = $2::text AND p.employee_id = e.id AND p.purpose = 'letter'
          AND p.uploaded_by = $12::text AND p.status = 'Pending')
      FOR UPDATE
    ), file AS (
      UPDATE public.hrms_resignation_files SET status = 'Active'
      WHERE file_id = $2::text AND employee_id IN (SELECT id FROM target) RETURNING file_id, file_name
    ), created AS (
      INSERT INTO public.hrms_resignations (employee_id, received_on, last_working_day, letter_file_id, letter_file_name, reason, rehire_eligible, rehire_remark,
        email_employee, recorded_by_id, recorded_by_name)
      SELECT t.id, $3::date, $4::date, f.file_id, f.file_name, $5::text, $6::boolean, $7::text, $8::boolean, $10::text, $11::text
      FROM target t CROSS JOIN file f RETURNING id, employee_id, received_on, last_working_day
    ), logged AS (
      INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, new_value)
      SELECT c.employee_id, $10::text, $11::text, 'edit', 'resignation', jsonb_build_object('event', 'recorded', 'lastWorkingDay', c.last_working_day) FROM created c
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload)
      SELECT 'resignation:' || c.id, t.offer_id, $9::jsonb FROM created c JOIN target t ON t.id = c.employee_id WHERE $9::jsonb IS NOT NULL AND t.offer_id IS NOT NULL
    ), audited AS (${audit.sql})
    SELECT (SELECT id::text FROM created) AS id`, values);
  if (!rows[0].id) return null;
  await deliverAuditEvents(db, audit.id);
  return rows[0].id;
}

/**
 * Moves the last working day of the Employee's active resignation, while it has not arrived. False when nothing changed: no active resignation,
 * the last working day is no longer the one the Staff member saw, or it has arrived. `today` is the Manila date.
 */
export async function changeLastWorkingDay(db: Database, staff: Actor, employeeId: number, expected: string, next: string, today: string): Promise<boolean> {
  const values: unknown[] = [employeeId, expected, next, staff.id ?? staff.username, staff.name, today];
  const audit = auditStep({
    module: "Employee Information", action: "resignation.edited", staff,
    target: { type: "employee", id: String(employeeId), display_name: `Employee ${employeeId}` },
    description: `${staff.name} changed the last working day of a resignation.`,
  }, values.length + 1, `(SELECT m.id AS resignation_id, m.employee_id, m.last_working_day - t.previous AS days_moved FROM moved m JOIN target t ON t.id = m.id) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'resignation_id', src.resignation_id, 'days_moved', src.days_moved))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH target AS (
      SELECT r.id, r.employee_id, r.last_working_day AS previous FROM public.hrms_resignations r
      WHERE r.employee_id = $1 AND r.status = 'Active' AND r.last_working_day = $2::date AND $6::date < r.last_working_day
      FOR UPDATE
    ), moved AS (
      UPDATE public.hrms_resignations r SET last_working_day = $3::date, last_day_changes = r.last_day_changes + 1
      FROM target t WHERE r.id = t.id RETURNING r.id, r.employee_id, r.last_working_day
    ), logged AS (
      INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, old_value, new_value)
      SELECT m.employee_id, $4::text, $5::text, 'edit', 'resignation', jsonb_build_object('lastWorkingDay', t.previous),
        jsonb_build_object('event', 'lastDayChanged', 'lastWorkingDay', m.last_working_day)
      FROM moved m JOIN target t ON t.id = m.id
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM moved) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
