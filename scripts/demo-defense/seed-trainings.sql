-- Mock Trainings for the manufacturing of Bren Raphael's ube products and their batches, with assignments, marked results and feedback for the demo
-- Employees. Run AFTER seed.sql (every batch you want assigned). One statement; remove.sql takes it all out again.
--   * Trainings: created_by_name 'Demo seed (defense)' (the real Trainings are never matched; their titles are not used here)
--   * assignments: assigned_by 'Demo seed (defense)', demo Employees only
-- Held Trainings have every result marked, so none counts as "Results not marked". Their dates are relative to today (Manila), so the data always
-- looks current, and those inside the current Evaluation period feed the Training completion KPI like real ones.
-- Nothing is sent. Upcoming Trainings are assigned too, and the scheduled reminder job would email "the day before" at the demo addresses (which
-- never receive mail), so each upcoming assignment gets a Reminder notice already marked Sent for the Training's date: the job skips those. They show
-- in the Training's notice log as sent reminders; that is the one place the demo data says something happened that did not.
DO $demo$
BEGIN
  PERFORM pg_advisory_xact_lock(730032);
  IF NOT EXISTS (SELECT 1 FROM public.hrms_employees WHERE hired_by_name = 'Demo seed (defense)') THEN
    RAISE EXCEPTION 'Run seed first: there are no demo Employees';
  END IF;
  IF EXISTS (SELECT 1 FROM public.hrms_trainings WHERE created_by_name = 'Demo seed (defense)') THEN
    RAISE EXCEPTION 'Demo Trainings are already present; run remove first';
  END IF;

  CREATE TEMP TABLE demo_ctx2 ON COMMIT DROP AS SELECT (now() AT TIME ZONE 'Asia/Manila')::date AS today;
  CREATE TEMP TABLE demo_tr ON COMMIT DROP AS
  SELECT * FROM (VALUES
    (1, -50, '08:00', '12:00', 'In person', 'Main Kitchen, Cainta', 'Rhea Villanueva - Production Supervisor',
      'Ube Halaya Production: Cooking, Stirring and Consistency Control',
      'How a batch of ube halaya is cooked from purple yam puree, coconut milk and sugar: kettle loading, stirring rhythm, heat control and judging the right thickness. Includes a supervised practice batch.',
      E'Follow the approved ube halaya recipe and batch size\nControl heat and stirring time to reach the target consistency\nRecognise scorching, graininess and under-cooking, and correct them\nRecord batch start and finish times accurately', 'prod', 80, 'held'),
    (2, -44, '09:00', '11:30', 'In person', 'Main Kitchen, Cainta', 'Dante Mercado - Quality Assurance Officer',
      'Receiving and Inspecting Purple Yam (Ube) Raw Materials',
      'How to receive purple yam, coconut milk, sugar and packaging from suppliers: checking condition, weight and delivery documents, and deciding to accept, hold or reject a delivery.',
      E'Inspect purple yam for rot, damage and correct colour\nVerify delivery weight, supplier lot and date against the receiving form\nAccept, hold or reject a delivery and record why\nStore received ingredients at the correct temperature', 'prod', 70, 'held'),
    (3, -38, '13:00', '16:00', 'In person', 'Main Kitchen, Cainta', 'Joy Navarro - Inventory and Batch Controller',
      'Batch Coding, Lot Tracking and Traceability for Ube Products',
      'Every ube batch gets a batch code that links its ingredients, cooking, packing and dispatch. This session practises coding, logging and tracing a batch forward and backward.',
      E'Assign a batch and lot code using the company format\nComplete the batch record at every step\nTrace a finished jar back to its ingredient lots\nExplain why traceability matters in a recall', 'prodadmin', 75, 'held'),
    (4, -31, '10:00', '12:00', 'Online', 'https://meet.example.test/demo-defense-food-safety', 'Dante Mercado - Quality Assurance Officer',
      'Food Safety and GMP in the Ube Production Area',
      'Good manufacturing practice for the ube production area: personal hygiene, cross-contamination, allergen awareness, pest control and what to do when something goes wrong.',
      E'Follow hygiene rules before and during production\nPrevent cross-contamination between raw and finished products\nReport a food safety concern right away\nKeep the production area clean and organised', 'all', 55, 'held'),
    (5, -24, '14:00', '16:30', 'In person', 'Cainta branch', 'Joy Navarro - Inventory and Batch Controller',
      'Ube Product Packaging, Sealing and Labeling Standards',
      'Filling, sealing and labeling jars and packs of ube halaya and ube jam: fill weight, seal checks, batch label content and best-before dates.',
      E'Fill to the correct net weight and check the seal\nPrint and apply the batch label with the right dates\nSpot mislabeled or leaking packs and set them aside\nPack finished goods for dispatch without damage', 'opsretail', 65, 'held'),
    (6, -17, '10:00', '12:00', 'Online', 'https://meet.example.test/demo-defense-batch-quality', 'Dante Mercado - Quality Assurance Officer',
      'Batch Sampling, Quality Checks and Shelf-Life Monitoring',
      'How a sample is taken from each ube batch and checked for colour, taste, texture and moisture, and how retained samples are kept to monitor shelf life.',
      E'Take and label a representative batch sample\nScore colour, taste and texture against the standard\nRecord results and decide to release or hold the batch\nStore retained samples and check them on schedule', 'prod', 70, 'held'),
    (7, -12, '09:00', '12:00', 'In person', 'Main Kitchen, Cainta', 'Rhea Villanueva - Production Supervisor',
      'Ube Pastry and Cake Batch Preparation Basics',
      'Preparing ube cake and pastry batter and filling in batches: scaling, mixing order, resting and baking records.',
      E'Scale ube cake and pastry ingredients accurately\nMix and rest batter in the right order\nRecord oven time and temperature for the batch', 'prod', 60, 'cancelled'),
    (8, -9, '07:00', '09:00', 'In person', 'Main Kitchen, Cainta', 'Rhea Villanueva - Production Supervisor',
      'Sanitation and Equipment Cleaning Between Ube Batches',
      'Cleaning and sanitising kettles, mixers, utensils and work surfaces between ube batches so one batch never carries over into the next.',
      E'Clean and sanitise equipment in the correct sequence\nUse cleaning chemicals at the right strength and rinse fully\nComplete the cleaning log before the next batch starts', 'prod', 80, 'held'),
    (9, -3, '13:00', '15:30', 'In person', 'Cainta branch', 'Joy Navarro - Inventory and Batch Controller',
      'FIFO Storage, Cold Chain and Dispatch of Finished Ube Products',
      'Storing finished ube products first-in, first-out, keeping the cold chain, and dispatching the right batches to branches in the right order.',
      E'Rotate stock first-in, first-out using the batch code\nKeep products at the required storage temperature\nPick and dispatch the oldest eligible batch first\nRecord what leaves the storeroom and where it goes', 'opsretail', 60, 'held'),
    (10, 2, '09:00', '12:00', 'In person', 'Main Kitchen, Cainta', 'Dante Mercado - Quality Assurance Officer',
      'Handling Batch Deviations, Holds and Product Recall Drills',
      'What to do when a batch is off-spec: stopping it, tagging it on hold, recording the deviation, informing the supervisor and taking part in a mock recall of a finished ube batch.',
      E'Stop and tag a deviating batch on hold\nRecord the deviation and who was told\nIsolate affected stock and trace where it went\nTake part in a mock recall drill', 'prod', 70, 'upcoming'),
    (11, 5, '13:00', '15:00', 'In person', 'Main Kitchen, Cainta', 'Rhea Villanueva - Production Supervisor',
      'Ube Quality Standards: Taste, Color and Texture Evaluation',
      'Calibrating how the team judges ube halaya and jam: reference samples, colour charts and a blind tasting against the standard.',
      E'Describe the standard colour, taste and texture of each ube product\nCompare a batch against the reference sample\nAgree when a batch passes and when it is held', 'prod', 60, 'upcoming'),
    (12, 9, '09:00', '12:00', 'In person', 'Main Kitchen, Cainta', 'Rhea Villanueva - Production Supervisor',
      'Ube Production Orientation for New Hires',
      'A first look at how Bren Raphael makes its ube products from receiving to dispatch, the batch record, hygiene rules and who to ask for help.',
      E'Describe the steps from ingredient receiving to dispatch\nFollow hygiene and safety rules from day one\nKnow where batch records are kept and how to fill them', 'onboarding', 90, 'upcoming')
  ) AS v(k, off, st, en, mode, loc, trainer, title, descr, objs, who, pct, kind);

  INSERT INTO public.hrms_trainings (title, trainer, description, objectives, training_date, start_time, end_time, mode, location, cancelled_at, cancel_reason, created_by_name, created_at, updated_at)
  SELECT t.title, t.trainer, t.descr, t.objs, c.today + t.off, t.st::time, t.en::time, t.mode, t.loc,
    CASE WHEN t.kind = 'cancelled' THEN now() - interval '13 days' END,
    CASE WHEN t.kind = 'cancelled' THEN 'Trainer unavailable. It will be moved to the new year.' END,
    'Demo seed (defense)', least(now() - interval '1 minute', ((c.today + t.off - 14)::timestamp AT TIME ZONE 'Asia/Manila')), least(now() - interval '1 minute', ((c.today + t.off - 14)::timestamp AT TIME ZONE 'Asia/Manila'))
  FROM demo_tr t CROSS JOIN demo_ctx2 c ORDER BY t.k;

  CREATE TEMP TABLE demo_tr_ids ON COMMIT DROP AS
  SELECT t.k, x.id, x.training_date, t.kind, t.who, t.pct
  FROM demo_tr t CROSS JOIN demo_ctx2 c JOIN public.hrms_trainings x ON x.created_by_name = 'Demo seed (defense)' AND x.title = t.title;

  CREATE TEMP TABLE demo_asg ON COMMIT DROP AS
  SELECT i.id AS training_id, i.k, i.training_date, i.kind, e.id AS employee_id, e.email, e.employee_number,
    abs(hashtext(e.employee_number || ':' || i.k || ':s')) % 100 AS roll, abs(hashtext(e.employee_number || ':' || i.k || ':f')) % 100 AS froll
  FROM demo_tr_ids i
  JOIN public.hrms_employees e ON e.hired_by_name = 'Demo seed (defense)'
    AND abs(hashtext(e.employee_number || ':' || i.k)) % 100 < i.pct
    AND CASE i.who
      WHEN 'prod' THEN e.department IN ('Kitchen', 'Operations')
      WHEN 'prodadmin' THEN e.department IN ('Kitchen', 'Operations', 'Admin')
      WHEN 'opsretail' THEN e.department IN ('Operations', 'Retail')
      WHEN 'onboarding' THEN e.status = 'Onboarding'
      ELSE true END
    AND (CASE WHEN i.who = 'onboarding' THEN true ELSE e.status <> 'Onboarding' AND e.start_date <= i.training_date END);

  INSERT INTO public.hrms_training_assignments
    (training_id, employee_id, status, completed_on, assigned_at, assigned_by, feedback_rating, feedback_comments, feedback_recorded_at, feedback_recorded_by)
  SELECT a.training_id, a.employee_id,
    CASE WHEN a.kind = 'cancelled' THEN 'Cancelled' WHEN a.kind = 'upcoming' THEN 'Assigned'
         WHEN a.roll < 84 THEN 'Completed' WHEN a.roll < 94 THEN 'Did not attend' ELSE 'Cancelled' END,
    CASE WHEN a.kind = 'held' AND a.roll < 84 THEN a.training_date END,
    least(now() - interval '1 minute', ((a.training_date - 10)::timestamp + interval '9 hours') AT TIME ZONE 'Asia/Manila'), 'Demo seed (defense)',
    CASE WHEN a.kind = 'held' AND a.roll < 84 AND a.froll < 70 THEN 3 + a.froll % 3 END,
    CASE WHEN a.kind = 'held' AND a.roll < 84 AND a.froll < 70
      THEN (ARRAY['Clear and easy to follow.','The practice batch helped a lot.','Would like more hands-on time.','Good tips for keeping batches consistent.','Useful for my daily work.'])[1 + a.froll % 5] ELSE '' END,
    CASE WHEN a.kind = 'held' AND a.roll < 84 AND a.froll < 70 THEN least(now() - interval '1 minute', ((a.training_date + 1)::timestamp + interval '10 hours') AT TIME ZONE 'Asia/Manila') END,
    CASE WHEN a.kind = 'held' AND a.roll < 84 AND a.froll < 70 THEN 'demo-defense' END
  FROM demo_asg a;

  -- The reminder job would queue a Reminder for these on the day before at 8 AM; a Sent one for the Training's date makes it skip them.
  INSERT INTO public.hrms_training_notices (training_id, employee_id, kind, state, email, payload, attempts, sent_at, last_attempt_at, created_at, automatic_for)
  SELECT a.training_id, a.employee_id, 'Reminder', 'Sent', a.email, '{}'::jsonb, 1, now(), now(), now(), a.training_date
  FROM demo_asg a WHERE a.kind = 'upcoming';

  INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
  SELECT 'demo-defense', 'Demo seed (defense)', 'demo-seeded-trainings', 'demo', 'defense',
    jsonb_build_object('trainings', (SELECT count(*) FROM demo_tr_ids), 'assignments', (SELECT count(*) FROM demo_asg));
END
$demo$;
