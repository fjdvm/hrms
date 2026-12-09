-- Saved signatures for the HR Report (one per Staff member). The image itself is a Private File in file-storage; this row only points at it.
-- The staff_id is the Portal's (the Portal user id, or the username on an older Portal). Replacing or deleting a signature deletes the old File.
CREATE TABLE IF NOT EXISTS public.hrms_staff_signatures (
  staff_id text PRIMARY KEY,
  file_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
