-- Imported Employees (#642): people who already work at Bren Raphael's are created straight from a spreadsheet, with no Applicant,
-- Application or Offer behind them. Forward-only and additive: no existing row changes.
-- The link to an Offer and Application, and the terms an Offer carries (pay, employment type, schedule text, probation, reports to), may be
-- empty for an imported record: the file never carries them, and nothing is invented. HR fills them in on the Employee screens.
-- A hired record keeps every one of them: the CHECK below makes "imported_at is empty" mean "all of them are present".
ALTER TABLE public.hrms_employees
  ALTER COLUMN offer_id DROP NOT NULL,
  ALTER COLUMN application_id DROP NOT NULL,
  ALTER COLUMN monthly_salary DROP NOT NULL,
  ALTER COLUMN employment_type DROP NOT NULL,
  ALTER COLUMN schedule DROP NOT NULL,
  ALTER COLUMN probation DROP NOT NULL,
  ALTER COLUMN reports_to DROP NOT NULL,
  -- When and by whom the record was imported; both empty for a hired record. The Staff member's name only, never a file name.
  ADD COLUMN imported_at timestamptz,
  ADD COLUMN imported_by text,
  ADD CONSTRAINT hrms_employees_imported_pair CHECK ((imported_at IS NULL) = (imported_by IS NULL)),
  ADD CONSTRAINT hrms_employees_hired_terms CHECK (imported_at IS NOT NULL OR (
    offer_id IS NOT NULL AND application_id IS NOT NULL AND monthly_salary IS NOT NULL AND employment_type IS NOT NULL
    AND schedule IS NOT NULL AND probation IS NOT NULL AND reports_to IS NOT NULL));

-- Remembered column mappings for employee files (same rule as attendance: column positions only, never heading text or a value).
CREATE TABLE public.hrms_employee_import_mappings (
  signature text PRIMARY KEY CONSTRAINT hrms_employee_import_signature_len CHECK (length(signature) BETWEEN 1 AND 2000),
  columns jsonb NOT NULL CONSTRAINT hrms_employee_import_columns_object CHECK (jsonb_typeof(columns) = 'object'),
  saved_by_id text NOT NULL,
  saved_by_name text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);
