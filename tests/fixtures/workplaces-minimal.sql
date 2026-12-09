-- Just enough of migration 0081 for tests that build a job-posting-only database: the workplaces table, the job posting column, and the places the tests use.
CREATE TABLE IF NOT EXISTS public.hrms_workplaces (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name text NOT NULL,
  source text NOT NULL CHECK (source IN ('pos','hrms')),
  pos_branch_id integer UNIQUE,
  is_active boolean NOT NULL DEFAULT true
);
ALTER TABLE public.job_postings ADD COLUMN IF NOT EXISTS workplace_id integer REFERENCES public.hrms_workplaces (id);
INSERT INTO public.hrms_workplaces (name, source) VALUES ('Manila', 'hrms'), ('Cainta branch', 'hrms'), ('Quezon City', 'hrms');
