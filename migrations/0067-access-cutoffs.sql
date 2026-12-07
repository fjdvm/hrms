-- Access cut-off for leavers (ticket #673, spec #626). One row per Employee: the cut-off HRMS last asked the Portal for, and whether
-- the Portal confirmed it. Rows are queued by triggers in the same statement as the resignation or status change, so a Portal
-- outage never blocks either; the Portal call and its retries (delivery retries, never data polling) happen after the commit.
CREATE TABLE IF NOT EXISTS public.hrms_access_cutoffs (
  employee_id integer PRIMARY KEY REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('cut', 'withdraw')),
  moment timestamptz,
  reason text CHECK (reason IN ('Resigned', 'Terminated', 'AWOL')),
  requested_by_id text NOT NULL,
  requested_by_name text NOT NULL,
  -- Where the request came from: a resignation, or a Terminated/AWOL status change. A status correction is its own Audit Event.
  source text NOT NULL CHECK (source IN ('resignation', 'status')),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- Set when the Portal confirmed THIS request. A newer request clears it.
  confirmed_at timestamptz,
  -- The Portal has no User for this Employee: nothing to cut, which is not an error.
  no_account boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 60),
  CHECK ((action = 'cut') = (moment IS NOT NULL AND reason IS NOT NULL)),
  CHECK (NOT no_account OR confirmed_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS hrms_access_cutoffs_unconfirmed ON public.hrms_access_cutoffs (next_attempt_at) WHERE confirmed_at IS NULL;

-- Queues (or replaces) the Employee's cut-off. The moment is the end of the last working day, Manila time.
CREATE OR REPLACE FUNCTION public.hrms_queue_access_cutoff(employee integer, wanted text, at timestamptz, why text, who_id text, who text, origin text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.hrms_access_cutoffs (employee_id, action, moment, reason, requested_by_id, requested_by_name, source)
  VALUES (employee, wanted, at, why, who_id, who, origin)
  ON CONFLICT (employee_id) DO UPDATE SET action = EXCLUDED.action, moment = EXCLUDED.moment, reason = EXCLUDED.reason,
    requested_by_id = EXCLUDED.requested_by_id, requested_by_name = EXCLUDED.requested_by_name, source = EXCLUDED.source, requested_at = clock_timestamp(), confirmed_at = NULL, no_account = false,
    attempts = 0, next_attempt_at = clock_timestamp(), last_error = NULL;
$$;

CREATE OR REPLACE FUNCTION public.hrms_resignation_access_cutoff() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text := COALESCE(NULLIF(current_setting('hrms.actor_name', true), ''), NEW.recorded_by_name);
  actor_id text := COALESCE(NULLIF(current_setting('hrms.actor_id', true), ''), NEW.recorded_by_id);
BEGIN
  IF NEW.status = 'Active' AND (TG_OP = 'INSERT' OR OLD.last_working_day IS DISTINCT FROM NEW.last_working_day OR OLD.status <> 'Active') THEN
    PERFORM public.hrms_queue_access_cutoff(NEW.employee_id, 'cut', ((NEW.last_working_day + 1)::timestamp AT TIME ZONE 'Asia/Manila'), 'Resigned', actor_id, actor, 'resignation');
  ELSIF NEW.status = 'Cancelled' AND TG_OP = 'UPDATE' AND OLD.status = 'Active' THEN
    PERFORM public.hrms_queue_access_cutoff(NEW.employee_id, 'withdraw', NULL, NULL, COALESCE(NEW.cancelled_by_id, actor_id), COALESCE(NEW.cancelled_by_name, actor), 'resignation');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hrms_resignation_access_cutoff ON public.hrms_resignations;
CREATE TRIGGER hrms_resignation_access_cutoff AFTER INSERT OR UPDATE ON public.hrms_resignations FOR EACH ROW EXECUTE FUNCTION public.hrms_resignation_access_cutoff();

-- Terminated and AWOL cut access at once; correcting a wrong one withdraws it. Resigned is cut by its resignation, not here.
CREATE OR REPLACE FUNCTION public.hrms_status_access_cutoff() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text := COALESCE(NULLIF(current_setting('hrms.actor_name', true), ''), 'System');
  actor_id text := COALESCE(NULLIF(current_setting('hrms.actor_id', true), ''), 'system');
BEGIN
  IF NEW.status IN ('Terminated', 'AWOL') AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.hrms_queue_access_cutoff(NEW.id, 'cut', clock_timestamp(), NEW.status, actor_id, actor, 'status');
  ELSIF OLD.status IN ('Terminated', 'AWOL') AND NEW.status NOT IN ('Terminated', 'AWOL') THEN
    PERFORM public.hrms_queue_access_cutoff(NEW.id, 'withdraw', NULL, NULL, actor_id, actor, 'status');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hrms_status_access_cutoff ON public.hrms_employees;
CREATE TRIGGER hrms_status_access_cutoff AFTER UPDATE OF status ON public.hrms_employees FOR EACH ROW EXECUTE FUNCTION public.hrms_status_access_cutoff();
