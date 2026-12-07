-- Possible previous employee (ticket #678, spec #626). Every new Application is checked against past employees by normalised first and last
-- name in ONE indexed lookup, so receiving an Application never waits on a scan (docs/adr/0010-previous-employee-match-by-normalised-name.md).
-- A match raises an open flag; HR confirms "same person" or dismisses it (permanent for that Application), or links a former employee by hand.

-- Trim, collapse spaces, fold case and accents, then keep the first and last word. Immutable, so it can be indexed.
CREATE OR REPLACE FUNCTION public.hrms_name_key(full_name text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN array_length(words, 1) IS NULL THEN NULL ELSE words[1] || ' ' || words[array_length(words, 1)] END
  FROM (SELECT string_to_array(btrim(regexp_replace(lower(translate(full_name, 'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖòóôõöÙÚÛÜùúûüÝýÿ', 'aaaaaaaaaaaacceeeeeeeeiiiiiiiinnoooooooooouuuuuuuuyyy')), '\s+', ' ', 'g')), ' ') AS words) w
  WHERE btrim(full_name) <> ''
$$;
-- The last ten digits of a phone number, or null when there are fewer than ten.
CREATE OR REPLACE FUNCTION public.hrms_phone_key(phone text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN length(digits) >= 10 THEN right(digits, 10) END FROM (SELECT regexp_replace(COALESCE(phone, ''), '\D', '', 'g') AS digits) d
$$;
CREATE INDEX IF NOT EXISTS hrms_employees_name_key ON public.hrms_employees (public.hrms_name_key(full_name));

CREATE TABLE IF NOT EXISTS public.hrms_previous_employee_flags (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  -- Careers Applications are positive, HR-added ones negative (see hrms_all_applications), so no foreign key.
  application_id integer NOT NULL,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('name', 'manual')),
  matched_on text[] NOT NULL,
  same_mobile boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'confirmed', 'dismissed')),
  raised_by_id text,
  raised_by_name text,
  raised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_by_id text,
  decided_by_name text,
  decided_at timestamptz,
  UNIQUE (application_id, employee_id),
  CHECK ((state = 'open') = (decided_at IS NULL))
);
CREATE INDEX IF NOT EXISTS hrms_previous_employee_flags_application ON public.hrms_previous_employee_flags (application_id) WHERE state <> 'dismissed';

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
      public.hrms_phone_key(phone) IS NOT NULL AND public.hrms_phone_key(phone) = public.hrms_phone_key(e.mobile)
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

-- Receiving an Application runs the lookup in the same transaction (Careers inserts directly, so a trigger is the only place that sees every one).
-- Flagging is a side effect: it must never fail the Careers or HR write.
CREATE OR REPLACE FUNCTION public.hrms_flag_received_application() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'applications' THEN PERFORM public.hrms_flag_previous_employee(NEW.id, NEW.profile_snapshot->>'phone');
  ELSE PERFORM public.hrms_flag_previous_employee(NEW.id, NEW.mobile); END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS hrms_careers_application_flagged ON public.applications;
CREATE TRIGGER hrms_careers_application_flagged AFTER INSERT ON public.applications FOR EACH ROW EXECUTE FUNCTION public.hrms_flag_received_application();
DROP TRIGGER IF EXISTS hrms_manual_application_flagged ON public.hrms_manual_applications;
CREATE TRIGGER hrms_manual_application_flagged AFTER INSERT ON public.hrms_manual_applications FOR EACH ROW EXECUTE FUNCTION public.hrms_flag_received_application();

-- The one-time backfill over existing Applications; safe to repeat (it raises nothing that is already flagged or dismissed).
CREATE OR REPLACE FUNCTION public.hrms_backfill_previous_employee_flags() RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE(sum(public.hrms_flag_previous_employee(a.id, a.phone)), 0)::integer
  FROM (SELECT id, profile_snapshot->>'phone' AS phone FROM public.applications UNION ALL SELECT id, mobile FROM public.hrms_manual_applications) a
$$;
SELECT public.hrms_backfill_previous_employee_flags();
