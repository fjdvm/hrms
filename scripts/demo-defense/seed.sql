-- Demo data for the mock defense: 30 applicants in the pipeline, 50 hired Employees and 20 Employees onboarding, each with their own
-- timeline from application to interview to offer to hire, plus attendance and ratings for the current Evaluation period.
--
-- One statement, so it runs as a unit through scripts/demo-defense.mjs, a test, or any SQL client. NOT a migration: it never runs by itself.
-- Everything it writes is marked so scripts/demo-defense/remove.sql can find it again and nothing else:
--   * applications: added_by_name 'Demo seed (defense)' and email 'demo-defense-NNN@example.test' (example.test never receives mail)
--   * job postings: id 'demo-defense-*' (closed, so Careers never lists them)
--   * employees: the same email, number 'DEMO-NNN', hired_by_name 'Demo seed (defense)'
--   * attendance import: source_ref 'demo-defense'; ratings: rated_by_id 'demo-defense'; audit entry: actor_id 'demo-defense'
-- It writes only HRMS-owned rows (plus its own closed job postings), sends nothing, creates no Portal account, stores no file id (file names
-- only) and no government ID, and marks the staff notifications that its inserts queue as already delivered so nobody is notified.
-- Dates are relative to today (Manila), so the data always looks current. The generator has no randomness: the same day gives the same data.
DO $demo$
DECLARE
  -- Batch 0 (the default) is people 1-100. Setting demo.batch to 1 seeds people 101-200 with the same mix (30 applicants, 50 hired, 20 onboarding),
  -- 2 seeds 201-300, and so on. Each person's number is their identity in every marker, so batches never collide and remove.sql takes them all.
  base integer := coalesce(nullif(current_setting('demo.batch', true), ''), '0')::integer * 100;
  import_ref text;
