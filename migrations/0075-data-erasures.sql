-- Erase personal data now (ticket #633, spec #628). One row per erasure HR ran from a Data request: who asked, when it was received, the identity-check remark
-- (HR-only; never in an Audit Event) and the counts. The record itself is anonymized by the same routine as the retention jobs. For an Applicant whose
-- Careers account could not be reached the row stays 'pending' with the Careers applicant id (an opaque id), and the nightly job retries it.
CREATE TABLE IF NOT EXISTS public.hrms_data_erasures (
  id bigserial PRIMARY KEY,
  subject_kind text NOT NULL CHECK (subject_kind IN ('employee', 'applicant')),
  subject_id text NOT NULL CHECK (subject_id ~ '^-?[0-9]{1,10}$'),
  requested_by text NOT NULL CHECK (requested_by IN ('subject', 'representative', 'authority')),
  received_on date NOT NULL,
  remark text CHECK (remark IS NULL OR char_length(remark) <= 500),
  erased_by_id text NOT NULL,
  erased_by_name text NOT NULL,
  erased_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  files_deleted integer NOT NULL CHECK (files_deleted >= 0),
  anonymized integer NOT NULL CHECK (anonymized >= 0),
  careers_account text NOT NULL CHECK (careers_account IN ('none', 'pending', 'removed')),
  careers_applicant_id text,
  careers_removed_at timestamptz,
  CHECK ((careers_account = 'none') = (careers_applicant_id IS NULL))
);
CREATE INDEX IF NOT EXISTS hrms_data_erasures_pending_idx ON public.hrms_data_erasures (id) WHERE careers_account = 'pending';
CREATE INDEX IF NOT EXISTS hrms_data_erasures_subject_idx ON public.hrms_data_erasures (subject_kind, subject_id);
