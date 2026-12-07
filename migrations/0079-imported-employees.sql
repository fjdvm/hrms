-- Imported Employees (ticket #642, spec #641): people who already work at Bren Raphael's are created straight from a spreadsheet, with no Applicant,
-- Application or Offer behind them. Forward-only and additive: the Offer and Application links and the Offer's terms (pay, employment type, schedule
-- text, probation text, reports to) may now be empty, and imported_at marks the people who came from an import. Hires still fill every one of them.
ALTER TABLE public.hrms_employees
  ALTER COLUMN offer_id DROP NOT NULL,
  ALTER COLUMN application_id DROP NOT NULL,
  ALTER COLUMN monthly_salary DROP NOT NULL,
  ALTER COLUMN employment_type DROP NOT NULL,
  ALTER COLUMN schedule DROP NOT NULL,
  ALTER COLUMN probation DROP NOT NULL,
  ALTER COLUMN reports_to DROP NOT NULL;
ALTER TABLE public.hrms_employees ADD COLUMN IF NOT EXISTS imported_at timestamptz;
