-- Workplaces (POS plan "POS branches -> HRMS workplaces"): one list of the places people work. A POS row mirrors a POS Store or Bazaar and is read-only
-- in HRMS; an HRMS row (main kitchen, offices) is managed here. Employees, Offers and job postings point at a workplace; the existing text columns
-- (branch, location) stay and hold the workplace's current name, so Careers, filters and exports keep working. All additive and nullable. Safe to run twice.
CREATE TABLE IF NOT EXISTS public.hrms_workplaces (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 100),
  source text NOT NULL CHECK (source IN ('pos','hrms')),
  pos_branch_id integer UNIQUE,
  pos_branch_type text CHECK (pos_branch_type IN ('Store','Bazaar')),
  is_active boolean NOT NULL DEFAULT true,
  synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT hrms_workplace_pos_has_branch CHECK ((source = 'pos') = (pos_branch_id IS NOT NULL))
);
-- A name is one workplace whatever its case or spacing, so the Workplace dropdown never offers two that look the same.
CREATE UNIQUE INDEX IF NOT EXISTS hrms_workplaces_name_unique ON public.hrms_workplaces (lower(btrim(name)));

ALTER TABLE public.hrms_employees ADD COLUMN IF NOT EXISTS workplace_id integer REFERENCES public.hrms_workplaces (id);
ALTER TABLE public.hrms_offers ADD COLUMN IF NOT EXISTS workplace_id integer REFERENCES public.hrms_workplaces (id);
ALTER TABLE public.job_postings ADD COLUMN IF NOT EXISTS workplace_id integer REFERENCES public.hrms_workplaces (id);
CREATE INDEX IF NOT EXISTS hrms_employees_workplace_idx ON public.hrms_employees (workplace_id);

-- Same change trigger as 0076, plus: workplace_id is not logged on its own (the branch text change is the history entry), and a branch rename
-- driven by the POS sync (session setting hrms.workplace_sync = on) writes no history or audit row, because a rename is not a transfer.
CREATE OR REPLACE FUNCTION public.hrms_employee_changes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  previous jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  current_row jsonb := to_jsonb(NEW);
  employee integer;
  item record;
  field_name text;
  actor text := COALESCE(NULLIF(current_setting('hrms.actor_name',true),''),'System');
  actor_id text := COALESCE(NULLIF(current_setting('hrms.actor_id',true),''),'system');
  effective date;
  old_shown jsonb;
  new_shown jsonb;
BEGIN
  employee := (current_row->>CASE WHEN TG_TABLE_NAME = 'hrms_employees' THEN 'id' ELSE 'employee_id' END)::integer;
  IF TG_TABLE_NAME = 'hrms_employees' AND TG_OP = 'INSERT' THEN
    INSERT INTO public.hrms_employee_history(employee_id,actor_name,kind,field,new_value,effective_date,occurred_at)
    VALUES(employee,NEW.hired_by_name,'Hired','terms',jsonb_build_object('position',NEW.position,'department',NEW.department,'branch',NEW.branch,'employmentType',NEW.employment_type,'reportsTo',NEW.reports_to,'monthlyPay',NEW.monthly_salary,'schedule',NEW.schedule,'probation',NEW.probation,'startDate',NEW.start_date),NEW.start_date,NEW.created_at);
    RETURN NEW;
  END IF;
  effective := COALESCE(NULLIF(current_setting('hrms.effective_date',true),'')::date,(clock_timestamp() AT TIME ZONE 'Asia/Manila')::date);
  FOR item IN SELECT key,value FROM jsonb_each(current_row) LOOP
    IF item.key IN ('id','employee_id','created_at') OR item.value IS NOT DISTINCT FROM COALESCE(previous->item.key,'null'::jsonb) THEN CONTINUE; END IF;
    -- The workplace id moves together with the branch text, which is what the history shows. A POS-driven rename (hrms.workplace_sync = on) is not a transfer.
    IF item.key = 'workplace_id' OR (item.key = 'branch' AND current_setting('hrms.workplace_sync',true) = 'on') THEN CONTINUE; END IF;
    field_name := CASE item.key WHEN 'full_name' THEN 'name' WHEN 'civil_status' THEN 'civilStatus'
      WHEN 'home_address' THEN 'homeAddress' WHEN 'start_date' THEN 'startDate' WHEN 'probation_end_date' THEN 'probationEndDate'
      WHEN 'employment_type' THEN 'employmentType' WHEN 'reports_to' THEN 'reportsTo' WHEN 'monthly_salary' THEN 'monthlyPay'
      WHEN 'pagibig_mid' THEN 'pagibigMid'
      WHEN 'shift_start' THEN 'shiftStart' WHEN 'shift_end' THEN 'shiftEnd' WHEN 'working_days' THEN 'workingDays'
      WHEN 'address_street' THEN 'addressStreet' WHEN 'address_barangay' THEN 'addressBarangay' WHEN 'address_city' THEN 'addressCity'
      WHEN 'address_province' THEN 'addressProvince' WHEN 'address_zip' THEN 'addressZip'
      WHEN 'biometric_id' THEN 'biometricId'
      WHEN 'first_name' THEN 'firstName' WHEN 'middle_name' THEN 'middleName' WHEN 'last_name' THEN 'lastName'
      ELSE item.key END;
    old_shown := previous->item.key;
    new_shown := item.value;
    -- The Biometric ID never enters the audit trail: a change shows as set, changed or cleared, never as the number.
    IF item.key = 'biometric_id' THEN
      IF jsonb_typeof(old_shown) = 'string' THEN old_shown := to_jsonb('[redacted]'::text); END IF;
      IF jsonb_typeof(new_shown) = 'string' THEN new_shown := to_jsonb('[redacted]'::text); END IF;
    END IF;
    INSERT INTO public.hrms_employee_audit(employee_id,actor_id,actor_name,kind,field,old_value,new_value)
    VALUES(employee,actor_id,actor,CASE WHEN item.key = 'status' THEN 'status' ELSE 'edit' END,field_name,old_shown,new_shown);
    IF TG_TABLE_NAME = 'hrms_employees' AND item.key IN ('position','department','branch','employment_type','reports_to','monthly_salary','shift_start','shift_end','working_days','status') THEN
      INSERT INTO public.hrms_employee_history(employee_id,actor_name,kind,field,old_value,new_value,effective_date)
      VALUES(employee,actor,'Changed',field_name,previous->item.key,item.value,effective);
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
