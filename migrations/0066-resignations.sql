-- Record and cancel a resignation (ticket #671, spec #626).
-- One Active resignation per Employee. A cancelled or completed one stays as history. The reason for leaving and the rehire remark are
-- HR-sensitive: they are only ever returned to Staff with the HR-sensitive permission, and never reach an email, an Activity row or an Audit Event.
-- The reason list lives in one place in code (lib/resignation-terms.ts), so it is not repeated as a CHECK here.
CREATE TABLE IF NOT EXISTS public.hrms_resignations (
  id bigserial PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Cancelled', 'Completed')),
  received_on date NOT NULL,
  last_working_day date NOT NULL,
  last_day_changes integer NOT NULL DEFAULT 0,
  letter_file_id text NOT NULL,
  letter_file_name text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 60),
  rehire_eligible boolean NOT NULL,
  rehire_remark text CHECK (rehire_remark IS NULL OR char_length(btrim(rehire_remark)) BETWEEN 1 AND 300),
  email_employee boolean NOT NULL,
  -- Set by the access cut-off work, not by this ticket: null until a cut-off is requested; cancelling withdraws a pending one.
  access_cutoff text CHECK (access_cutoff IN ('Scheduled', 'Confirmed', 'Withdrawn')),
  recorded_by_id text NOT NULL,
  recorded_by_name text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  cancel_remark text CHECK (cancel_remark IS NULL OR char_length(btrim(cancel_remark)) BETWEEN 1 AND 300),
  cancel_proof_file_id text,
  cancel_proof_file_name text,
  cancelled_by_id text,
  cancelled_by_name text,
  cancelled_at timestamptz,
  completed_at timestamptz,
  CHECK (last_working_day >= received_on),
  CHECK ((cancel_proof_file_id IS NULL) = (cancel_proof_file_name IS NULL)),
  CHECK ((status = 'Cancelled') = (cancelled_at IS NOT NULL AND cancel_remark IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS hrms_resignations_one_active ON public.hrms_resignations (employee_id) WHERE status = 'Active';
CREATE INDEX IF NOT EXISTS hrms_resignations_employee ON public.hrms_resignations (employee_id, id DESC);
CREATE INDEX IF NOT EXISTS hrms_resignations_due ON public.hrms_resignations (last_working_day) WHERE status = 'Active';

-- The letter and the cancellation proof are uploaded in two steps (an upload address, then a confirm), so each is recorded Pending first.
-- Only the Staff member who asked can use it, for the purpose it was requested for, and using it makes it Active.
CREATE TABLE IF NOT EXISTS public.hrms_resignation_files (
  file_id text PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('letter', 'proof')),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size integer NOT NULL CHECK (size > 0),
  uploaded_by text NOT NULL,
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Active')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS hrms_resignation_files_employee ON public.hrms_resignation_files (employee_id);
