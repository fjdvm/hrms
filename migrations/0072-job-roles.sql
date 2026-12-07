-- Roles for the Job title dropdown (ticket #622). One row per role, keyed by its cleaned, lower-cased name so a role is never listed twice.
-- Seeded with the company roles; a role typed through "Add a new role…" is added here. Additive: nothing existing is changed.
CREATE TABLE IF NOT EXISTS public.job_roles (
  key text PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO public.job_roles (key, name) VALUES
  ('general manager', 'General Manager'),
  ('creoms manager', 'CREOMS Manager'),
  ('ims manager', 'IMS Manager'),
  ('hrms manager', 'HRMS Manager'),
  ('pos manager', 'POS Manager'),
  ('staff/employee', 'Staff/Employee'),
  ('cashier', 'Cashier'),
  ('qa officer', 'QA Officer'),
  ('head cook', 'Head Cook')
ON CONFLICT (key) DO NOTHING;
