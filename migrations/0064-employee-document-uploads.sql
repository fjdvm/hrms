-- Replacing a document after hire (ticket #662, slice 3): HR uploads a file in the Employee's Documents tab.
-- Like Training materials, the upload has two steps (an upload address, then a confirm once the bytes arrived), so the file is recorded
-- Pending first and only the Staff member who asked can confirm it. Confirming swaps it in and keeps the file it replaces in
-- hrms_document_file_history (replaced_by 'staff'), keyed by the Employee's Offer.
CREATE TABLE IF NOT EXISTS public.hrms_employee_document_uploads (
  file_id text PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('resume', 'valid-id', 'nbi', 'health', 'sss', 'philhealth', 'pagibig')),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size integer NOT NULL CHECK (size > 0),
  uploaded_by text NOT NULL,
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Active')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS hrms_employee_document_uploads_employee ON public.hrms_employee_document_uploads (employee_id, document_type);
