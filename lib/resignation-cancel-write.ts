import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { CANCEL_CUTOFF_DAYS } from "./resignation-dates";
import { cancellationEmail, cleanResignationRemark, type CancelResignationInput } from "./resignation-terms";
import type { ResignationFacts } from "./resignation-write";
import type { Staff } from "./portal/client";

/**
 * Cancels the Employee's active resignation in one statement: the resignation is marked cancelled and kept, the status is untouched, a pending
 * access cut-off is withdrawn, and the Activity row, the Audit event(s) and the confirmation email happen with it or not at all. The cut-off
 * rule (the Manila date is at most 10 days before the last working day) is checked here, in the statement, as well as by the module.
 * False when nothing changed: no active resignation, the last working day moved, the cut-off has passed, or the proof is not this Staff member's.
 */
export async function cancelResignation(db: Database, staff: Pick<Staff, "id" | "username" | "name">, input: CancelResignationInput,
  facts: ResignationFacts & { expectedLastWorkingDay: string }, today: string): Promise<boolean> {
  const email = facts.email && facts.name ? JSON.stringify({ to: facts.email, app: "careers", ...cancellationEmail({ name: facts.name }) }) : null;
  const values: unknown[] = [facts.employeeId, facts.expectedLastWorkingDay, cleanResignationRemark(input.remark), input.proofFileId ?? null,
    staff.id ?? staff.username, staff.name, email, today, staff.username, CANCEL_CUTOFF_DAYS];
  const cancelled = auditStep({
    module: "Employee Information", action: "resignation.cancelled", staff,
    target: { type: "employee", id: String(facts.employeeId), display_name: `Employee ${facts.employeeId}` },
    description: `${staff.name} cancelled a resignation.`,
  }, values.length + 1, `(SELECT c.id AS resignation_id, c.employee_id, c.days_left FROM cancelled c) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'resignation_id', src.resignation_id, 'days_before_last_day', src.days_left,
      'proof_attached', $4::text IS NOT NULL, 'employee_notified', $7::jsonb IS NOT NULL))`);
  values.push(...cancelled.values);
  // One event per fact: a withdrawn cut-off is its own Action.
  const withdrawn = auditStep({
    module: "Employee Information", action: "access_cutoff.withdrawn", staff,
    target: { type: "employee", id: String(facts.employeeId), display_name: `Employee ${facts.employeeId}` },
    description: `${staff.name} withdrew a scheduled access cut-off by cancelling a resignation.`,
  }, values.length + 1, `(SELECT c.id AS resignation_id, c.employee_id FROM cancelled c WHERE c.withdrew_cutoff) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'resignation_id', src.resignation_id))`);
  values.push(...withdrawn.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH target AS (
      SELECT r.id, r.employee_id, e.offer_id, r.last_working_day, r.access_cutoff FROM public.hrms_resignations r
      JOIN public.hrms_employees e ON e.id = r.employee_id
      WHERE r.employee_id = $1 AND r.status = 'Active' AND r.last_working_day = $2::date AND $8::date <= r.last_working_day - $10::int
        AND ($4::text IS NULL OR EXISTS (SELECT 1 FROM public.hrms_resignation_files p WHERE p.file_id = $4::text AND p.employee_id = r.employee_id
          AND p.purpose = 'proof' AND p.uploaded_by = $9::text AND p.status = 'Pending'))
      FOR UPDATE OF r
    ), proof AS (
      UPDATE public.hrms_resignation_files SET status = 'Active'
      WHERE file_id = $4::text AND employee_id IN (SELECT employee_id FROM target) RETURNING file_id, file_name
    ), cancelled AS (
      UPDATE public.hrms_resignations r SET status = 'Cancelled', cancel_remark = $3::text,
        cancel_proof_file_id = (SELECT file_id FROM proof), cancel_proof_file_name = (SELECT file_name FROM proof),
        cancelled_by_id = $5::text, cancelled_by_name = $6::text, cancelled_at = clock_timestamp(),
        access_cutoff = CASE WHEN t.access_cutoff = 'Scheduled' THEN 'Withdrawn' ELSE t.access_cutoff END
      FROM target t WHERE r.id = t.id
      RETURNING r.id, r.employee_id, t.last_working_day - $8::date AS days_left, t.access_cutoff = 'Scheduled' AS withdrew_cutoff
    ), logged AS (
      INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, new_value)
      SELECT c.employee_id, $5::text, $6::text, 'edit', 'resignation', jsonb_build_object('event', 'cancelled') FROM cancelled c
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload)
      SELECT 'resignation.cancel:' || c.id, t.offer_id, $7::jsonb FROM cancelled c JOIN target t ON t.id = c.id WHERE $7::jsonb IS NOT NULL AND t.offer_id IS NOT NULL
    ), audited AS (${cancelled.sql}), audited_withdrawal AS (${withdrawn.sql})
    SELECT EXISTS (SELECT 1 FROM cancelled) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, cancelled.id);
  await deliverAuditEvents(db, withdrawn.id);
  return true;
}
