-- Offer forfeit and one document-deadline extension (HRMS #660, spec #624). HRMS owns both.
-- A forfeited Offer keeps its stored status (Accepted); forfeited_at is what marks it, and the Application is Rejected.
ALTER TABLE public.hrms_offers ADD COLUMN IF NOT EXISTS forfeited_at timestamptz;
-- HR's optional note on a forfeit. Staff-only: never in the email or an Audit event.
ALTER TABLE public.hrms_offers ADD COLUMN IF NOT EXISTS forfeit_remark text CHECK (forfeit_remark IS NULL OR length(forfeit_remark) <= 300);

-- One extension per Offer: the primary key settles two Staff extending at once.
CREATE TABLE IF NOT EXISTS public.hrms_offer_deadline_extensions (
  offer_id integer PRIMARY KEY REFERENCES public.hrms_offers(id) ON DELETE CASCADE,
  previous_due_date date NOT NULL,
  new_due_date date NOT NULL,
  remark text NOT NULL CHECK (length(btrim(remark)) > 0 AND length(remark) <= 300),
  actor_name text NOT NULL,
  email_applicant boolean NOT NULL DEFAULT false,
  extended_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (new_due_date > previous_due_date AND new_due_date <= previous_due_date + 7)
);

ALTER TABLE public.hrms_offer_activity DROP CONSTRAINT IF EXISTS hrms_offer_activity_kind_check;
ALTER TABLE public.hrms_offer_activity ADD CONSTRAINT hrms_offer_activity_kind_check
  CHECK (kind IN ('sent', 'reply-by-extended', 'email-scheduled', 'email-sent', 'documents-requested', 'accepted', 'declined', 'hired',
    'document-deadline-extended', 'forfeited'));
