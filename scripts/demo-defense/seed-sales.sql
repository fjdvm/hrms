-- Mock POS sales for the demo cashiers, so the Top sales card has something to rank. Run AFTER seed.sql. One statement.
-- It writes: one Cashier weight set that weighs sales (without one nobody counts as a cashier and Top sales stays empty), a POS account and an
-- active link for each demo Cashier, one import record, and a day of sales for each day that cashier was present.
-- Everything is marked so remove.sql takes it out again: weight set created_by_id 'demo-defense' (name 'Demo defense: Cashier'), accounts
-- 'demo-defense-pos-NNN', the import imported_by_id 'demo-defense'. It reuses the existing POS branches and changes none of them.
-- It refuses to run if a Cashier weight set that is not the demo's already exists, so HR's own configuration is never overwritten.
-- It can be run again after more demo Employees are seeded: the weight set is added once, and sales only for demo Cashiers with no POS link yet.
-- While it is in place the Cashier set applies to every Cashier, real ones included. With no sales target set, sales is "not applicable"
-- and scoring is unchanged in effect; remove.sql deletes the set.
DO $demo$
DECLARE
  imported integer;
BEGIN
  PERFORM pg_advisory_xact_lock(730032);
  IF NOT EXISTS (SELECT 1 FROM public.hrms_employees WHERE hired_by_name = 'Demo seed (defense)') THEN
    RAISE EXCEPTION 'Run seed first: there are no demo Employees';
  END IF;
  IF EXISTS (SELECT 1 FROM public.hrms_weight_sets WHERE position_key = 'cashier' AND created_by_id <> 'demo-defense') THEN
    RAISE EXCEPTION 'A weight set for Cashier already exists; it is not touched. Nothing was seeded.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.hrms_kpis WHERE id = 'sales') THEN
    RAISE EXCEPTION 'The sales KPI does not exist';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.hrms_weight_sets WHERE position_key = 'cashier') THEN
    WITH s AS (
      INSERT INTO public.hrms_weight_sets (name, is_default, position, position_key, attendance_rate, punctuality, full_shift, training_completion, evaluator_rating,
        created_by_id, created_by_name, updated_by_id, updated_by_name)
      VALUES ('Demo defense: Cashier', false, 'Cashier', 'cashier', 28, 22, 17, 17, 16, 'demo-defense', 'Demo seed (defense)', 'demo-defense', 'Demo seed (defense)')
      RETURNING id)
    INSERT INTO public.hrms_weight_set_items (set_id, kpi_id, weight)
    SELECT s.id, v.k, v.w FROM s, (VALUES ('attendanceRate', 25), ('punctuality', 20), ('fullShift', 15), ('trainingCompletion', 15), ('evaluatorRating', 15), ('sales', 10)) AS v(k, w);
  END IF;

  CREATE TEMP TABLE demo_cash ON COMMIT DROP AS
  SELECT e.id AS employee_id, substr(e.employee_number, 6)::int AS n, 'demo-defense-pos-' || substr(e.employee_number, 6) AS account,
    (ARRAY[1, 5, 8])[1 + abs(hashtext(e.employee_number)) % 3] AS location,
    60 + abs(hashtext(e.employee_number || 'skill')) % 90 AS ticket, e.start_date
  FROM public.hrms_employees e
  WHERE e.hired_by_name = 'Demo seed (defense)' AND e.position = 'Cashier' AND e.status <> 'Onboarding'
    AND NOT EXISTS (SELECT 1 FROM public.hrms_pos_account_links l WHERE l.employee_id = e.id AND l.unlinked_at IS NULL);
  IF NOT EXISTS (SELECT 1 FROM demo_cash) THEN
    RAISE EXCEPTION 'There are no demo Cashiers without POS sales. Nothing was seeded.';
  END IF;

  INSERT INTO public.hrms_pos_accounts (portal_user_id, staff_number) SELECT account, 9000 + n FROM demo_cash;
  INSERT INTO public.hrms_pos_account_links (portal_user_id, employee_id, linked_by_id, linked_by_name)
  SELECT account, employee_id, 'demo-defense', 'Demo seed (defense)' FROM demo_cash;

  INSERT INTO public.hrms_pos_imports (range_from, range_to, days, orders, net_sales, unlinked_accounts, imported_by_id, imported_by_name)
  VALUES (coalesce((SELECT value::date FROM public.hrms_performance_settings WHERE key = 'pos_go_live_date'), date '2026-11-01'),
    (now() AT TIME ZONE 'Asia/Manila')::date - 1, 0, 0, 0, 0, 'demo-defense', 'Demo seed (defense)')
  RETURNING id INTO imported;

  INSERT INTO public.hrms_pos_sales_daily (portal_user_id, location_id, business_date, orders, gross_sales, refund_amount, net_sales, import_id)
  SELECT c.account, c.location, a.date, x.orders, x.gross, x.refund, x.gross - x.refund, imported
  FROM demo_cash c
  JOIN public.hrms_performance_attendance a ON a.employee_id = c.employee_id AND a.time_out IS NOT NULL
  CROSS JOIN LATERAL (SELECT abs(hashtext(c.n::text || ':' || a.date::text)) AS h) k
  CROSS JOIN LATERAL (SELECT 10 + k.h % 35 AS orders,
      round(((10 + k.h % 35) * (c.ticket + k.h % 40) + k.h % 200)::numeric, 2) AS gross,
      CASE WHEN k.h % 17 = 0 THEN round((k.h % 150)::numeric, 2) ELSE 0 END AS refund) x
  WHERE a.date >= (SELECT range_from FROM public.hrms_pos_imports WHERE id = imported)
    AND a.date <= (SELECT range_to FROM public.hrms_pos_imports WHERE id = imported)
    AND x.gross >= x.refund;

  UPDATE public.hrms_pos_imports i SET days = t.days, orders = t.orders, net_sales = t.net
  FROM (SELECT count(DISTINCT business_date)::int AS days, coalesce(sum(orders), 0)::int AS orders, coalesce(sum(net_sales), 0) AS net
        FROM public.hrms_pos_sales_daily WHERE import_id = imported) t
  WHERE i.id = imported;

  INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
  SELECT 'demo-defense', 'Demo seed (defense)', 'demo-seeded-sales', 'demo', 'defense',
    jsonb_build_object('cashiers', (SELECT count(*) FROM demo_cash), 'salesRows', (SELECT count(*) FROM public.hrms_pos_sales_daily WHERE import_id = imported));
END
$demo$;
