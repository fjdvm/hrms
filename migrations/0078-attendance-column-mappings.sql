-- Remembered column mappings for attendance files that are not a scanner export (#639). Forward-only and additive: nothing existing changes.
-- One row per set of column headings (the signature is the normalised headings joined), holding which column means what. It stores column
-- positions only: no heading text, no file name, no cell value, no person.
CREATE TABLE public.hrms_attendance_column_mappings (
  signature text PRIMARY KEY CONSTRAINT hrms_attendance_mapping_signature_len CHECK (length(signature) BETWEEN 1 AND 2000),
  biometric_id_column smallint NOT NULL CONSTRAINT hrms_attendance_mapping_id_col CHECK (biometric_id_column BETWEEN 0 AND 200),
  date_column smallint NOT NULL CONSTRAINT hrms_attendance_mapping_date_col CHECK (date_column BETWEEN 0 AND 200),
  time_in_column smallint NOT NULL CONSTRAINT hrms_attendance_mapping_in_col CHECK (time_in_column BETWEEN 0 AND 200),
  time_out_column smallint CONSTRAINT hrms_attendance_mapping_out_col CHECK (time_out_column IS NULL OR time_out_column BETWEEN 0 AND 200),
  saved_by_id text NOT NULL,
  saved_by_name text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hrms_attendance_mapping_distinct CHECK (
    biometric_id_column <> date_column AND biometric_id_column <> time_in_column AND date_column <> time_in_column
    AND (time_out_column IS NULL OR time_out_column NOT IN (biometric_id_column, date_column, time_in_column)))
);
