-- Certificate of employment (ticket #676, spec #626). One row per certificate HR issues: the snapshot of the facts it states (so a later edit of the
-- Employee never changes an issued certificate) and the PDF kept on the record. The reason for leaving is never part of the snapshot.
CREATE TABLE IF NOT EXISTS public.hrms_coe (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  employee_id integer NOT NULL REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  with_compensation boolean NOT NULL,
  snapshot jsonb NOT NULL,
  file_id text NOT NULL,
  issued_by_id text NOT NULL,
  issued_by_name text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS hrms_coe_employee ON public.hrms_coe (employee_id, id DESC);

-- Every secure link ever sent for a certificate. Only the SHA-256 of the token is stored. A resend adds a row; an older link keeps its own expiry.
CREATE TABLE IF NOT EXISTS public.hrms_coe_links (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  coe_id integer NOT NULL REFERENCES public.hrms_coe(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('issued', 'resent')),
  created_by_id text NOT NULL,
  created_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS hrms_coe_links_coe ON public.hrms_coe_links (coe_id, id DESC);