BEGIN
  PERFORM pg_advisory_xact_lock(730032);
  IF base < 0 OR base > 900 THEN RAISE EXCEPTION 'demo.batch must be 0 to 9'; END IF;
  IF EXISTS (SELECT 1 FROM public.hrms_manual_applications WHERE email = 'demo-defense-' || lpad((base + 1)::text, 3, '0') || '@example.test') THEN
    RAISE EXCEPTION 'Demo defense data is already present for this batch; run remove first';
  END IF;
  import_ref := CASE WHEN base = 0 THEN 'demo-defense' ELSE 'demo-defense-' || (base / 100) END;

  CREATE OR REPLACE FUNCTION pg_temp.demo_r(n integer, salt text, m integer) RETURNS integer LANGUAGE sql IMMUTABLE
    AS $f$ SELECT abs(hashtext(n::text || ':' || salt)) % m $f$;
  -- A working-hours time on a date, in Manila time; demo_ts never returns a moment that has not happened yet.
  CREATE OR REPLACE FUNCTION pg_temp.demo_raw(d date, n integer, salt text) RETURNS timestamptz LANGUAGE sql IMMUTABLE
    AS $f$ SELECT (d::timestamp + (8 + pg_temp.demo_r(n, salt, 9)) * interval '1 hour' + pg_temp.demo_r(n, salt || 'm', 60) * interval '1 minute') AT TIME ZONE 'Asia/Manila' $f$;
  CREATE OR REPLACE FUNCTION pg_temp.demo_ts(d date, n integer, salt text) RETURNS timestamptz LANGUAGE sql STABLE
    AS $f$ SELECT least(pg_temp.demo_raw(d, n, salt), now() - interval '1 minute') $f$;

  CREATE TEMP TABLE demo_ctx ON COMMIT DROP AS SELECT (now() AT TIME ZONE 'Asia/Manila')::date AS today;

  -- One row per person: who they are and every date on their way from application to hire. Pipeline people (1-30) stop at their stage,
  -- hired people (31-80) started 10 to 550 days ago, onboarding people (81-100) start tomorrow or up to 6 weeks ahead.
  CREATE TEMP TABLE demo_people ON COMMIT DROP AS
  WITH b AS (
    SELECT base + r AS n, r, c.today,
      CASE WHEN r <= 30 THEN 'applicant' WHEN r <= 80 THEN 'hired' ELSE 'onboarding' END AS cohort,
      CASE WHEN r <= 6 THEN 'New' WHEN r <= 13 THEN 'Screening' WHEN r <= 21 THEN 'Interview' WHEN r <= 26 THEN 'Offer'
           WHEN r <= 30 THEN 'Rejected' ELSE 'Hired' END AS stage,
      1 + ((base + r) * 7) % 40 AS fi, 1 + ((base + r) * 11 + 3) % 37 AS li, 1 + ((base + r) * 5 + 1) % 37 AS mi,
      1 + pg_temp.demo_r(base + r, 'g1', 4) AS g_scr, 2 + pg_temp.demo_r(base + r, 'g2', 10) AS g_int, 1 + pg_temp.demo_r(base + r, 'g3', 8) AS g_off,
      1 + pg_temp.demo_r(base + r, 'g4', 3) AS g_sent, 1 + pg_temp.demo_r(base + r, 'g5', 4) AS g_reply, 14 + pg_temp.demo_r(base + r, 'g6', 31) AS g_start
    FROM generate_series(1, 100) r CROSS JOIN demo_ctx c
  ), s AS (
    SELECT b.*,
      CASE WHEN r BETWEEN 31 AND 80 THEN today - (10 + (r - 31) * 11 + pg_temp.demo_r(n, 's', 9))
           WHEN r > 80 THEN today + (1 + (r - 81) * 2 + pg_temp.demo_r(n, 's', 3)) END AS start_d
    FROM b
  ), t AS (
    SELECT s.*,
      -- Onboarding people accepted early enough that their reply is already in the past.
      CASE WHEN r > 80 THEN greatest(g_start, (start_d - today) + 1 + pg_temp.demo_r(n, 'x', 3)) ELSE g_start END AS gs
    FROM s
  ), d AS (
    SELECT t.*,
      start_d - gs AS reply_d,
      start_d - gs - g_reply AS sent_back_d
    FROM t
  ), e AS (
    SELECT d.*,
      CASE WHEN cohort <> 'applicant' THEN sent_back_d - g_sent
           WHEN stage = 'Offer' THEN today - pg_temp.demo_r(n, 'a', 6)
           WHEN stage = 'Rejected' THEN today - (1 + pg_temp.demo_r(n, 'a', 15)) END AS decision_d
    FROM d
  ), f AS (
    SELECT e.*,
      CASE WHEN cohort <> 'applicant' OR stage = 'Offer' OR (stage = 'Rejected' AND n % 2 = 0) THEN decision_d - g_off
           WHEN stage = 'Interview' AND r BETWEEN 14 AND 17 THEN today + 1 + pg_temp.demo_r(n, 'f', 6)
           WHEN stage = 'Interview' THEN today - (1 + pg_temp.demo_r(n, 'a', 5)) END AS interview_d
    FROM e
  ), h AS (
    SELECT f.*,
      CASE WHEN interview_d IS NOT NULL THEN least(interview_d - g_int, today - 1)
           WHEN stage = 'Rejected' THEN decision_d - (1 + pg_temp.demo_r(n, 'r', 3))
           WHEN stage = 'Screening' THEN today - (g_scr + pg_temp.demo_r(n, 'a', 6)) + g_scr END AS screening_d
    FROM f
  )
  SELECT h.n, h.today, cohort, stage, start_d, reply_d, decision_d, interview_d, screening_d, g_scr, g_sent, g_reply,
    CASE WHEN screening_d IS NOT NULL THEN screening_d - g_scr ELSE today - pg_temp.demo_r(n, 'a', 7) END AS applied_d,
    CASE WHEN cohort <> 'applicant' THEN sent_back_d WHEN stage = 'Offer' AND r >= 24 THEN least(decision_d + g_sent, today) END AS sent_d,
    CASE WHEN cohort <> 'applicant' THEN least(reply_d + 1 + pg_temp.demo_r(n, 'hd', 3), start_d - 1, today) END AS hired_d,
    (ARRAY['Maria','Ana','Liza','Mia','Jasmine','Angela','Kristine','Bea','Carla','Diane','Erika','Fatima','Gina','Hannah','Irene','Joy','Karen','Lorna','Marites','Nina',
           'Jose','Paolo','Carlo','Miguel','Rafael','Daniel','Eduardo','Francis','Gabriel','Henry','Ian','Jerome','Kevin','Luis','Mark','Noel','Oscar','Patrick','Ramon','Victor'])[fi] AS first_name,
    CASE WHEN pg_temp.demo_r(n, 'mid', 10) < 7 THEN (ARRAY['Santos','Reyes','Cruz','Bautista','Ocampo','Garcia','Mendoza','Torres','Tomas','Andrada','Castillo','Flores','Villanueva',
      'Ramos','Aquino','Navarro','Mercado','Delos Santos','Pascual','Domingo','Salazar','Soriano','Valdez','Dizon','Marquez','Lim','Tan','Gonzales','Rivera','Santiago','Manalo',
      'Del Rosario','De Leon','Enriquez','Fernandez','Guevarra','Hernandez'])[mi] END AS middle_name,
    (ARRAY['Santos','Reyes','Cruz','Bautista','Ocampo','Garcia','Mendoza','Torres','Tomas','Andrada','Castillo','Flores','Villanueva',
      'Ramos','Aquino','Navarro','Mercado','Delos Santos','Pascual','Domingo','Salazar','Soriano','Valdez','Dizon','Marquez','Lim','Tan','Gonzales','Rivera','Santiago','Manalo',
      'Del Rosario','De Leon','Enriquez','Fernandez','Guevarra','Hernandez'])[li] AS last_name,
    fi <= 20 AS female,
    'demo-defense-' || lpad(h.n::text, 3, '0') || '@example.test' AS email,
    pg_temp.demo_r(h.n, 'job', 6) AS job,
    pg_temp.demo_r(h.n, 'pat', 4) AS pat,
    pg_temp.demo_r(h.n, 'prob', 3) AS prob
  FROM h;

  -- Pick the job, shift pattern, pay and probation once per person.
  ALTER TABLE demo_people
    ADD COLUMN position text, ADD COLUMN department text, ADD COLUMN branch text, ADD COLUMN salary integer, ADD COLUMN probation text,
    ADD COLUMN shift_start time, ADD COLUMN shift_end time, ADD COLUMN working_days smallint[], ADD COLUMN schedule text, ADD COLUMN reports_to text;
  UPDATE demo_people SET
    position = (ARRAY['Cashier','Sales Associate','Kitchen Staff','Packaging and Fulfillment Associate','Customer Care Associate','Production Assistant'])[job + 1],
    department = (ARRAY['Retail','Retail','Kitchen','Operations','Admin','Kitchen'])[job + 1],
    branch = (ARRAY['Cainta branch','Antipolo Store Branch','Main Kitchen','Cainta branch','Cainta branch','Main Kitchen'])[job + 1],
    salary = 15000 + 500 * pg_temp.demo_r(n, 'pay', 27),
    probation = (ARRAY['6 months','3 months','6 months'])[prob + 1],
    reports_to = (ARRAY['Rhea Villanueva','Dante Mercado','Joy Navarro'])[1 + pg_temp.demo_r(n, 'rep', 3)];
  UPDATE demo_people SET shift_start = v.s, shift_end = v.e, working_days = v.d, schedule = v.t
  FROM (VALUES (0, '06:00'::time, '14:00'::time, ARRAY[1,2,3,4,5,6]::smallint[], 'Mon-Sat, 6 AM-2 PM'),
               (1, '08:00'::time, '17:00'::time, ARRAY[1,2,3,4,5]::smallint[], 'Mon-Fri, 8 AM-5 PM'),
               (2, '14:00'::time, '22:00'::time, ARRAY[2,3,4,5,6,7]::smallint[], 'Tue-Sun, 2 PM-10 PM'),
               (3, '09:00'::time, '18:00'::time, ARRAY[1,2,3,4,5,6]::smallint[], 'Mon-Sat, 9 AM-6 PM')) AS v(pat, s, e, d, t)
  WHERE demo_people.pat = v.pat;

  -- Closed job postings of their own, so Careers never shows them and the real postings keep their real applicants.
  INSERT INTO public.job_postings (id, title, department, description, requirements, employment_type, location, required_documents, screening_criteria, status)
  SELECT 'demo-defense-' || lower(regexp_replace(p, '[^A-Za-z]+', '-', 'g')), p, d, 'Synthetic posting for the demo data', '', 'Full time', l, '[]', '[]', 'closed'
  FROM unnest(ARRAY['Cashier','Sales Associate','Kitchen Staff','Packaging and Fulfillment Associate','Customer Care Associate','Production Assistant'],
              ARRAY['Retail','Retail','Kitchen','Operations','Admin','Kitchen'],
              ARRAY['Cainta branch','Antipolo Store Branch','Main Kitchen','Cainta branch','Cainta branch','Main Kitchen']) AS u(p, d, l)
  ON CONFLICT (id) DO NOTHING;

  -- Applications. The insert queues a "New application" staff notification for each; they are marked delivered below.
  INSERT INTO public.hrms_manual_applications
    (full_name, email, mobile, address, job_posting_id, expected_salary, available_from, added_by_name, applied_at, status, updated_at, source, referred_by)
  SELECT first_name || ' ' || last_name, email, '09' || lpad((100000000 + (n::bigint * 7919) % 899999999)::text, 9, '0'),
    'Barangay ' || (ARRAY['San Isidro','Sto. Domingo','Santa Rosa','San Juan','Dela Paz'])[1 + n % 5] || ', ' || (ARRAY['Cainta','Antipolo','Taytay'])[1 + n % 3] || ', Rizal',
    'demo-defense-' || lower(regexp_replace(demo_people.position, '[^A-Za-z]+', '-', 'g')), salary + 1000, coalesce(start_d, applied_d + 30), 'Demo seed (defense)',
    pg_temp.demo_ts(applied_d, n, 'ap'), stage,
    greatest(pg_temp.demo_ts(applied_d, n, 'ap'), pg_temp.demo_ts(coalesce(hired_d, decision_d, least(interview_d, today - 1), screening_d, applied_d), n, 'up')),
    (ARRAY['Facebook','JobStreet','Walk-in','Referral'])[1 + pg_temp.demo_r(n, 'src', 4)],
    CASE WHEN pg_temp.demo_r(n, 'src', 4) = 3 THEN (ARRAY['Rhea Villanueva','Dante Mercado','Joy Navarro'])[1 + n % 3] END
  FROM demo_people ORDER BY n;

  CREATE TEMP TABLE demo_apps ON COMMIT DROP AS
  SELECT p.n, m.id AS app_id FROM demo_people p JOIN public.hrms_manual_applications m ON m.email = p.email AND m.added_by_name = 'Demo seed (defense)';

  -- Stage history and the activity timeline.
  CREATE TEMP TABLE demo_stages ON COMMIT DROP AS
  SELECT p.n, a.app_id, s.stage, s.prev, s.at
  FROM demo_people p JOIN demo_apps a USING (n)
  CROSS JOIN LATERAL (VALUES
    ('Screening', 'New', CASE WHEN p.screening_d IS NOT NULL THEN pg_temp.demo_ts(p.screening_d, p.n, 'sc') END),
    ('Interview', 'Screening', CASE WHEN p.interview_d IS NOT NULL THEN pg_temp.demo_ts(greatest(p.screening_d, least(p.screening_d + 1 + (p.interview_d - p.screening_d) / 2, p.today - 1)), p.n, 'iv') END),
    ('Offer', 'Interview', CASE WHEN p.stage IN ('Offer', 'Hired') THEN pg_temp.demo_ts(p.decision_d, p.n, 'of') END),
    ('Hired', 'Offer', CASE WHEN p.stage = 'Hired' THEN pg_temp.demo_ts(p.hired_d, p.n, 'hi') END),
    ('Rejected', CASE WHEN p.interview_d IS NOT NULL THEN 'Interview' ELSE 'Screening' END, CASE WHEN p.stage = 'Rejected' THEN pg_temp.demo_ts(p.decision_d, p.n, 'rj') END)
  ) AS s(stage, prev, at) WHERE s.at IS NOT NULL;
  INSERT INTO public.hrms_application_stage_history (application_id, stage, reached_at) SELECT app_id, stage, at FROM demo_stages;
  INSERT INTO public.hrms_application_activity (application_id, from_stage, to_stage, actor_name, reason, occurred_at)
  SELECT app_id, prev, stage, 'Demo HR', CASE WHEN stage = 'Rejected' THEN 'Not a fit for the role right now' END, at FROM demo_stages;

  -- One Interview each for everyone who reached that step; results recorded where the decision came after it.
  INSERT INTO public.hrms_application_interviews
    (application_id, starts_at, ends_at, type, interviewer_name, location, score, result, interviewer_id, meeting_link, province, city, address, private_notes)
  SELECT a.app_id, pg_temp.demo_raw(p.interview_d, p.n, 'iw'), pg_temp.demo_raw(p.interview_d, p.n, 'iw') + interval '45 minutes',
    CASE WHEN p.n % 3 = 0 THEN 'Online' ELSE 'In person' END, (ARRAY['Rhea Villanueva','Dante Mercado','Joy Navarro'])[1 + p.n % 3],
    CASE WHEN p.n % 3 = 0 THEN 'Online' ELSE p.branch END,
    r.score, r.result, NULL,
    CASE WHEN p.n % 3 = 0 THEN 'https://meet.example.test/demo-defense-' || p.n END,
    CASE WHEN p.n % 3 <> 0 THEN 'Rizal' END, CASE WHEN p.n % 3 <> 0 THEN 'Cainta' END, CASE WHEN p.n % 3 <> 0 THEN p.branch || ' office' END,
    CASE WHEN r.result IS NOT NULL THEN 'Demo interview note' END
  FROM demo_people p JOIN demo_apps a USING (n)
  CROSS JOIN LATERAL (SELECT
    CASE WHEN p.stage IN ('Offer', 'Hired') THEN 'Passed' WHEN p.stage = 'Rejected' AND p.interview_d IS NOT NULL THEN 'Not passed' END AS result,
    CASE WHEN p.stage IN ('Offer', 'Hired') THEN 3 + pg_temp.demo_r(p.n, 'sco', 3) WHEN p.stage = 'Rejected' AND p.interview_d IS NOT NULL THEN 1 + pg_temp.demo_r(p.n, 'sco', 2) END AS score) r
  WHERE p.interview_d IS NOT NULL;

  INSERT INTO public.hrms_application_notes (application_id, text, author_name, created_at)
  SELECT a.app_id, (ARRAY['Phoned and confirmed availability.','Strong customer-service background.','Asked about the shift schedule.','Referred by a current employee.'])[1 + p.n % 4],
    'Demo HR', pg_temp.demo_ts(coalesce(p.screening_d, p.applied_d), p.n, 'nt')
  FROM demo_people p JOIN demo_apps a USING (n) WHERE p.n % 3 = 0;

  -- Offers: a draft or sent one for the pipeline's Offer stage, an accepted one for everyone hired or onboarding.
  INSERT INTO public.hrms_offers
    (application_id, status, monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, sent_at, reply_by, created_by_name,
     created_at, updated_at, replied_at, work_days, shift_start, shift_end)
  SELECT a.app_id, CASE WHEN p.cohort <> 'applicant' THEN 'Accepted' WHEN p.sent_d IS NULL THEN 'Draft' ELSE 'Sent' END,
    p.salary, coalesce(p.start_d, p.today + 21 + p.n % 10), 'Full-time', p.schedule, p.probation, p.reports_to, p.branch,
    CASE WHEN p.sent_d IS NOT NULL THEN pg_temp.demo_ts(p.sent_d, p.n, 'sn') END,
    CASE WHEN p.sent_d IS NOT NULL THEN p.sent_d + 7 END,
    'Demo seed (defense)', pg_temp.demo_ts(p.decision_d, p.n, 'of'), pg_temp.demo_ts(coalesce(p.sent_d, p.decision_d), p.n, 'sn'),
    CASE WHEN p.cohort <> 'applicant' THEN pg_temp.demo_ts(p.reply_d, p.n, 'rp') END,
    p.working_days, p.shift_start, p.shift_end
  FROM demo_people p JOIN demo_apps a USING (n) WHERE p.cohort <> 'applicant' OR p.stage = 'Offer';

  CREATE TEMP TABLE demo_offers ON COMMIT DROP AS
  SELECT a.n, o.id AS offer_id FROM demo_apps a JOIN public.hrms_offers o ON o.application_id = a.app_id;

  INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, occurred_at)
  SELECT o.offer_id, k.kind, 'Demo HR', k.at
  FROM demo_people p JOIN demo_offers o USING (n)
  CROSS JOIN LATERAL (VALUES
    ('sent', CASE WHEN p.sent_d IS NOT NULL THEN pg_temp.demo_ts(p.sent_d, p.n, 'sn') END),
    ('accepted', CASE WHEN p.cohort <> 'applicant' THEN pg_temp.demo_ts(p.reply_d, p.n, 'rp') END),
    ('hired', CASE WHEN p.cohort <> 'applicant' THEN pg_temp.demo_ts(p.hired_d, p.n, 'hi') END)
  ) AS k(kind, at) WHERE k.at IS NOT NULL;

  -- The seven pre-employment documents: file names only, never a gateway file id, so nothing pretends to be viewable.
  CREATE TEMP TABLE demo_doc_types ON COMMIT DROP AS SELECT t, i FROM unnest(ARRAY['resume','valid-id','nbi','health','sss','philhealth','pagibig']) WITH ORDINALITY AS u(t, i);
  INSERT INTO public.hrms_offer_documents (offer_id, document_type, status, due_date, requested_at, requested_by_name, file_name, submitted_at)
  SELECT o.offer_id, t.t,
    CASE WHEN p.cohort = 'onboarding' AND (p.n + t.i) % 11 = 0 THEN 'Requested' ELSE 'Submitted' END,
    p.start_d, pg_temp.demo_ts(p.reply_d, p.n, 'rp'), 'Demo HR',
    CASE WHEN NOT (p.cohort = 'onboarding' AND (p.n + t.i) % 11 = 0) THEN t.t || '-demo.pdf' END,
    CASE WHEN NOT (p.cohort = 'onboarding' AND (p.n + t.i) % 11 = 0) THEN pg_temp.demo_ts(p.reply_d + 1 + (p.n + t.i::int) % 6, p.n, 'dc') END
  FROM demo_people p JOIN demo_offers o USING (n) CROSS JOIN demo_doc_types t WHERE p.cohort <> 'applicant';

  -- Employees: hired people are Probationary or Regular depending on how long ago they started, onboarding people are Onboarding.
  INSERT INTO public.hrms_employees
    (employee_number, offer_id, application_id, full_name, email, position, department, branch, start_date, monthly_salary, employment_type, schedule, probation,
     reports_to, status, hired_by_name, created_at, birthday, sex, civil_status, mobile, home_address, probation_end_date, shift_start, shift_end, working_days,
     address_street, address_barangay, address_city, address_province, address_zip)
  SELECT 'DEMO-' || lpad(p.n::text, 3, '0'), o.offer_id, a.app_id, p.first_name || ' ' || p.last_name, p.email, p.position, p.department, p.branch, p.start_d, p.salary,
    'Full-time', p.schedule, p.probation, p.reports_to,
    CASE WHEN p.cohort = 'onboarding' THEN 'Onboarding'
         WHEN p.probation = 'None' OR p.start_d + (CASE p.probation WHEN '3 months' THEN 3 ELSE 6 END) * interval '1 month' <= p.today THEN 'Regular' ELSE 'Probationary' END,
    'Demo seed (defense)', pg_temp.demo_ts(p.hired_d, p.n, 'hi'),
    date '1988-01-01' + pg_temp.demo_r(p.n, 'bd', 4000), CASE WHEN p.female THEN 'Female' ELSE 'Male' END,
    (ARRAY['Single','Single','Married','Single','Married','Widowed'])[1 + pg_temp.demo_r(p.n, 'cs', 6)],
    '09' || lpad((200000000 + (p.n::bigint * 104729) % 799999999)::text, 9, '0'),
    'Block ' || (1 + p.n % 9) || ' Lot ' || (1 + p.n % 30) || ', ' || (ARRAY['San Isidro','Sto. Domingo','Santa Rosa','San Juan','Dela Paz'])[1 + p.n % 5] || ', ' || (ARRAY['Cainta','Antipolo','Taytay'])[1 + p.n % 3] || ', Rizal',
    CASE WHEN p.probation <> 'None' THEN (p.start_d + (CASE p.probation WHEN '3 months' THEN 3 ELSE 6 END) * interval '1 month')::date END,
    p.shift_start, p.shift_end, p.working_days,
    'Block ' || (1 + p.n % 9) || ' Lot ' || (1 + p.n % 30), (ARRAY['San Isidro','Sto. Domingo','Santa Rosa','San Juan','Dela Paz'])[1 + p.n % 5],
    (ARRAY['Cainta','Antipolo','Taytay'])[1 + p.n % 3], 'Rizal', (ARRAY['1900','1870','1920'])[1 + p.n % 3]
  FROM demo_people p JOIN demo_apps a USING (n) JOIN demo_offers o USING (n) WHERE p.cohort <> 'applicant' ORDER BY p.n;

  CREATE TEMP TABLE demo_emps ON COMMIT DROP AS
  SELECT p.n, e.id AS employee_id, e.status FROM demo_people p JOIN public.hrms_employees e ON e.email = p.email AND e.hired_by_name = 'Demo seed (defense)';

  INSERT INTO public.hrms_employee_emergency_contacts (employee_id, name, first_name, middle_name, last_name, relationship, mobile)
  SELECT m.employee_id, c.f || coalesce(' ' || c.mid, '') || ' ' || c.l, c.f, c.mid, c.l, (ARRAY['Mother','Father','Sibling','Spouse','Parent','Relative'])[1 + p.n % 6],
    '09' || lpad((300000000 + (p.n::bigint * 15485863) % 699999999)::text, 9, '0')
  FROM demo_people p JOIN demo_emps m USING (n)
  CROSS JOIN LATERAL (SELECT (ARRAY['Rosa','Elena','Ramon','Teresita','Alfredo','Luzviminda','Benjamin','Corazon'])[1 + p.n % 8] AS f,
    CASE WHEN p.n % 2 = 0 THEN p.middle_name END AS mid, p.last_name AS l) c;

  INSERT INTO public.hrms_employee_documents (employee_id, document_type, source, file_name, uploaded_at, valid_until)
  SELECT m.employee_id, d.document_type, 'upload', d.file_name, d.submitted_at, p.today + 90 + (p.n * 13) % 400
  FROM demo_people p JOIN demo_emps m USING (n) JOIN demo_offers o USING (n)
  JOIN public.hrms_offer_documents d ON d.offer_id = o.offer_id AND d.status = 'Submitted';

  -- Account requests (local records only; nothing reaches the Portal): most started people have a login, onboarding people are at different steps.
  INSERT INTO public.hrms_account_requests
    (employee_id, status, work_email, portal_role, requested_modules, access_needed_from, personal_email, requester_id, requester_name, created_at, account_created_at, account_created_by)
  SELECT m.employee_id,
    CASE WHEN p.cohort = 'hired' THEN 'login_sent' ELSE (ARRAY['requested','seen','account_created'])[1 + p.n % 3] END,
    'demo-defense-' || lpad(p.n::text, 3, '0') || '.work@example.test', 'HR Officer', '[]', p.start_d, p.email, 'demo-defense', 'Demo seed (defense)',
    pg_temp.demo_ts(p.hired_d, p.n, 'ac'),
    CASE WHEN p.cohort = 'hired' OR p.n % 3 = 2 THEN pg_temp.demo_ts(p.hired_d, p.n, 'ac') + interval '1 day' END,
    CASE WHEN p.cohort = 'hired' OR p.n % 3 = 2 THEN 'Demo seed (defense)' END
  FROM demo_people p JOIN demo_emps m USING (n) WHERE p.cohort = 'hired' AND p.n % 4 <> 0 OR p.cohort = 'onboarding' AND p.n % 5 <> 0;
  UPDATE public.hrms_employees e SET no_account_needed_at = e.created_at + interval '1 day', no_account_needed_by = 'Demo seed (defense)'
  FROM demo_emps m WHERE e.id = m.employee_id AND NOT EXISTS (SELECT 1 FROM public.hrms_account_requests r WHERE r.employee_id = e.id);

  -- Performance: attendance for everyone hired, over the current Evaluation period, and a rating for most of them (left In review, never
  -- submitted: a submitted Evaluation is permanent). Skipped when there is no current period; the Evaluation period is HR's own and is not created here.
  CREATE TEMP TABLE demo_period ON COMMIT DROP AS
  SELECT id, start_date, end_date FROM public.hrms_evaluation_periods
  WHERE kind = 'Company' AND (SELECT today FROM demo_ctx) BETWEEN start_date AND end_date ORDER BY start_date DESC LIMIT 1;

  INSERT INTO public.hrms_performance_imports (file_name, source_ref, total_rows, usable_rows, rejected_rows, imported_by_id, imported_by_name, imported_at)
  SELECT 'demo-defense-attendance.xlsx', import_ref, 0, 0, 0, 'demo-defense', 'Demo seed (defense)', now() FROM demo_period;

  INSERT INTO public.hrms_performance_attendance (employee_id, date, time_in, time_out, import_id)
  SELECT m.employee_id, day::date,
    (e.shift_start + CASE WHEN x.late THEN (11 + x.a % 35) * interval '1 minute' ELSE -(x.a % 10) * interval '1 minute' END)::time,
    CASE WHEN x.nopunch THEN NULL
         WHEN x.early THEN (e.shift_end - (30 + x.a % 60) * interval '1 minute')::time
         ELSE (e.shift_end + (x.a % 20) * interval '1 minute')::time END,
    (SELECT id FROM public.hrms_performance_imports WHERE source_ref = import_ref)
  FROM demo_people p JOIN demo_emps m USING (n) JOIN public.hrms_employees e ON e.id = m.employee_id
  CROSS JOIN demo_period dp CROSS JOIN demo_ctx c
  CROSS JOIN LATERAL generate_series(greatest(e.start_date, dp.start_date)::timestamp, (least(c.today - 1, dp.end_date))::timestamp, interval '1 day') AS day
  CROSS JOIN LATERAL (SELECT p.n AS pn, abs(hashtext(p.n::text || ':' || day::date::text)) AS a, abs(hashtext(p.n::text || ':' || day::date::text || 'z')) % 1000 AS roll,
      pg_temp.demo_r(p.n, 'prof', 10) AS prof) k
  CROSS JOIN LATERAL (SELECT k.a,
      k.roll < CASE WHEN k.prof >= 6 AND k.prof <= 7 THEN 400 WHEN k.prof = 8 THEN 150 ELSE 80 END AS late,
      k.prof = 9 AND k.roll BETWEEN 500 AND 749 AS early,
      k.roll >= 985 AS nopunch,
      k.roll BETWEEN 990 AND 999 OR (k.prof = 8 AND k.roll BETWEEN 900 AND 1000) AS absent) x
  WHERE p.cohort = 'hired' AND extract(isodow FROM day)::smallint = ANY (e.working_days) AND NOT x.absent
    AND NOT EXISTS (SELECT 1 FROM public.hrms_company_calendar cal WHERE cal.date = day::date AND NOT (cal.type = 'Holiday' AND cal.holiday_kind = 'Special working'));
  UPDATE public.hrms_performance_imports i SET total_rows = c.n, usable_rows = c.n
  FROM (SELECT count(*)::integer AS n FROM public.hrms_performance_attendance a WHERE a.import_id = (SELECT id FROM public.hrms_performance_imports WHERE source_ref = import_ref)) c
  WHERE i.source_ref = import_ref;

  INSERT INTO public.hrms_evaluations (employee_id, period_id, rating, comments, status, rated_by_id, rated_by_name, rated_at)
  SELECT m.employee_id, dp.id, 55 + pg_temp.demo_r(p.n, 'rt', 44),
    (ARRAY['Reliable and friendly with customers.','Needs to arrive on time more often.','Learns quickly and helps the team.','Good work; can take more initiative.','Meets expectations.','Strong quarter.'])[1 + pg_temp.demo_r(p.n, 'cm', 6)],
    'In review', 'demo-defense', 'Demo seed (defense)', now() - pg_temp.demo_r(p.n, 'rd', 10) * interval '1 day'
  FROM demo_people p JOIN demo_emps m USING (n) CROSS JOIN demo_period dp
  WHERE p.cohort = 'hired' AND pg_temp.demo_r(p.n, 'ev', 10) < 6 AND p.start_d <= (SELECT today FROM demo_ctx) - 20;

  INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
  SELECT 'demo-defense', 'Demo seed (defense)', 'demo-seeded', 'demo', 'defense',
    jsonb_build_object('applications', (SELECT count(*) FROM demo_apps), 'employees', (SELECT count(*) FROM demo_emps),
                       'attendanceRows', (SELECT total_rows FROM public.hrms_performance_imports WHERE source_ref = import_ref));

  -- No history of "edits" at seed time: the insert triggers wrote one audit row per column, stamped now. Hire history keeps its real dates.
  DELETE FROM public.hrms_employee_audit WHERE employee_id IN (SELECT employee_id FROM demo_emps);
  -- Nobody is notified about any of this: mark what the inserts queued as already delivered.
  UPDATE public.hrms_staff_notifications SET delivered_at = now()
  WHERE delivered_at IS NULL AND (id IN (SELECT 'application.received:' || app_id FROM demo_apps) OR id LIKE 'job-posting.%:demo-defense-%');

  DROP FUNCTION pg_temp.demo_ts(date, integer, text);
  DROP FUNCTION pg_temp.demo_raw(date, integer, text);
  DROP FUNCTION pg_temp.demo_r(integer, text, integer);
END
$demo$;
