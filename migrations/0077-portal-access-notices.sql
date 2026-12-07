-- Portal access notices (ticket #683): the latest "Portal access suspended / reactivated" notice the Portal sent for an Employee.
-- One row per Employee, so a repeat or out-of-order delivery never stacks. A reactivated notice is kept as the latest state
-- (it hides the banner and blocks an older notice that arrives late). The Portal's remark is never received, so never stored.
-- Additive; nobody has a row until the Portal sends one. Safe to run twice.
CREATE TABLE IF NOT EXISTS public.hrms_portal_access_notices (
  employee_id integer PRIMARY KEY REFERENCES public.hrms_employees(id) ON DELETE CASCADE,
  notice_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('deactivated', 'scheduled', 'reactivated')),
  cut_off_at timestamptz,
  reason text,
  actor text NOT NULL,
  occurred_at timestamptz NOT NULL,
  dismissed_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
