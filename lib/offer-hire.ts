import type { Database } from "./database";

type HireInput = {
  offerId: number; staffName: string; files: unknown[]; payload: unknown; auditId: string; event: unknown; revision: number; employeeId: number;
  details: unknown; governmentIds: (string | null)[];
};

/**
 * The one statement that hires an Accepted Offer: Application to Hired, the Employee record (with the Offer's terms and, when the Offer has a
 * structured Work schedule, its shift: shift_start, shift_end and working_days together, so the all-or-none rule of migration 0042 holds; an Offer
 * with only old text leaves the shift empty), the link to the previous Employee record when HR confirmed a previous employee flag (a rehire),, government IDs, emergency contact, documents, activity, the welcome email and the Job Posting fill.
 * One statement, so a failure in any part applies none of it.
 */
export const runHire = (db: Database, input: HireInput) => db.query<{ employeeId: number | null; filled: boolean }>(`        WITH ok AS (
          UPDATE public.hrms_offers o SET details_revision = details_revision + 1
          FROM public.hrms_all_applications a
          WHERE a.id = o.application_id AND o.id = $1 AND o.status = 'Accepted' AND a.stage = 'Offer'
            AND o.details_revision = $7
            AND NOT EXISTS (SELECT 1 FROM public.hrms_offer_documents d WHERE d.offer_id = o.id AND d.status = 'Requested')
          RETURNING o.id, o.application_id, o.monthly_salary, o.start_date, o.employment_type, o.schedule, o.probation, o.reports_to, o.branch, o.workplace_id, o.work_days, o.shift_start, o.shift_end,
            a.applicant_name, a.applicant_email, a.job_posting_id, a.job_posting_title
        ), moved_careers AS (
          UPDATE public.applications SET status = 'Hired', updated_at = statement_timestamp()
          WHERE id = (SELECT application_id FROM ok) AND status = 'Offer'
          RETURNING id, applicant_id, updated_at
        ), moved_manual AS (
          UPDATE public.hrms_manual_applications SET status = 'Hired', updated_at = statement_timestamp()
          WHERE id = (SELECT application_id FROM ok) AND status = 'Offer'
          RETURNING id, NULL::text AS applicant_id, updated_at
        ), moved AS (
          SELECT * FROM moved_careers UNION ALL SELECT * FROM moved_manual
        ), history AS (
          INSERT INTO public.hrms_application_stage_history (application_id, stage, reached_at) SELECT id, 'Hired', updated_at FROM moved
        ), stage_activity AS (
          INSERT INTO public.hrms_application_activity (application_id, from_stage, to_stage, actor_name, occurred_at)
          SELECT id, 'Offer', 'Hired', $2, updated_at FROM moved
        ), notification AS (
          INSERT INTO public.hrms_application_notifications (id, payload)
          SELECT 'application.stage:' || m.id || ':Hired', jsonb_build_object(
            'sendingApp', 'hrms', 'targetApp', 'careers', 'userIds', jsonb_build_array(m.applicant_id),
            'type', 'application.hired', 'title', 'Application update: Hired',
            'body', 'Your Application has moved to Hired.', 'idempotencyKey', 'application.stage:' || m.id || ':Hired')
          FROM moved m WHERE m.applicant_id IS NOT NULL AND EXISTS (SELECT 1 FROM neon_auth."user" u WHERE u.id::text = m.applicant_id)
          ON CONFLICT (id) DO NOTHING
        ), employee AS (
          INSERT INTO public.hrms_employees (id, birthday, sex, civil_status, employee_number, offer_id, application_id, full_name, email, position, department, branch, workplace_id,
            start_date, monthly_salary, employment_type, schedule, probation, reports_to, hired_by_name, mobile, home_address, probation_end_date,
            shift_start, shift_end, working_days, previous_employee_id)
          OVERRIDING SYSTEM VALUE
          SELECT $8, ($9::jsonb->>'birthday')::date, $9::jsonb->>'sex', $9::jsonb->>'civilStatus', 'BR-EMP-' || lpad(nextval('public.hrms_employee_number_seq')::text, 4, '0'), ok.id, ok.application_id, ok.applicant_name,
            ok.applicant_email, ok.job_posting_title, (SELECT j.department FROM public.job_postings j WHERE j.id = ok.job_posting_id), ok.branch, ok.workplace_id,
            ok.start_date, ok.monthly_salary, ok.employment_type, ok.schedule, ok.probation, ok.reports_to, $2,
            CASE WHEN ok.application_id > 0 THEN (SELECT profile_snapshot->>'phone' FROM public.applications WHERE id = ok.application_id)
              ELSE (SELECT mobile FROM public.hrms_manual_applications WHERE id = ok.application_id) END,
            CASE WHEN ok.application_id > 0 THEN (SELECT profile_snapshot->>'location' FROM public.applications WHERE id = ok.application_id)
              ELSE (SELECT address FROM public.hrms_manual_applications WHERE id = ok.application_id) END,
            CASE ok.probation WHEN '3 months' THEN (ok.start_date + interval '3 months')::date
              WHEN '6 months' THEN (ok.start_date + interval '6 months')::date END,
            ok.shift_start, ok.shift_end, ok.work_days,
            (SELECT f.employee_id FROM public.hrms_previous_employee_flags f WHERE f.application_id = ok.application_id AND f.state = 'confirmed' ORDER BY f.decided_at DESC, f.id DESC LIMIT 1)
          FROM ok WHERE EXISTS (SELECT 1 FROM moved)
          RETURNING id
        ), employee_ids AS (
          INSERT INTO public.hrms_employee_government_ids (employee_id, sss, philhealth, pagibig_mid, tin)
          SELECT id, $10, $11, $12, $13 FROM employee
        ), employee_contact AS (
          INSERT INTO public.hrms_employee_emergency_contacts (employee_id, name, first_name, middle_name, last_name, relationship, mobile)
          SELECT employee.id, NULLIF(concat_ws(' ', c.first, c.middle, c.last), ''), c.first, c.middle, c.last, c.relationship, c.mobile
          FROM employee, LATERAL (SELECT
            CASE WHEN a ?| ARRAY['firstName','middleName','lastName'] THEN a->>'firstName' ELSE a->>'name' END AS first,
            a->>'middleName' AS middle, a->>'lastName' AS last, a->>'relationship' AS relationship, a->>'mobile' AS mobile
            FROM (SELECT $9::jsonb->'emergencyContact' AS a) x) c
        ), employee_documents AS (
          INSERT INTO public.hrms_employee_documents (employee_id, document_type, source, file_id, file_name, uploaded_at)
          SELECT employee.id, f.type, f.source, f."fileId", f."fileName",
            (SELECT d.submitted_at FROM public.hrms_offer_documents d WHERE d.offer_id = $1 AND d.document_type = f.type AND f.source = 'upload')
          FROM employee, jsonb_to_recordset($3::jsonb) AS f(type text, source text, "fileId" text, "fileName" text)
        ), activity AS (
          INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, detail)
          SELECT ok.id, 'hired', $2, 'Employee record created' FROM ok WHERE EXISTS (SELECT 1 FROM employee)
          UNION ALL SELECT ok.id, 'email-scheduled', NULL, 'Welcome email to ' || ok.applicant_email FROM ok WHERE EXISTS (SELECT 1 FROM employee)
        ), email AS (
          INSERT INTO public.hrms_offer_emails (id, offer_id, payload)
          SELECT 'offer.hired:' || ok.id, ok.id, $4::jsonb FROM ok WHERE EXISTS (SELECT 1 FROM employee)
        ), filled AS (
          UPDATE public.job_postings p SET status = 'filled', updated_at = clock_timestamp()
          FROM ok
          WHERE p.id = ok.job_posting_id AND p.status = 'open' AND p.openings IS NOT NULL AND EXISTS (SELECT 1 FROM employee)
            AND (SELECT count(*) FROM public.hrms_all_applications h WHERE h.job_posting_id = p.id AND h.stage = 'Hired') + 1 >= p.openings
          RETURNING p.id, p.title
        ), audit AS (
          INSERT INTO public.hrms_audit_outbox (id, payload)
          SELECT $5, $6::jsonb || jsonb_build_object('target', jsonb_build_object('type', 'job_posting', 'id', id, 'display_name', COALESCE(NULLIF(title, ''), id)))
          FROM filled
        )
        SELECT (SELECT id FROM employee) AS "employeeId", EXISTS (SELECT 1 FROM filled) AS filled`,
  [input.offerId, input.staffName, JSON.stringify(input.files), JSON.stringify(input.payload), input.auditId, JSON.stringify(input.event), input.revision, input.employeeId,
    JSON.stringify(input.details), ...input.governmentIds]);
