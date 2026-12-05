-- Removes everything scripts/demo-defense/seed.sql wrote, and nothing else: it finds the rows by their markers (see seed.sql), never by a date or a count.
-- One statement. Run it from scripts/demo-defense.mjs (`remove`), which shows what it will delete first.
--
-- A submitted Evaluation is permanent by design (a trigger refuses to change or delete it). The seed never submits one, but someone may submit one
-- of the demo Employees' Evaluations during the defense. The removal stops with a clear message in that case, and only goes on when the caller has
-- set demo.allow_submitted = 'on' for this transaction, which lifts that trigger for the demo Employees' submissions only.
DO $demo$
DECLARE
  submitted integer;
BEGIN
  PERFORM pg_advisory_xact_lock(730032);

  CREATE TEMP TABLE demo_emps ON COMMIT DROP AS
  SELECT id FROM public.hrms_employees WHERE hired_by_name = 'Demo seed (defense)' AND email LIKE 'demo-defense-%@example.test';
  CREATE TEMP TABLE demo_apps ON COMMIT DROP AS
  SELECT id FROM public.hrms_manual_applications WHERE added_by_name = 'Demo seed (defense)' AND email LIKE 'demo-defense-%@example.test';
  CREATE TEMP TABLE demo_offers ON COMMIT DROP AS
  SELECT id FROM public.hrms_offers WHERE application_id IN (SELECT id FROM demo_apps);

  IF EXISTS (SELECT 1 FROM public.hrms_evaluation_submissions s WHERE s.weight_set_id IN
      (SELECT id FROM public.hrms_weight_sets WHERE created_by_id = 'demo-defense' AND name = 'Demo defense: Cashier')
      AND s.evaluation_id NOT IN (SELECT id FROM public.hrms_evaluations WHERE employee_id IN (SELECT id FROM demo_emps))) THEN
    RAISE EXCEPTION 'A real Evaluation was submitted under the demo Cashier weight set, so the set cannot be deleted. Nothing was removed. Ask the owner how to proceed.';
  END IF;

  SELECT count(*) INTO submitted FROM public.hrms_evaluation_submissions s JOIN public.hrms_evaluations e ON e.id = s.evaluation_id
  WHERE e.employee_id IN (SELECT id FROM demo_emps);
  IF submitted > 0 THEN
    IF coalesce(current_setting('demo.allow_submitted', true), '') <> 'on' THEN
      RAISE EXCEPTION 'Demo Employees have % submitted Evaluation(s), which are permanent. Nothing was removed. Run remove with --include-submitted to delete them too.', submitted;
    END IF;
    ALTER TABLE public.hrms_evaluation_submissions DISABLE TRIGGER hrms_evaluation_submissions_final;
    ALTER TABLE public.hrms_evaluation_results DISABLE TRIGGER hrms_evaluation_results_final;
    ALTER TABLE public.hrms_evaluation_reopens DISABLE TRIGGER hrms_evaluation_reopens_final;
  END IF;

  -- Performance, newest dependants first.
  CREATE TEMP TABLE demo_evals ON COMMIT DROP AS SELECT id FROM public.hrms_evaluations WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_suggestions WHERE set_id IN (SELECT id FROM public.hrms_suggestion_sets WHERE evaluation_id IN (SELECT id FROM demo_evals));
  DELETE FROM public.hrms_suggestion_sets WHERE evaluation_id IN (SELECT id FROM demo_evals);
  DELETE FROM public.hrms_development_needs WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_evaluation_results WHERE submission_id IN
    (SELECT s.id FROM public.hrms_evaluation_submissions s JOIN public.hrms_evaluations e ON e.id = s.evaluation_id WHERE e.employee_id IN (SELECT id FROM demo_emps));
  DELETE FROM public.hrms_evaluation_reopens WHERE evaluation_id IN (SELECT id FROM demo_evals);
  DELETE FROM public.hrms_evaluation_submissions WHERE evaluation_id IN (SELECT id FROM demo_evals);
  DELETE FROM public.hrms_evaluations WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_excused_days WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_absent_days WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_attendance_confirmations WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_performance_attendance WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_performance_imports WHERE source_ref LIKE 'demo-defense%' AND imported_by_id = 'demo-defense';
  DELETE FROM public.hrms_performance_audit WHERE actor_id = 'demo-defense';

  -- Mock Trainings (assignments, notices and events go with them). A Training Staff recommended in a real development need keeps the need and
  -- loses only the optional link to it.
  CREATE TEMP TABLE demo_trainings ON COMMIT DROP AS SELECT id FROM public.hrms_trainings WHERE created_by_name = 'Demo seed (defense)';
  UPDATE public.hrms_suggestions SET training_id = NULL WHERE training_id IN (SELECT id FROM demo_trainings);
  UPDATE public.hrms_development_needs SET training_id = NULL WHERE training_id IN (SELECT id FROM demo_trainings);
  DELETE FROM public.hrms_trainings WHERE id IN (SELECT id FROM demo_trainings);

  -- Mock POS sales, links and accounts, the import record and the demo Cashier weight set (items go with the set).
  DELETE FROM public.hrms_pos_sales_daily WHERE portal_user_id LIKE 'demo-defense-pos-%';
  DELETE FROM public.hrms_pos_account_links WHERE portal_user_id LIKE 'demo-defense-pos-%' AND linked_by_id = 'demo-defense';
  DELETE FROM public.hrms_pos_accounts WHERE portal_user_id LIKE 'demo-defense-pos-%';
  DELETE FROM public.hrms_pos_imports WHERE imported_by_id = 'demo-defense' AND imported_by_name = 'Demo seed (defense)'
    AND NOT EXISTS (SELECT 1 FROM public.hrms_pos_sales_daily d WHERE d.import_id = hrms_pos_imports.id);
  DELETE FROM public.hrms_weight_sets WHERE created_by_id = 'demo-defense' AND name = 'Demo defense: Cashier';

  -- Employee records.
  DELETE FROM public.hrms_account_requests WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_employee_documents WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_employee_emergency_contacts WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_employee_government_ids WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_employee_history WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_employee_audit WHERE employee_id IN (SELECT id FROM demo_emps);
  DELETE FROM public.hrms_employees WHERE id IN (SELECT id FROM demo_emps);

  -- Offers and applications.
  DELETE FROM public.hrms_offer_documents WHERE offer_id IN (SELECT id FROM demo_offers);
  DELETE FROM public.hrms_offer_emails WHERE offer_id IN (SELECT id FROM demo_offers);
  DELETE FROM public.hrms_offer_activity WHERE offer_id IN (SELECT id FROM demo_offers);
  DELETE FROM public.hrms_offers WHERE id IN (SELECT id FROM demo_offers);
  DELETE FROM public.hrms_application_notes WHERE application_id IN (SELECT id FROM demo_apps);
  DELETE FROM public.hrms_application_activity WHERE application_id IN (SELECT id FROM demo_apps);
  DELETE FROM public.hrms_application_interviews WHERE application_id IN (SELECT id FROM demo_apps);
  DELETE FROM public.hrms_application_stage_history WHERE application_id IN (SELECT id FROM demo_apps);
  DELETE FROM public.hrms_staff_notifications WHERE id IN (SELECT 'application.received:' || id FROM demo_apps) OR id LIKE 'job-posting.%:demo-defense-%';
  DELETE FROM public.hrms_manual_applications WHERE id IN (SELECT id FROM demo_apps);
  DELETE FROM public.job_postings WHERE id LIKE 'demo-defense-%' AND description = 'Synthetic posting for the demo data';

  IF submitted > 0 THEN
    ALTER TABLE public.hrms_evaluation_submissions ENABLE TRIGGER hrms_evaluation_submissions_final;
    ALTER TABLE public.hrms_evaluation_results ENABLE TRIGGER hrms_evaluation_results_final;
    ALTER TABLE public.hrms_evaluation_reopens ENABLE TRIGGER hrms_evaluation_reopens_final;
  END IF;
END
$demo$;
