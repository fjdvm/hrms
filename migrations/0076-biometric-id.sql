-- Biometric ID (ticket #635, spec #634): the number the biometric scanner knows an Employee by. Digits only, at most 12, and one Employee per number,
-- so a scanner row can only ever match one person. Additive and nullable: nobody has one until HR saves it. Safe to run twice.
ALTER TABLE public.hrms_employees ADD COLUMN IF NOT EXISTS biometric_id text CONSTRAINT hrms_employee_biometric_id_digits CHECK (biometric_id IS NULL OR biometric_id ~ '^[0-9]{1,12}$');
CREATE UNIQUE INDEX IF NOT EXISTS hrms_employee_biometric_id_unique ON public.hrms_employees (biometric_id) WHERE biometric_id IS NOT NULL;

-- Same change trigger as 0060, plus: biometric_id is named biometricId and is stored redacted, so the audit trail never holds the number.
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
