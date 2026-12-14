-- Expected salary and Available from for an Application, entered by HR from what the Applicant said at the Interview.
-- The Careers profile has no such fields (and an Application's snapshot is frozen), so HR's answer lives here; it wins over anything the Application arrived with.
CREATE TABLE IF NOT EXISTS public.hrms_application_terms (
  application_id integer PRIMARY KEY,
  expected_salary double precision CHECK (expected_salary IS NULL OR (expected_salary >= 0 AND expected_salary <= 999999)),
  available_from date,
  updated_by_name text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
