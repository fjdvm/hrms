-- Remembered column mappings for employee files whose headings differ from the template (#645). Forward-only and additive: nothing existing changes.
-- One row per set of column headings (the signature is the normalised headings joined, as for attendance files), holding which file column means what
-- for each template column (-1 = not used). It stores column positions only: no heading text, no file name, no cell value, no person.
CREATE TABLE public.hrms_employee_import_column_mappings (
  signature text PRIMARY KEY CONSTRAINT hrms_employee_import_mapping_signature_len CHECK (length(signature) BETWEEN 1 AND 2000),
  columns jsonb NOT NULL CONSTRAINT hrms_employee_import_mapping_columns CHECK (jsonb_typeof(columns) = 'object'),
  saved_by_id text NOT NULL,
  saved_by_name text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);
