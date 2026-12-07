-- Retention holds (ticket #629, spec #628). HR places a hold on an Employee or Applicant record so every retention job skips it. One active hold
-- per record. A hold ends when HR lifts it or on its end date; the row stays as the history. The reason and remark are HR-only and never go in an
-- Audit Event. subject_id is the record's id as text (an Employee id or an Application id).
CREATE TABLE IF NOT EXISTS public.hrms_retention_holds (
  id bigserial PRIMARY KEY,
  subject_kind text NOT NULL CHECK (subject_kind IN ('employee', 'applicant')),
  subject_id text NOT NULL CHECK (subject_id ~ '^[0-9]{1,10}$'),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
  remark text CHECK (remark IS NULL OR char_length(remark) <= 500),
  placed_by_id text NOT NULL,
  placed_by_name text NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_on date,
  lifted_at timestamptz,
  lifted_by_id text,
  lifted_by_name text,
  end_kind text CHECK (end_kind IN ('lifted', 'expired')),
  CHECK ((lifted_at IS NULL) = (end_kind IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS hrms_retention_holds_active_idx ON public.hrms_retention_holds (subject_kind, subject_id) WHERE lifted_at IS NULL;
CREATE INDEX IF NOT EXISTS hrms_retention_holds_ending_idx ON public.hrms_retention_holds (ends_on) WHERE lifted_at IS NULL AND ends_on IS NOT NULL;
