import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BULK_LIMIT } from "@/lib/account-request-bulk";
import { employeesFor } from "@/lib/employees";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
const staff = { id: "u-1", name: "Ada Manager", username: "ada", email: "ada@example.test", role: "HRMS Manager" };
const sign = (role = "HRMS Manager", modules = ["Employee Onboarding"]) => portal.signIn({ ...staff, role }, modules);
const employees = (session = sign()) => employeesFor(session, db);
const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
const marked = async () => (await db.query<{ id: number }>(`SELECT id FROM hrms_employees WHERE no_account_needed_at IS NOT NULL ORDER BY id`)).rows.map((r) => r.id);
const outbox = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'account_request.%'`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-12-05','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'),(-2,19000,'2026-12-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'),(-3,19000,'2026-12-03','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-12-05',19000,'Full-time','Mon-Fri','6 months','Liza','Ada'),
      ('BR-EMP-0002',2,-2,'Jose Reyes','jose@example.test','Cashier','Cainta','2026-12-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada'),
      ('BR-EMP-0003',3,-3,'Ana Cruz','ana@example.test','HR Officer','Cainta','2026-12-03',19000,'Full-time','Mon-Fri','6 months','Liza','Ada')`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("marks every selected hire with one call, lists each, and records ONE count-only Audit event", async () => {
  const result = await employees().setNoAccountNeededMany([1, 2, 3]);
  expect(result).toMatchObject({ marked: 3, notMarked: 0 });
  expect(result.outcomes.map((o) => [o.employeeId, o.name, o.status])).toEqual([[1, "Maria Santos", "marked"], [2, "Jose Reyes", "marked"], [3, "Ana Cruz", "marked"]]);
  expect(await marked()).toEqual([1, 2, 3]);
  const events = await outbox();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ source: "HRMS", module: "Employee Information", action: "account_request.bulk_no_account_needed", actor: { id: "u-1" }, metadata: { count: 3 } });
  expect(JSON.stringify(events[0])).not.toMatch(/Maria|Jose|Ana Cruz|example\.test|Cashier/);
});

it("a hire that cannot be marked reports its reason without blocking the rest, and each marked hire can be cleared while Onboarding", async () => {
  await employees().requestAccount(2, { workEmail: "jose@brenraphaels.ph", roleId: "role-cashier", moduleIds: ["m-pos"] });
  await db.exec(`UPDATE hrms_employees SET status = 'Regular' WHERE id = 3`);
  const result = await employees().setNoAccountNeededMany([1, 2, 3, 99]);
  expect(result).toMatchObject({ marked: 1, notMarked: 3 });
  const byId = Object.fromEntries(result.outcomes.map((o) => [o.employeeId, o]));
  expect(byId[1]).toMatchObject({ status: "marked" });
  expect(byId[2]).toMatchObject({ status: "not-marked", reason: "conflict", message: expect.stringMatching(/active request/) });
  expect(byId[3]).toMatchObject({ status: "not-marked", reason: "conflict" });
  expect(byId[99]).toMatchObject({ status: "not-marked", reason: "not-found" });
  expect(await marked()).toEqual([1]);
  expect((await outbox())[0]).toMatchObject({ metadata: { count: 1 } });
  await employees().undoNoAccountNeeded(1);
  expect(await marked()).toEqual([]);
  expect((await employees().setNoAccountNeededMany([1])).marked).toBe(1);
});

it("a hire already marked is refused on its own, and nothing marked means no Audit event", async () => {
  await employees().setNoAccountNeeded(1);
  await db.exec(`DELETE FROM hrms_audit_outbox`);
  const result = await employees().setNoAccountNeededMany([1]);
  expect(result.outcomes[0]).toMatchObject({ status: "not-marked", reason: "conflict" });
  expect(await outbox()).toEqual([]);
});

it("takes at most 25 distinct ids and refuses an empty, malformed or repeated list before anything is marked", async () => {
  await expect(employees().setNoAccountNeededMany(Array.from({ length: BULK_LIMIT + 1 }, (_, i) => i + 1))).rejects.toMatchObject({ reason: "validation", detail: { status: "limit" } });
  for (const bad of [[], null, "1", [1, 1], [0], [1.5], ["1"]]) await expect(employees().setNoAccountNeededMany(bad)).rejects.toMatchObject({ reason: "validation" });
  expect(await marked()).toEqual([]);
  expect((await employees().setNoAccountNeededMany(Array.from({ length: BULK_LIMIT }, (_, i) => i + 1))).marked).toBe(3);
});

it("only Admin, Super Admin and HRMS Manager may mark in bulk; everyone else is refused without touching the database", async () => {
  await expect(employees(sign("HR Officer")).setNoAccountNeededMany([1])).rejects.toMatchObject({ reason: "denied" });
  await expect(employees(sign("Super Admin", ["Employee Information"])).setNoAccountNeededMany([1])).rejects.toMatchObject({ reason: "denied" });
  await expect(employees("unknown").setNoAccountNeededMany([1])).rejects.toMatchObject({ reason: "invalid" });
  expect(await marked()).toEqual([]);
  expect(await count(`SELECT count(*)::int AS n FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'account_request.%'`)).toBe(0);
  await expect(employees(sign("Super Admin")).setNoAccountNeededMany([1])).resolves.toMatchObject({ marked: 1 });
});
