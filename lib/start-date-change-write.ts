import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { cleanStartDateRemark, startDateEmail, type StartDateChangeInput } from "./start-date-change";
import type { Staff } from "./portal/client";

/** What the module read before the write: the Employee as the Staff member saw it, and the applicant to email. */
export type StartDateFacts = { employeeId: number; startDate: string; applicantName: string | null; applicantEmail: string | null; role: string | null };

/**
 * Changes an Onboarding Employee's start date in one statement, so the start date, the probation end date (moved by the same number of
 * days), the history row, the proof file, the Employee's audit trail, the Audit event and the applicant email happen together or not at all.
 * False when nothing changed: the Employee is no longer Onboarding, the start date is no longer the one the Staff member saw, or the proof
 * file is not theirs to use. An Account request is not touched, so it keeps its "needed from" date.
 */
export async function changeStartDate(db: Database, staff: Pick<Staff, "id" | "username" | "name">, input: StartDateChangeInput, facts: StartDateFacts): Promise<boolean> {
  const email = input.emailApplicant && facts.applicantEmail && facts.applicantName && facts.role
    ? JSON.stringify({ to: facts.applicantEmail, app: "careers", ...startDateEmail({ applicantName: facts.applicantName, role: facts.role, newStartDate: input.newStartDate }) })
    : null;
  const values: unknown[] = [facts.employeeId, facts.startDate, input.newStartDate, cleanStartDateRemark(input.remark), input.proofFileId ?? null,
    staff.id ?? staff.username, staff.name, input.emailApplicant, email, staff.username];
  // The event holds ids, a day count and flags only: never the remark, a file name, a date or the applicant's details.
  const audit = auditStep({
    module: "Employee Information", action: "employee.start_date_changed", staff,
    target: { type: "employee", id: String(facts.employeeId), display_name: `Employee ${facts.employeeId}` },
    description: `${staff.name} changed an Onboarding Employee's start date.`,
  }, values.length + 1, `(SELECT m.id AS employee_id, t.previous_start, t.previous_probation FROM moved m JOIN target t ON t.id = m.id) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'days_moved', $3::date - src.previous_start,
      'probation_shifted', src.previous_probation IS NOT NULL, 'proof_attached', $5::text IS NOT NULL, 'applicant_emailed', $9::jsonb IS NOT NULL))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH actor AS MATERIALIZED (SELECT set_config('hrms.actor_id', $6::text, true), set_config('hrms.actor_name', $7::text, true)),
    target AS (
      SELECT e.id, e.start_date AS previous_start, e.probation_end_date AS previous_probation, e.offer_id
      FROM public.hrms_employees e
      WHERE e.id = $1 AND e.status = 'Onboarding' AND e.start_date = $2::date
        AND ($5::text IS NULL OR EXISTS (SELECT 1 FROM public.hrms_start_date_proofs p
          WHERE p.file_id = $5::text AND p.employee_id = e.id AND p.uploaded_by = $10::text AND p.status = 'Pending'))
      FOR UPDATE
    ), proof AS (
      UPDATE public.hrms_start_date_proofs SET status = 'Active'
      WHERE file_id = $5::text AND employee_id IN (SELECT id FROM target) RETURNING file_id, file_name
    ), moved AS (
      UPDATE public.hrms_employees e SET start_date = $3::date,
        probation_end_date = CASE WHEN t.previous_probation IS NULL THEN NULL ELSE t.previous_probation + ($3::date - t.previous_start) END
      FROM target t CROSS JOIN actor WHERE e.id = t.id RETURNING e.id, e.start_date, e.probation_end_date
    ), logged AS (
      INSERT INTO public.hrms_employee_start_date_changes (employee_id, previous_start_date, new_start_date, previous_probation_end, new_probation_end,
        remark, proof_file_id, proof_file_name, actor_id, actor_name, email_applicant)
      SELECT m.id, t.previous_start, m.start_date, t.previous_probation, m.probation_end_date, $4::text,
        (SELECT file_id FROM proof), (SELECT file_name FROM proof), $6::text, $7::text, $8::boolean
      FROM moved m JOIN target t ON t.id = m.id RETURNING id, employee_id
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload)
      SELECT 'offer.startdate:' || l.employee_id || ':' || l.id, t.offer_id, $9::jsonb
      FROM logged l JOIN target t ON t.id = l.employee_id WHERE $9::jsonb IS NOT NULL
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM moved) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
