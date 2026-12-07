-- Welcome tour seen state (ticket #654, spec #653). One row per Staff member and tour version, written once when the tour is finished,
-- skipped or closed with Escape. It holds no content: the Staff id is the Portal's, the version is the tour's, the outcome says how it ended.
CREATE TABLE IF NOT EXISTS public.hrms_tour_seen (
  staff_id text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  outcome text NOT NULL CHECK (outcome IN ('completed', 'skipped')),
  seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (staff_id, version)
);
