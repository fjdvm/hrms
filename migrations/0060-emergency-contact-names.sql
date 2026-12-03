-- An Employee's emergency contact has a First, Middle (optional) and Last name instead of one `name`. Additive: the three columns are the
-- source of truth from now on; the old `name` column stays (not dropped, never read again) so nothing already written is lost.
-- Each existing contact's single name becomes its First name; Middle and Last stay empty until HR adds them.
ALTER TABLE public.hrms_employee_emergency_contacts
  ADD COLUMN IF NOT EXISTS first_name text,
  ADD COLUMN IF NOT EXISTS middle_name text,
  ADD COLUMN IF NOT EXISTS last_name text;

-- The change trigger is off for the copy: it is a data fix, not an edit by HR, so it adds no audit rows. Safe to run twice.
ALTER TABLE public.hrms_employee_emergency_contacts DISABLE TRIGGER hrms_employee_contact_changes;
UPDATE public.hrms_employee_emergency_contacts SET first_name = name WHERE first_name IS NULL AND name IS NOT NULL;
ALTER TABLE public.hrms_employee_emergency_contacts ENABLE TRIGGER hrms_employee_contact_changes;

-- A name edit is audited per field (firstName, middleName, lastName). The old `name` field keeps appearing in the history already written.
-- Same function as 0059 with the three new column names mapped.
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
      WHEN 'first_name' THEN 'firstName' WHEN 'middle_name' THEN 'middleName' WHEN 'last_name' THEN 'lastName'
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
