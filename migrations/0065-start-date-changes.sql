-- Change start date while an Employee is Onboarding (ticket #664, spec #624).
-- Every change keeps its old and new start date, the probation end date it moved (the same number of days), the remark, an
-- optional proof file, who and when. There is no limit on the number of changes; the lock is the Employee's status, checked by the
-- statement that makes the change. The Employee's own audit trail still records the start_date and probation_end_date edits
-- (the hrms_employee_changes trigger), so nothing here replaces it.
CREATE TABLE IF NOT EXISTS public.hrms_employee_start_date_changes (
  id bigserial PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  previous_start_date date NOT NULL,
  new_start_date date NOT NULL,
  previous_probation_end date,
  new_probation_end date,
  remark text NOT NULL CHECK (char_length(btrim(remark)) BETWEEN 1 AND 300),
  proof_file_id text,
  proof_file_name text,
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  email_applicant boolean NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (new_start_date <> previous_start_date),
  CHECK ((proof_file_id IS NULL) = (proof_file_name IS NULL))
);
CREATE INDEX IF NOT EXISTS hrms_employee_start_date_changes_employee ON public.hrms_employee_start_date_changes (employee_id, id DESC);

-- A proof file is uploaded in two steps (an upload address, then a confirm once the bytes arrived), like Training materials and
-- Employee documents, so it is recorded Pending first. Only the Staff member who asked can use it, and using it makes it Active.
CREATE TABLE IF NOT EXISTS public.hrms_start_date_proofs (
  file_id text PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size integer NOT NULL CHECK (size > 0),
  uploaded_by text NOT NULL,
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Active')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS hrms_start_date_proofs_employee ON public.hrms_start_date_proofs (employee_id);
