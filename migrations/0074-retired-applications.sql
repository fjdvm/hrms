-- Retired Applications (ticket #630, spec #628). A retired Application keeps its Stage, dates and Job Posting, so hiring reports still count it, and
-- its personal fields read "[removed]". Careers applications are marked by a `retiredAt` key in their profile snapshot; the list shows the snapshot's
-- email for a retired one (the applicant account's email is the Careers account rule's business, not this one).
CREATE OR REPLACE VIEW public.hrms_careers_applications AS
SELECT a.id,
       a.profile_snapshot->>'fullName' AS applicant_name,
       CASE WHEN a.profile_snapshot ? 'retiredAt' THEN a.profile_snapshot->>'email' ELSE p.email END AS applicant_email,
       a.job_posting_id,
       j.title AS job_posting_title,
       j.location,
       a.created_at AS applied_at,
       CASE WHEN a.status = 'Received' THEN 'New' ELSE a.status END AS stage
FROM public.applications a
JOIN public.applicant_profiles p ON p.applicant_id = a.applicant_id
JOIN public.job_postings j ON j.id = a.job_posting_id;

-- Two retired HR-added Applications for one Job Posting both read "[removed]" as their email, so the one-per-posting rule skips them.
DROP INDEX IF EXISTS public.hrms_manual_applications_posting_email;
CREATE UNIQUE INDEX IF NOT EXISTS hrms_manual_applications_posting_email
  ON public.hrms_manual_applications (job_posting_id, lower(email)) WHERE email <> '[removed]';

-- HR-added Applications have negative ids, so a retention hold's subject id may start with a minus sign.
ALTER TABLE public.hrms_retention_holds DROP CONSTRAINT IF EXISTS hrms_retention_holds_subject_id_check;
ALTER TABLE public.hrms_retention_holds ADD CONSTRAINT hrms_retention_holds_subject_id_check CHECK (subject_id ~ '^-?[0-9]{1,10}$');
