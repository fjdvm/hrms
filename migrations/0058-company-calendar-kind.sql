-- Performance: the company calendar can say what kind of holiday a date is, where the row came from and whether its date is an estimate, and
-- remembers which years HRMS has already filled with Philippine holidays. Forward-only and additive.
--
-- holiday_kind is required for a Holiday and empty for a Closure or Other, and the database enforces it. Rows that already exist are Holidays that
-- HR typed in before kinds existed: they are backfilled as Regular, and the pull request lists them so HR can review the kind. They keep
-- source = 'manual' and estimated = false. `estimated` is set only by seeding (Eid dates, whose real date is announced late); an edit by HR clears it.
ALTER TABLE public.hrms_company_calendar
  ADD COLUMN holiday_kind text CHECK (holiday_kind IN ('Regular', 'Special non-working', 'Special working')),
  ADD COLUMN source text NOT NULL DEFAULT 'manual' CHECK (source IN ('system', 'manual')),
  ADD COLUMN estimated boolean NOT NULL DEFAULT false;

UPDATE public.hrms_company_calendar SET holiday_kind = 'Regular' WHERE type = 'Holiday';

ALTER TABLE public.hrms_company_calendar
  ADD CONSTRAINT hrms_calendar_holiday_kind CHECK ((type = 'Holiday') = (holiday_kind IS NOT NULL));

-- One row per year HRMS has filled, with the holiday library and version it used, so a year is filled once and a later change by HR is never overwritten.
CREATE TABLE public.hrms_calendar_seeded_years (
  year integer PRIMARY KEY CHECK (year BETWEEN 2000 AND 2100),
  library_name text NOT NULL CHECK (length(btrim(library_name)) > 0),
  library_version text NOT NULL CHECK (length(btrim(library_version)) > 0),
  seeded_by_id text NOT NULL,
  seeded_by_name text NOT NULL,
  seeded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
