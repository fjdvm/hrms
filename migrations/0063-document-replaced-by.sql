-- Replacing a document (ticket #662, slice 2): who replaced a kept file, and a history line for a replacement nobody asked for.
-- Every row slice 1 wrote was a resubmission by the Applicant, so the default is right for them.
ALTER TABLE public.hrms_document_file_history ADD COLUMN IF NOT EXISTS replaced_by text NOT NULL DEFAULT 'applicant'
  CHECK (replaced_by IN ('applicant', 'staff'));

ALTER TABLE public.hrms_offer_activity DROP CONSTRAINT IF EXISTS hrms_offer_activity_kind_check;
ALTER TABLE public.hrms_offer_activity ADD CONSTRAINT hrms_offer_activity_kind_check
  CHECK (kind IN ('sent', 'accepted', 'declined', 'reply-by-extended', 'email-scheduled', 'email-sent', 'documents-requested', 'hired',
    'document-deadline-extended', 'forfeited', 'replacement-requested', 'replacement-cancelled', 'replacement-resubmitted', 'document-replaced'));
