-- Replacing a document (ticket #662, slice 1): HR asks the Applicant for a new file, and the old file is kept as staff-only history.
-- HRMS owns both tables. A request targets one of the seven Pre-employment Documents of an Offer (an Application Document the
-- Applicant already sent counts as one of the seven), so (offer_id, document_type) names it for both kinds.
CREATE TABLE IF NOT EXISTS public.hrms_document_replacement_requests (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id integer NOT NULL REFERENCES public.hrms_offers(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('resume', 'valid-id', 'nbi', 'health', 'sss', 'philhealth', 'pagibig')),
  reason text NOT NULL CHECK (reason IN ('unreadable', 'wrong-document', 'expired', 'incomplete', 'other')),
  reason_detail text CHECK (reason_detail IS NULL OR char_length(reason_detail) <= 200),
  message text CHECK (message IS NULL OR char_length(message) <= 500),
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resubmitted', 'cancelled')),
  requested_by_name text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  resolved_by_name text,
  CHECK (reason <> 'other' OR reason_detail IS NOT NULL),
  CHECK ((status = 'open') = (resolved_at IS NULL))
);
-- One open request per document; older ones stay as the record of what was asked.
CREATE UNIQUE INDEX IF NOT EXISTS hrms_document_replacement_open
  ON public.hrms_document_replacement_requests (offer_id, document_type) WHERE status = 'open';

-- Files that were replaced. Staff only: nothing outside HRMS reads this table. `file_ref` is the file-storage id for an
-- uploaded file, or the Application Document's id when the file came with the Application.
CREATE TABLE IF NOT EXISTS public.hrms_document_file_history (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id integer NOT NULL REFERENCES public.hrms_offers(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('resume', 'valid-id', 'nbi', 'health', 'sss', 'philhealth', 'pagibig')),
  file_ref text NOT NULL,
  file_name text,
  source text NOT NULL CHECK (source IN ('application', 'upload')),
  request_id integer REFERENCES public.hrms_document_replacement_requests(id) ON DELETE SET NULL,
  replaced_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS hrms_document_file_history_offer ON public.hrms_document_file_history (offer_id, document_type);

ALTER TABLE public.hrms_offer_activity DROP CONSTRAINT IF EXISTS hrms_offer_activity_kind_check;
ALTER TABLE public.hrms_offer_activity ADD CONSTRAINT hrms_offer_activity_kind_check
  CHECK (kind IN ('sent', 'accepted', 'declined', 'reply-by-extended', 'email-scheduled', 'email-sent', 'documents-requested', 'hired',
    'document-deadline-extended', 'forfeited', 'replacement-requested', 'replacement-cancelled', 'replacement-resubmitted'));
