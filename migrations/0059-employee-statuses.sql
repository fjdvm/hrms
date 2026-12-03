-- Employee status grows from Onboarding/Active to one list: Onboarding, then Probationary or Regular once started,
-- and Resigned, Terminated or AWOL when the person leaves. Active records become Regular when their probation has
-- already ended, or there was none (a Manila date), and Probationary otherwise.
-- Safe to run again: the shared database already had an earlier copy of this change applied as 0034-employee-statuses,
-- whose trigger function missed the shift fields from 0042. This migration restores them.
ALTER TABLE public.hrms_employees DROP CONSTRAINT IF EXISTS hrms_employees_status_check;
-- A data fix, not an edit by HR: no history or audit rows.
ALTER TABLE public.hrms_employees DISABLE TRIGGER hrms_employee_changes;
UPDATE public.hrms_employees SET status = CASE
  WHEN probation_end_date IS NULL OR probation_end_date <= (clock_timestamp() AT TIME ZONE 'Asia/Manila')::date THEN 'Regular'
  ELSE 'Probationary' END
WHERE status = 'Active';
ALTER TABLE public.hrms_employees ENABLE TRIGGER hrms_employee_changes;
ALTER TABLE public.hrms_employees ADD CONSTRAINT hrms_employees_status_check
  CHECK (status IN ('Onboarding', 'Probationary', 'Regular', 'Resigned', 'Terminated', 'AWOL'));

-- Structured home address. home_address keeps the free-text value from before; reads prefer the structured parts.
ALTER TABLE public.hrms_employees
  ADD COLUMN IF NOT EXISTS address_street text,
  ADD COLUMN IF NOT EXISTS address_barangay text,
  ADD COLUMN IF NOT EXISTS address_city text,
  ADD COLUMN IF NOT EXISTS address_province text,
  ADD COLUMN IF NOT EXISTS address_zip text;

-- Same trigger as 0042, plus: status changes enter Employment history, and the address columns get camelCase names.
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
    field_name := CASE item.key WHEN 'full_name' THEN 'name' WHEN 'civil_status' THEN 'civilStatus'
      WHEN 'home_address' THEN 'homeAddress' WHEN 'start_date' THEN 'startDate' WHEN 'probation_end_date' THEN 'probationEndDate'
      WHEN 'employment_type' THEN 'employmentType' WHEN 'reports_to' THEN 'reportsTo' WHEN 'monthly_salary' THEN 'monthlyPay'
      WHEN 'pagibig_mid' THEN 'pagibigMid'
      WHEN 'shift_start' THEN 'shiftStart' WHEN 'shift_end' THEN 'shiftEnd' WHEN 'working_days' THEN 'workingDays'
      WHEN 'address_street' THEN 'addressStreet' WHEN 'address_barangay' THEN 'addressBarangay' WHEN 'address_city' THEN 'addressCity'
      WHEN 'address_province' THEN 'addressProvince' WHEN 'address_zip' THEN 'addressZip'
      ELSE item.key END;
    INSERT INTO public.hrms_employee_audit(employee_id,actor_id,actor_name,kind,field,old_value,new_value)
    VALUES(employee,actor_id,actor,CASE WHEN item.key = 'status' THEN 'status' ELSE 'edit' END,field_name,previous->item.key,item.value);
    IF TG_TABLE_NAME = 'hrms_employees' AND item.key IN ('position','department','branch','employment_type','reports_to','monthly_salary','shift_start','shift_end','working_days','status') THEN
      INSERT INTO public.hrms_employee_history(employee_id,actor_name,kind,field,old_value,new_value,effective_date)
      VALUES(employee,actor,'Changed',field_name,previous->item.key,item.value,effective);
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
