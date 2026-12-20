-- An Applicant's request to move their Interview, sent from Careers ("Need to reschedule?"). HR sees it on the Interview and moves it with the
-- usual Reschedule; the request only says what time the Applicant would prefer. One request per Interview. Safe to run twice.
CREATE TABLE IF NOT EXISTS public.hrms_reschedule_requests (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  interview_id integer NOT NULL UNIQUE REFERENCES public.hrms_application_interviews (id) ON DELETE CASCADE,
  application_id integer NOT NULL,
  applicant_id text NOT NULL,
  preferred_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
