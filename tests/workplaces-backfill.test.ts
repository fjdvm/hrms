import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyBackfill, planBackfill } from "@/lib/workplaces/backfill";
import { workplacesFor, WorkplaceError } from "@/lib/workplaces/service";
import { HRMS_WORKPLACE_ACTIONS } from "@/lib/audit-catalog";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };
const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
const outbox = async () => (await rows(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).map(r => r.payload as { action: string; metadata: Record<string, unknown> });

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("AUDIT_LOGS_URL", "");
  await db.exec(`INSERT INTO hrms_workplaces (name, source, pos_branch_id, pos_branch_type) VALUES ('Antipolo Store Branch','pos',1,'Store'), ('TriNoma','pos',2,'Store')`);
  await db.exec(`INSERT INTO hrms_pos_locations (pos_location_id, name, pos_type, is_active, hrms_branch) VALUES (2,'TriNoma','Store',true,'Trinoma Mall')`);
  // Dandasan and Reyes hold text with no workplace; one posting and one Offer hold the same text.
  let n = 0;
  for (const text of ["Antipolo Store Branch", "  antipolo  store BRANCH ", "Trinoma Mall", "Main Kitchen"]) {
    n += 1;
    await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,status)
      VALUES (-${n},19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','${text}','Ada','Draft');
      INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name)
      VALUES ('BR-EMP-000${n}',${n},-${n},'Person ${n}','p${n}@example.test','Cashier','${text}','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada')`);
  }
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("plans one group per spelling, suggesting by name or by the POS location mapping, and changes nothing", async () => {
  const plan = await planBackfill(db);
  expect(plan.map(g => [g.text, g.employees, g.offers, g.suggestion?.name ?? null])).toEqual([
    ["Antipolo Store Branch", 2, 2, "Antipolo Store Branch"] , ["Main Kitchen", 1, 1, null], ["Trinoma Mall", 1, 1, "TriNoma"]].sort((a, b) => plan.findIndex(g => g.text === a[0]) - plan.findIndex(g => g.text === b[0])));
  expect((await rows(`SELECT count(*)::int AS n FROM hrms_employees WHERE workplace_id IS NOT NULL`))[0].n).toBe(0);
  expect(await outbox()).toEqual([]);
});

it("links records without rewriting text or writing history, audits counts only, and a second run changes nothing", async () => {
  const [antipolo] = await rows(`SELECT id FROM hrms_workplaces WHERE pos_branch_id = 1`);
  const key = (await planBackfill(db)).find(g => g.text === "Antipolo Store Branch")!.key;
  const historyBefore = (await rows(`SELECT count(*)::int AS n FROM hrms_employee_history`))[0].n;
  const summary = await applyBackfill(db, { ...staff, id: "u1" } as never, [{ key, workplaceId: antipolo.id as number }], 0);
  expect(summary).toEqual({ groups: 1, employees: 2, offers: 2, postings: 0 });
  expect((await rows(`SELECT branch, workplace_id FROM hrms_employees WHERE workplace_id IS NOT NULL ORDER BY employee_number`)).map(r => r.branch)).toEqual(["Antipolo Store Branch", "  antipolo  store BRANCH "]);
  expect((await rows(`SELECT count(*)::int AS n FROM hrms_employee_history`))[0].n).toBe(historyBefore);
  const events = await outbox();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ action: "workplaces.linked_existing", metadata: { linked_count: 1, created_count: 0, employee_count: 2, offer_count: 2, posting_count: 0 } });
  expect(HRMS_WORKPLACE_ACTIONS).toContain(events[0].action);
  expect(JSON.stringify(events[0])).not.toContain("Antipolo");
  expect(await applyBackfill(db, { ...staff, id: "u1" } as never, [{ key, workplaceId: antipolo.id as number }], 0)).toEqual({ groups: 0, employees: 0, offers: 0, postings: 0 });
  expect(await outbox()).toHaveLength(1);
});

it("creates an HRMS site for text no workplace matches, reusing one that already has the name", async () => {
  const workplaces = workplacesFor(handle, db, { branches: async () => ({}) });
  const key = (await workplaces.backfillPlan()).find(g => g.text === "Main Kitchen")!.key;
  expect(await workplaces.linkExisting([{ key, create: "Main Kitchen" }])).toMatchObject({ employees: 1, offers: 1 });
  expect(await rows(`SELECT name, source FROM hrms_workplaces WHERE name = 'Main Kitchen'`)).toEqual([{ name: "Main Kitchen", source: "hrms" }]);
  const events = await outbox();
  expect(events.map(e => e.action).sort()).toEqual(["workplace.created", "workplaces.linked_existing"]);
  expect(events.find(e => e.action === "workplaces.linked_existing")!.metadata).toMatchObject({ created_count: 1 });
});

it("refuses Staff without the Module and rejects a bad choice", async () => {
  const other = portal.signIn({ ...staff, username: "bo", email: "bo@example.test" }, ["Attendance"]);
  const reason = async (run: Promise<unknown>) => run.then(() => null, (e) => (e as WorkplaceError).reason);
  expect(await reason(workplacesFor(other, db).backfillPlan())).toBe("denied");
  expect(await reason(workplacesFor(other, db).linkExisting([]))).toBe("denied");
  expect(await reason(workplacesFor(handle, db).linkExisting([{ key: "x" }]))).toBe("validation");
  expect(await reason(workplacesFor(handle, db).linkExisting([{ key: "x", create: "Bad<>Name" }]))).toBe("validation");
});
