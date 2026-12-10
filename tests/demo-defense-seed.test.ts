import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applicationsFor } from "@/lib/applications";
import { employeesFor } from "@/lib/employees";
import { performanceFor } from "@/lib/performance";
import { deliverTrainingNotices, queueDueReminders } from "@/lib/training-notices";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

const read = (name: string) => readFile(new URL(`../scripts/demo-defense/${name}`, import.meta.url), "utf8");
let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  // The company's own Evaluation period, as production has one: the seed uses it and never creates one.
  await db.query(`INSERT INTO hrms_evaluation_periods (type, start_date, end_date, created_by_id, created_by_name)
    VALUES ('Quarter', date_trunc('quarter', now())::date - 30, (date_trunc('quarter', now()) + interval '4 months')::date, 'hr', 'HR')`);
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const seed = async () => db.exec(await read("seed.sql"));
const remove = async () => db.exec(await read("remove.sql"));
const n = async (sql: string) => Number((await db.query<{ n: string }>(sql)).rows[0].n);

/** Row counts of every table, to prove the removal leaves the database as it was. */
async function snapshot() {
  const tables = (await db.query<{ table_name: string }>(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`)).rows;
  const counts: Record<string, number> = {};
  for (const { table_name } of tables) counts[table_name] = await n(`SELECT count(*) AS n FROM public."${table_name}"`);
  return counts;
}

describe("the demo data for the defense", () => {
  it("creates 30 applicants, 50 hired Employees and 20 onboarding, each with a full history", async () => {
    await seed();
    const stages = Object.fromEntries((await db.query<{ status: string; c: string }>(`SELECT status, count(*) c FROM hrms_manual_applications GROUP BY 1`)).rows.map((r) => [r.status, Number(r.c)]));
    expect(stages).toEqual({ New: 6, Screening: 7, Interview: 8, Offer: 5, Rejected: 4, Hired: 70 });
    const employees = Object.fromEntries((await db.query<{ status: string; c: string }>(`SELECT status, count(*) c FROM hrms_employees GROUP BY 1`)).rows.map((r) => [r.status, Number(r.c)]));
    expect(employees.Onboarding).toBe(20);
    expect((employees.Probationary ?? 0) + (employees.Regular ?? 0)).toBe(50);
    expect(employees.Probationary).toBeGreaterThan(0);
    expect(employees.Regular).toBeGreaterThan(0);
    // Everyone who reached a step has it on record, and every Employee has an accepted Offer and a contact.
    expect(await n(`SELECT count(*) AS n FROM hrms_offers WHERE status = 'Accepted'`)).toBe(70);
    expect(await n(`SELECT count(*) AS n FROM hrms_employee_emergency_contacts WHERE first_name IS NOT NULL AND last_name IS NOT NULL`)).toBe(70);
    expect(await n(`SELECT count(*) AS n FROM hrms_application_interviews WHERE result IS NOT NULL`)).toBeGreaterThan(70);
  });

  it("gives people different timelines, in order, never in the future", async () => {
    await seed();
    const { rows } = await db.query<{ app: number; hired_days: number; step_days: number }>(`
      SELECT m.id app, (h.reached_at::date - m.applied_at::date) hired_days, (i.reached_at::date - s.reached_at::date) step_days
      FROM hrms_manual_applications m
      JOIN hrms_application_stage_history s ON s.application_id = m.id AND s.stage = 'Screening'
      JOIN hrms_application_stage_history i ON i.application_id = m.id AND i.stage = 'Interview'
      JOIN hrms_application_stage_history h ON h.application_id = m.id AND h.stage = 'Hired'`);
    expect(new Set(rows.map((r) => r.hired_days)).size).toBeGreaterThan(15);
    expect(new Set(rows.map((r) => r.step_days)).size).toBeGreaterThan(4);
    const order = `ARRAY['Screening','Interview','Offer','Hired','Rejected']`;
    expect(await n(`SELECT count(*) AS n FROM (
      SELECT application_id, stage, reached_at, lag(reached_at) OVER (PARTITION BY application_id ORDER BY array_position(${order}, stage)) prev FROM hrms_application_stage_history) x
      WHERE prev > reached_at`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_application_stage_history WHERE reached_at > now()`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_manual_applications WHERE applied_at > now() OR updated_at > now() OR updated_at < applied_at`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_offers WHERE (sent_at IS NOT NULL AND replied_at < sent_at) OR created_at > now() OR sent_at > now() OR replied_at > now()`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE created_at > now() OR created_at::date > start_date`)).toBe(0);
    // Hired people started between 10 days and about 18 months ago; onboarding people start in the next 6 weeks.
    expect(await n(`SELECT count(DISTINCT start_date) AS n FROM hrms_employees`)).toBeGreaterThan(60);
    expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE status = 'Onboarding' AND start_date <= current_date`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE status <> 'Onboarding' AND start_date > current_date`)).toBe(0);
  });

  it("sends nothing and stores nothing that could leave the system", async () => {
    await seed();
    expect(await n(`SELECT count(*) AS n FROM hrms_manual_applications WHERE email NOT LIKE 'demo-defense-%@example.test'`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE email NOT LIKE 'demo-defense-%@example.test'`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_staff_notifications WHERE delivered_at IS NULL`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_offer_emails`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_employee_government_ids`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_employee_documents WHERE file_id IS NOT NULL`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_offer_documents WHERE file_id IS NOT NULL`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_employee_audit`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM job_postings WHERE status <> 'closed' AND id LIKE 'demo-defense-%'`)).toBe(0);
  });

  it("fills the current Evaluation period with attendance and ratings, and submits nothing", async () => {
    await seed();
    expect(await n(`SELECT count(DISTINCT employee_id) AS n FROM hrms_performance_attendance`)).toBe(50);
    expect(await n(`SELECT total_rows AS n FROM hrms_performance_imports WHERE source_ref = 'demo-defense'`)).toBe(await n(`SELECT count(*) AS n FROM hrms_performance_attendance`));
    expect(await n(`SELECT count(*) AS n FROM hrms_performance_attendance a JOIN hrms_employees e ON e.id = a.employee_id
      WHERE a.date < e.start_date OR NOT (extract(isodow FROM a.date)::smallint = ANY (e.working_days)) OR a.date >= current_date`)).toBe(0);
    expect(await n(`SELECT count(DISTINCT (a.time_in > e.shift_start + interval '10 minutes')) AS n FROM hrms_performance_attendance a JOIN hrms_employees e ON e.id = a.employee_id`)).toBe(2);
    const evaluations = await n(`SELECT count(*) AS n FROM hrms_evaluations`);
    expect(evaluations).toBeGreaterThan(15);
    expect(await n(`SELECT count(*) AS n FROM hrms_evaluations WHERE status <> 'In review'`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_evaluation_submissions`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_evaluation_periods`)).toBe(1);
  });

  it("skips Performance when there is no current Evaluation period, and still seeds the rest", async () => {
    await db.query(`DELETE FROM hrms_evaluation_periods`);
    await seed();
    expect(await n(`SELECT count(*) AS n FROM hrms_employees`)).toBe(70);
    expect(await n(`SELECT count(*) AS n FROM hrms_performance_attendance`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_evaluations`)).toBe(0);
  });

  it("refuses to run twice", async () => {
    await seed();
    await expect(seed()).rejects.toThrow("already present");
    expect(await n(`SELECT count(*) AS n FROM hrms_manual_applications`)).toBe(100);
  });

  it("is removed completely and leaves everything else as it was", async () => {
    await db.query(`INSERT INTO hrms_manual_applications (full_name,email,mobile,address,job_posting_id,expected_salary,available_from,added_by_name)
      SELECT 'Real Person','real@company.test','09170000000','Cainta',id,1,current_date,'Ada Okafor' FROM job_postings LIMIT 1`).catch(() => undefined);
    const before = await snapshot();
    await seed();
    expect(await n(`SELECT count(*) AS n FROM hrms_employees`)).toBe(70);
    await remove();
    expect(await snapshot()).toEqual(before);
  });

  it("can be seeded again after a removal", async () => {
    await seed();
    await remove();
    await seed();
    expect(await n(`SELECT count(*) AS n FROM hrms_manual_applications`)).toBe(100);
  });

  it("will not delete an Evaluation someone submitted, unless told to", async () => {
    await seed();
    const evaluation = (await db.query<{ id: number }>(`SELECT id FROM hrms_evaluations ORDER BY id LIMIT 1`)).rows[0].id;
    await db.query(`INSERT INTO hrms_evaluation_submissions (evaluation_id, version, outcome, rating, comments, weight_set_name, weight_set_default, weights, weights_used, formulas, figures, submitted_by_id, submitted_by_name)
      VALUES ($1, 1, 'insufficient-data', 70, '', 'Default set', true, '{}', '{}', '{}', '{}', 'hr', 'HR')`, [evaluation]);
    await expect(remove()).rejects.toThrow("submitted Evaluation");
    expect(await n(`SELECT count(*) AS n FROM hrms_employees`)).toBe(70);
    await db.exec(`SET demo.allow_submitted = 'on'`);
    await remove();
    expect(await n(`SELECT count(*) AS n FROM hrms_employees`)).toBe(0);
    expect(await n(`SELECT count(*) AS n FROM hrms_evaluation_submissions`)).toBe(0);
    // The guard is back on afterwards.
    await db.exec(`RESET demo.allow_submitted`);
    await expect(db.query(`UPDATE hrms_evaluation_submissions SET rating = 1`)).resolves.toBeDefined();
  });

  it("is read by the real Applications, Employee and Performance screens", async () => {
    await seed();
    const portal = new FakePortal();
    vi.stubGlobal("fetch", portalFetch(portal));
    vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
    vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
    vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
    const handle = portal.signIn({ id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HRMS Manager" }, ["Applications", "Employee Information", "Performance"]);

    const applications = await applicationsFor(handle, db).list({});
    expect(applications.total).toBe(100);
    expect(applications.rows).toHaveLength(25);
    expect(applications.stageCounts).toMatchObject({ New: 6, Screening: 7, Interview: 8, Offer: 5, Rejected: 4, Hired: 70 });

    const employees = employeesFor(handle, db, { viewUrl: async () => "https://files.test/view" });
    const { rows: ids } = await db.query<{ id: number; status: string }>(`SELECT id, status FROM hrms_employees ORDER BY id`);
    for (const { id } of ids) {
      const record = await employees.read(id);
      expect(record.employment.status).toBeTruthy();
      expect(record.emergencyContact).toMatchObject({ firstName: expect.any(String), lastName: expect.any(String) });
    }

    const performance = performanceFor(handle, db, () => new Date());
    const period = (await db.query<{ id: number }>(`SELECT id FROM hrms_evaluation_periods`)).rows[0].id;
    const { rows } = await performance.roster(period);
    // Performance lists Cashiers only, and no position weighs sales until the mock POS sales are seeded, so the roster is the demo
    // Employees with a saved evaluation in the period, kept on it whatever their position.
    const saved = await n(`SELECT count(*) AS n FROM hrms_evaluations WHERE period_id = ${period}`);
    expect(saved).toBeGreaterThan(15);
    expect(rows).toHaveLength(saved);
    expect(rows.every((row) => row.status !== "Draft")).toBe(true);
    expect(rows.filter((row) => row.score.outcome === "scored").length).toBeGreaterThan(15);
    expect(rows.filter((row) => row.status === "In review").length).toBeGreaterThan(15);
  });

  describe("mock POS sales", () => {
    const seedSales = async () => db.exec(await read("seed-sales.sql"));
    const withLocations = () => db.query(`INSERT INTO hrms_pos_locations (pos_location_id, name, pos_type, is_active) VALUES (1,'Antipolo Store Branch','Store',true),(5,'SM City Fairview Bazaar','Bazaar',true),(8,'TriNoma Bazaar','Bazaar',true)`);
    const screens = () => {
      const portal = new FakePortal();
      vi.stubGlobal("fetch", portalFetch(portal));
      vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
      vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
      vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
      const handle = portal.signIn({ id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HRMS Manager" }, ["Applications", "Employee Information", "Performance"]);
      return performanceFor(handle, db, () => new Date());
    };

    it("fills the Top sales card with the demo cashiers, and nothing else is linked", async () => {
      await withLocations();
      await seed();
      await seedSales();
      expect(await n(`SELECT count(*) AS n FROM hrms_pos_account_links WHERE linked_by_id = 'demo-defense'`)).toBeGreaterThanOrEqual(5);
      expect(await n(`SELECT count(*) AS n FROM hrms_pos_account_links WHERE linked_by_id <> 'demo-defense'`)).toBe(0);
      const yesterday = new Date(Date.now() - 86_400_000);
      const top = await screens().topSales({ year: yesterday.getFullYear(), month: yesterday.getMonth() + 1 });
      expect(top.branches.length).toBeGreaterThan(0);
      expect(top.overall.length).toBeGreaterThan(0);
      expect(top.branches.flatMap((branch) => branch.ranking).every((row) => row.employeeNumber.startsWith("DEMO-") && row.netSales > 0)).toBe(true);
    });

    it("does not leave a demo Employee without a score", async () => {
      await seed();
      const period = (await db.query<{ id: number }>(`SELECT id FROM hrms_evaluation_periods`)).rows[0].id;
      const before = (await screens().roster(period)).rows;
      await seedSales();
      const after = (await screens().roster(period)).rows;
      const cashiers = after.filter((row) => row.position === "Cashier");
      expect(cashiers.length).toBeGreaterThan(0);
      // A demo Cashier with no saved evaluation joins the roster only once the sales seed makes Cashier a sales position; any that were
      // already listed keep their outcome.
      const kept = cashiers.filter((row) => before.some((b) => b.employeeId === row.employeeId));
      for (const row of kept) expect(row.score.outcome).toBe(before.find((b) => b.employeeId === row.employeeId)!.score.outcome);
      expect(after.filter((row) => row.score.outcome === "not-scored")).toEqual(before.filter((row) => row.score.outcome === "not-scored"));
    });

    it("is removed with everything else and leaves the database as it was", async () => {
      await withLocations();
      const before = await snapshot();
      await seed();
      await seedSales();
      await remove();
      expect(await snapshot()).toEqual(before);
    });

    it("can be removed on its own order: sales seeded, removed, seeded again", async () => {
      await seed();
      await seedSales();
      await expect(seedSales()).rejects.toThrow("no demo Cashiers");
      await remove();
      await seed();
      await seedSales();
      expect(await n(`SELECT count(*) AS n FROM hrms_weight_sets WHERE position_key = 'cashier'`)).toBe(1);
    });

    it("never touches a Cashier weight set HR made", async () => {
      await seed();
      await db.query(`INSERT INTO hrms_weight_sets (name,is_default,position,position_key,attendance_rate,punctuality,full_shift,training_completion,evaluator_rating,created_by_id,created_by_name,updated_by_id,updated_by_name)
        VALUES ('Cashier','false'::boolean,'Cashier','cashier',20,20,20,20,20,'hr','HR','hr','HR')`);
      await expect(seedSales()).rejects.toThrow("already exists");
      await remove();
      expect(await n(`SELECT count(*) AS n FROM hrms_weight_sets WHERE position_key = 'cashier' AND created_by_id = 'hr'`)).toBe(1);
    });

    it("stops the removal when a real Evaluation was submitted under the demo set", async () => {
      await seed();
      await seedSales();
      const set = (await db.query<{ id: number }>(`SELECT id FROM hrms_weight_sets WHERE created_by_id = 'demo-defense'`)).rows[0].id;
      const app = (await db.query<{ id: number }>(`INSERT INTO hrms_manual_applications (full_name,email,mobile,address,job_posting_id,expected_salary,available_from,added_by_name)
        SELECT 'Real Cashier','real@company.test','09170000000','Cainta',job_posting_id,1,current_date,'HR' FROM hrms_manual_applications ORDER BY id LIMIT 1 RETURNING id`)).rows[0].id;
      const offer = (await db.query<{ id: number }>(`INSERT INTO hrms_offers (application_id, status, monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, created_by_name, work_days, shift_start, shift_end)
        SELECT $1, 'Accepted', monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, 'HR', work_days, shift_start, shift_end FROM hrms_offers ORDER BY id LIMIT 1 RETURNING id`, [app])).rows[0].id;
      await db.query(`INSERT INTO hrms_employees (employee_number, offer_id, application_id, full_name, email, position, department, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name, shift_start, shift_end, working_days)
        SELECT 'EMP-9', $1, $2, 'Real Cashier', 'real@company.test', 'Cashier', 'Retail', 'Cainta branch', current_date - 90, 16000, 'Full-time', schedule, probation, reports_to, 'Regular', 'HR', shift_start, shift_end, working_days
        FROM hrms_employees ORDER BY id LIMIT 1`, [offer, app]);
      const real = (await db.query<{ id: number }>(`SELECT id FROM hrms_employees WHERE employee_number = 'EMP-9'`)).rows[0].id;
      const period = (await db.query<{ id: number }>(`SELECT id FROM hrms_evaluation_periods`)).rows[0].id;
      const evaluation = (await db.query<{ id: number }>(`INSERT INTO hrms_evaluations (employee_id, period_id, rating, comments, status, rated_by_id, rated_by_name, rated_at) VALUES ($1,$2,80,'','In review','hr','HR',now()) RETURNING id`, [real, period])).rows[0].id;
      await db.query(`INSERT INTO hrms_evaluation_submissions (evaluation_id, version, outcome, rating, comments, weight_set_id, weight_set_name, weight_set_default, weights, weights_used, formulas, figures, submitted_by_id, submitted_by_name)
        VALUES ($1, 1, 'insufficient-data', 80, '', $2, 'Demo defense: Cashier', false, '{}', '{}', '{}', '{}', 'hr', 'HR')`, [evaluation, set]);
      await expect(remove()).rejects.toThrow("real Evaluation was submitted");
      expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE hired_by_name = 'Demo seed (defense)'`)).toBe(70);
    });
  });

  describe("the second hundred people and the ube production Trainings", () => {
    const seedBatch = async (batch: number) => { await db.exec(`SET demo.batch = '${batch}'`); try { await seed(); } finally { await db.exec(`RESET demo.batch`); } };
    const seedTrainings = async () => db.exec(await read("seed-trainings.sql"));
    const seedSales = async () => db.exec(await read("seed-sales.sql"));
    const realTraining = () => db.query(`INSERT INTO hrms_trainings (title, trainer, training_date, start_time, end_time, mode, location, created_by_name)
      VALUES ('Real Training', 'Real Trainer', current_date + 3, '09:00', '10:00', 'In person', 'HQ', 'Jude Nitram')`);

    it("adds 100 more different people with the same mix, and refuses the same batch twice", async () => {
      await seed();
      await seedBatch(1);
      const stages = Object.fromEntries((await db.query<{ status: string; c: string }>(`SELECT status, count(*) c FROM hrms_manual_applications GROUP BY 1`)).rows.map((r) => [r.status, Number(r.c)]));
      expect(stages).toEqual({ New: 12, Screening: 14, Interview: 16, Offer: 10, Rejected: 8, Hired: 140 });
      expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE status = 'Onboarding'`)).toBe(40);
      expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE status <> 'Onboarding'`)).toBe(100);
      expect(await n(`SELECT count(DISTINCT email) AS n FROM hrms_manual_applications`)).toBe(200);
      expect(await n(`SELECT count(DISTINCT employee_number) AS n FROM hrms_employees`)).toBe(140);
      expect(await n(`SELECT count(*) AS n FROM hrms_employees WHERE employee_number BETWEEN 'DEMO-101' AND 'DEMO-200'`)).toBe(70);
      expect(await n(`SELECT count(*) AS n FROM hrms_performance_imports WHERE source_ref LIKE 'demo-defense%'`)).toBe(2);
      expect(await n(`SELECT count(*) AS n FROM hrms_staff_notifications WHERE delivered_at IS NULL AND id LIKE 'application.received:%'`)).toBe(0);
      await expect(seedBatch(1)).rejects.toThrow("already present");
      // The second batch has its own timelines: it is not a copy of the first.
      const first = (await db.query<{ d: string }>(`SELECT (applied_at::date - current_date)::text d FROM hrms_manual_applications WHERE email BETWEEN 'demo-defense-001@example.test' AND 'demo-defense-030@example.test' ORDER BY email`)).rows.map((r) => r.d).join();
      const second = (await db.query<{ d: string }>(`SELECT (applied_at::date - current_date)::text d FROM hrms_manual_applications WHERE email BETWEEN 'demo-defense-101@example.test' AND 'demo-defense-130@example.test' ORDER BY email`)).rows.map((r) => r.d).join();
      expect(second).not.toEqual(first);
    });

    it("adds Trainings for ube production and batches, assigned only to demo Employees, with every held result marked", async () => {
      await realTraining();
      await seed();
      await seedBatch(1);
      await seedTrainings();
      expect(await n(`SELECT count(*) AS n FROM hrms_trainings WHERE created_by_name = 'Demo seed (defense)'`)).toBe(12);
      expect(await n(`SELECT count(*) AS n FROM hrms_trainings WHERE title ILIKE '%ube%' AND created_by_name = 'Demo seed (defense)'`)).toBeGreaterThanOrEqual(8);
      expect(await n(`SELECT count(*) AS n FROM hrms_trainings WHERE title ILIKE '%batch%' AND created_by_name = 'Demo seed (defense)'`)).toBeGreaterThanOrEqual(4);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_assignments a JOIN hrms_employees e ON e.id = a.employee_id WHERE e.hired_by_name <> 'Demo seed (defense)'`)).toBe(0);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_assignments a JOIN hrms_trainings t ON t.id = a.training_id WHERE t.training_date < current_date AND a.status = 'Assigned'`)).toBe(0);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_assignments WHERE status = 'Completed'`)).toBeGreaterThan(100);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_assignments WHERE status = 'Did not attend'`)).toBeGreaterThan(0);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_assignments WHERE feedback_rating IS NOT NULL AND status <> 'Completed'`)).toBe(0);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_assignments WHERE feedback_rating IS NOT NULL`)).toBeGreaterThan(50);
      expect(await n(`SELECT count(*) AS n FROM hrms_trainings WHERE cancelled_at IS NOT NULL AND created_by_name = 'Demo seed (defense)'`)).toBe(1);
      await expect(seedTrainings()).rejects.toThrow("already present");
      expect(await n(`SELECT count(*) AS n FROM hrms_trainings WHERE title = 'Real Training'`)).toBe(1);
    });

    it("never emails anyone: the reminder job skips the demo Trainings and nothing is sent", async () => {
      await seed();
      await seedTrainings();
      const upcoming = (await db.query<{ id: number; date: string }>(`SELECT id, training_date::text AS date FROM hrms_trainings WHERE training_date > current_date AND created_by_name = 'Demo seed (defense)' ORDER BY training_date`)).rows;
      expect(upcoming.length).toBe(3);
      expect(await n(`SELECT count(*) AS n FROM hrms_training_notices WHERE state <> 'Sent'`)).toBe(0);
      const before = await n(`SELECT count(*) AS n FROM hrms_training_notices`);
      const sent: unknown[] = [];
      for (const training of upcoming) {
        // 9 AM Manila on the day before the Training: when the job queues its reminders.
        const dayBefore = new Date(`${training.date}T09:00:00+08:00`).getTime() - 86_400_000;
        await queueDueReminders(db as never, () => new Date(dayBefore));
        await deliverTrainingNotices(db as never, () => new Date(dayBefore), async (email) => { sent.push(email); });
      }
      expect(await n(`SELECT count(*) AS n FROM hrms_training_notices`)).toBe(before);
      expect(sent).toEqual([]);
      // Control: without those Sent rows the job would have queued reminders for the demo addresses.
      await db.query(`DELETE FROM hrms_training_notices`);
      await queueDueReminders(db as never, () => new Date(new Date(`${upcoming[0].date}T09:00:00+08:00`).getTime() - 86_400_000));
      expect(await n(`SELECT count(*) AS n FROM hrms_training_notices`)).toBeGreaterThan(0);
    });

    it("feeds the Training completion of the Performance score", async () => {
      await seed();
      await seedTrainings();
      const period = (await db.query<{ id: number }>(`SELECT id FROM hrms_evaluation_periods`)).rows[0].id;
      const portal = new FakePortal();
      vi.stubGlobal("fetch", portalFetch(portal));
      vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL); vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM); vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
      const handle = portal.signIn({ id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HRMS Manager" }, ["Performance", "Training"]);
      const performance = performanceFor(handle, db, () => new Date());
      const { rows } = await performance.roster(period);
      expect(rows.length).toBeGreaterThan(15);
      const assigned = (await db.query<{ employee_id: number }>(`SELECT DISTINCT a.employee_id FROM hrms_training_assignments a JOIN hrms_trainings t ON t.id = a.training_id WHERE t.training_date < current_date AND a.status <> 'Cancelled'`)).rows;
      const withCompletion = await Promise.all(assigned.slice(0, 15).map((row) => performance.trainingCompletion(row.employee_id, { from: "2000-01-01", to: "2100-01-01" })));
      expect(withCompletion.some((entry) => entry.completion !== null && entry.completion.due > 0)).toBe(true);
      expect(withCompletion.every((entry) => entry.resultsNotMarked === 0)).toBe(true);
    });

    it("adds sales only for the new cashiers when run again, and removes everything", async () => {
      await db.query(`INSERT INTO hrms_pos_locations (pos_location_id, name, pos_type, is_active) VALUES (1,'Antipolo Store Branch','Store',true),(5,'SM City Fairview Bazaar','Bazaar',true),(8,'TriNoma Bazaar','Bazaar',true)`);
      await realTraining();
      const before = await snapshot();
      await seed();
      await seedTrainings();
      await seedSales();
      const firstLinks = await n(`SELECT count(*) AS n FROM hrms_pos_account_links`);
      const firstSales = await n(`SELECT count(*) AS n FROM hrms_pos_sales_daily`);
      await seedBatch(1);
      await seedSales();
      expect(await n(`SELECT count(*) AS n FROM hrms_pos_account_links`)).toBeGreaterThan(firstLinks);
      expect(await n(`SELECT count(*) AS n FROM hrms_pos_sales_daily`)).toBeGreaterThan(firstSales);
      expect(await n(`SELECT count(*) AS n FROM hrms_weight_sets WHERE position_key = 'cashier'`)).toBe(1);
      expect(await n(`SELECT count(DISTINCT portal_user_id) AS n FROM hrms_pos_sales_daily`)).toBe(await n(`SELECT count(*) AS n FROM hrms_pos_account_links`));
      await seedTrainings().catch(() => undefined);
      await remove();
      expect(await snapshot()).toEqual(before);
    });

    it("keeps a real development need when its recommended demo Training goes", async () => {
      await seed();
      await seedTrainings();
      const period = (await db.query<{ id: number }>(`SELECT id FROM hrms_evaluation_periods`)).rows[0].id;
      await db.query(`INSERT INTO job_postings (id, title, department, description, requirements, employment_type, location, required_documents, screening_criteria, status)
        VALUES ('real-posting', 'Real posting', 'Retail', 'A real posting', '', 'Full time', 'Cainta branch', '[]', '[]', 'open')`);
      const app = (await db.query<{ id: number }>(`INSERT INTO hrms_manual_applications (full_name,email,mobile,address,job_posting_id,expected_salary,available_from,added_by_name)
        VALUES ('Real Person','real@company.test','09170000000','Cainta','real-posting',1,current_date,'HR') RETURNING id`)).rows[0].id;
      const offer = (await db.query<{ id: number }>(`INSERT INTO hrms_offers (application_id, status, monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, created_by_name, work_days, shift_start, shift_end)
        SELECT $1, 'Accepted', monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, 'HR', work_days, shift_start, shift_end FROM hrms_offers ORDER BY id LIMIT 1 RETURNING id`, [app])).rows[0].id;
      const real = (await db.query<{ id: number }>(`INSERT INTO hrms_employees (employee_number, offer_id, application_id, full_name, email, position, department, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name, shift_start, shift_end, working_days)
        SELECT 'EMP-9', $1, $2, 'Real Person', 'real@company.test', 'Cashier', 'Retail', 'Cainta branch', current_date - 90, 16000, 'Full-time', schedule, probation, reports_to, 'Regular', 'HR', shift_start, shift_end, working_days
        FROM hrms_employees ORDER BY id LIMIT 1 RETURNING id`, [offer, app])).rows[0].id;
      const training = (await db.query<{ id: number }>(`SELECT id FROM hrms_trainings WHERE created_by_name = 'Demo seed (defense)' ORDER BY id LIMIT 1`)).rows[0].id;
      await db.query(`INSERT INTO hrms_development_needs (employee_id, period_id, gap, action, training_id, flagged_by_id, flagged_by_name) VALUES ($1,$2,'Late often','Attend training',$3,'hr','HR')`, [real, period, training]);
      await remove();
      const need = (await db.query<{ training_id: number | null }>(`SELECT training_id FROM hrms_development_needs`)).rows;
      expect(need).toHaveLength(1);
      expect(need[0].training_id).toBeNull();
      expect(await n(`SELECT count(*) AS n FROM hrms_trainings`)).toBe(0);
    });
  });
});
