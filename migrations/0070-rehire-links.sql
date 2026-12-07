-- Fix for #678: a former employee with no mobile number on record made same_mobile NULL, which broke its NOT NULL and (because the trigger swallows
-- its own errors) silently left that person unflagged. The comparison is now false when either number is missing. Then the one-time backfill runs
-- again for the Applications that were missed; it is safe to repeat (it raises nothing already flagged or dismissed).
-- The single lookup. A past employee is anyone whose status is Resigned, Terminated or AWOL, or who has a completed resignation. The Employee made from
-- this very Application is never a match. A flag already there (including a dismissed one) is left alone, so this is safe to run again. Returns how many
-- flags it raised, each with its own Audit event from the system (the event carries ids and a flag only).
CREATE OR REPLACE FUNCTION public.hrms_flag_previous_employee(app integer, phone text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE raised integer;
BEGIN
  WITH me AS (SELECT public.hrms_name_key(a.applicant_name) AS key FROM public.hrms_all_applications a WHERE a.id = app),
  found AS (
    INSERT INTO public.hrms_previous_employee_flags (application_id, employee_id, source, matched_on, same_mobile)
    SELECT app, e.id, 'name', ARRAY['first_name', 'last_name'],
      COALESCE(public.hrms_phone_key(phone) IS NOT NULL AND public.hrms_phone_key(phone) = public.hrms_phone_key(e.mobile), false)
    FROM me JOIN public.hrms_employees e ON public.hrms_name_key(e.full_name) = me.key
    WHERE me.key IS NOT NULL AND e.application_id <> app
      AND (e.status IN ('Resigned', 'Terminated', 'AWOL') OR EXISTS (SELECT 1 FROM public.hrms_resignations r WHERE r.employee_id = e.id AND r.status = 'Completed'))
    ON CONFLICT (application_id, employee_id) DO NOTHING
    RETURNING id, application_id, employee_id, same_mobile
  ), queued AS (
    INSERT INTO public.hrms_audit_outbox (id, payload)
    SELECT 'previous_employee_flag.raised:' || f.id, jsonb_build_object(
      'source', 'HRMS', 'module', 'Employee Information', 'action', 'previous_employee_flag.raised', 'outcome', 'success',
      'actor', jsonb_build_object('type', 'system', 'id', 'hrms', 'display_name', 'HRMS'),
      'target', jsonb_build_object('type', 'application', 'id', f.application_id::text, 'display_name', 'Application ' || f.application_id),
      'description', 'HRMS flagged an Application as a possible previous employee.', 'customer_description', NULL,
      'occurred_at', to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'idempotency_key', 'previous_employee_flag.raised:' || f.id,
      'metadata', jsonb_build_object('application_id', f.application_id, 'employee_id', f.employee_id, 'source', 'name', 'same_mobile', f.same_mobile))
    FROM found f ON CONFLICT (id) DO NOTHING
  )
  SELECT count(*) INTO raised FROM found;
  RETURN raised;
END $$;
SELECT public.hrms_backfill_previous_employee_flags();

-- Rehire as a new linked Employee record (ticket #681, spec #626). A person hired again gets a NEW Employee record that points at the old one,
-- so the old record (its dates, status, resignation and documents) is never changed. The link is set once, when the hire is made from an
-- Application whose previous employee flag HR confirmed.
ALTER TABLE public.hrms_employees ADD COLUMN IF NOT EXISTS previous_employee_id integer REFERENCES public.hrms_employees(id);
DO $$ BEGIN
  ALTER TABLE public.hrms_employees ADD CONSTRAINT hrms_employees_previous_not_self CHECK (previous_employee_id IS NULL OR previous_employee_id <> id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS hrms_employees_previous ON public.hrms_employees (previous_employee_id) WHERE previous_employee_id IS NOT NULL;
