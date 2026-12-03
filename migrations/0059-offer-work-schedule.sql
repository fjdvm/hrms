-- A structured Work schedule on the Offer: the working days and the one shift every working day. Additive and nullable;
-- the free-text `schedule` stays and now holds the summary ("Mon–Sat · 6:00 AM – 2:00 PM"), so the offer email, the Offer page
-- and the hire copy keep working. An Offer written before this has the text only. Working days are ISO weekdays: 1 = Monday ... 7 = Sunday.
ALTER TABLE public.hrms_offers
  ADD COLUMN IF NOT EXISTS work_days smallint[],
  ADD COLUMN IF NOT EXISTS shift_start time,
  ADD COLUMN IF NOT EXISTS shift_end time;

-- All set or none, at least one day, and no night shift: the end is after the start on the same day.
ALTER TABLE public.hrms_offers
  ADD CONSTRAINT hrms_offer_schedule_complete CHECK (
    (work_days IS NULL AND shift_start IS NULL AND shift_end IS NULL)
    OR (work_days IS NOT NULL AND shift_start IS NOT NULL AND shift_end IS NOT NULL)),
  ADD CONSTRAINT hrms_offer_schedule_order CHECK (shift_start IS NULL OR shift_end IS NULL OR shift_end > shift_start),
  ADD CONSTRAINT hrms_offer_schedule_days CHECK (
    work_days IS NULL OR (cardinality(work_days) BETWEEN 1 AND 7 AND work_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]));
