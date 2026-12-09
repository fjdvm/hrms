import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { employeesFor } from "@/lib/employees";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };
const employees = (session = handle) => employeesFor(session, db);

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) {
    await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  }
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, directory), "utf8"));
  }
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','POS Manager','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada');`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });


const place = async (name: string, active = true, source = "hrms", posId: number | null = null) =>
  (await db.query<{ id: number }>(`INSERT INTO hrms_workplaces (name,source,pos_branch_id,pos_branch_type,is_active) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [name, source, posId, posId ? "Store" : null, active])).rows[0].id;
const row = async () => (await db.query<{ branch: string; workplace_id: number | null }>(`SELECT branch, workplace_id FROM hrms_employees WHERE id = 1`)).rows[0];

it("moves an Employee to an open workplace: saves its id and canonical name, and logs one branch change", async () => {
  const id = await place("Antipolo Store Branch", true, "pos", 5);
  await employees().editSection(1, "employment", { branch: "  antipolo store BRANCH " });
  expect(await row()).toEqual({ branch: "Antipolo Store Branch", workplace_id: id });
  expect((await db.query(`SELECT field FROM hrms_employee_history WHERE kind = 'Changed'`)).rows).toEqual([{ field: "branch" }]);
});

it("refuses a closed workplace and a name that is no workplace, and saves nothing", async () => {
  await place("Old Bazaar", false, "pos", 7);
  await expect(employees().editSection(1, "employment", { branch: "Old Bazaar" })).rejects.toMatchObject({ reason: "validation", detail: "workplace-invalid" });
  await expect(employees().editSection(1, "employment", { branch: "Somewhere else" })).rejects.toMatchObject({ detail: "workplace-invalid" });
  expect(await row()).toEqual({ branch: "Cainta", workplace_id: null });
});

it("lets an Employee keep the text branch saved before workplaces existed while another field changes", async () => {
  await employees().editSection(1, "employment", { branch: "Cainta", position: "Senior Cashier" });
  expect(await row()).toEqual({ branch: "Cainta", workplace_id: null });
});

it("keeps an Employee at a workplace that has since closed, but refuses moving anyone else there", async () => {
  const id = await place("Cainta", false, "pos", 2);
  await db.exec(`UPDATE hrms_employees SET workplace_id = ${id}`);
  await employees().editSection(1, "employment", { branch: "Cainta", position: "Senior Cashier" });
  expect(await row()).toEqual({ branch: "Cainta", workplace_id: id });
  await db.exec(`UPDATE hrms_employees SET workplace_id = NULL, branch = 'Elsewhere'`);
  await expect(employees().editSection(1, "employment", { branch: "Cainta" })).rejects.toMatchObject({ detail: "workplace-invalid" });
});

it("Custom: a role that is not a POS role can be placed at a new name, which is added as an HRMS site; a POS role cannot", async () => {
  await db.exec(`UPDATE hrms_employees SET position = 'HRMS Manager'`);
  await employees().editSection(1, "employment", { branch: "  Night   Kitchen " });
  const site = (await db.query<{ id: number; name: string; source: string }>(`SELECT id, name, source FROM hrms_workplaces WHERE name = 'Night Kitchen'`)).rows;
  expect(site).toHaveLength(1);
  expect(site[0].source).toBe("hrms");
  expect(await row()).toEqual({ branch: "Night Kitchen", workplace_id: site[0].id });
  await expect(employees().editSection(1, "employment", { branch: "Bad <place>" })).rejects.toMatchObject({ detail: "workplace-invalid" });
  await db.exec(`UPDATE hrms_employees SET position = 'POS Manager'`);
  await expect(employees().editSection(1, "employment", { branch: "Another Kitchen" })).rejects.toMatchObject({ detail: "workplace-invalid" });
  expect((await db.query(`SELECT 1 FROM hrms_workplaces WHERE name = 'Another Kitchen'`)).rows).toHaveLength(0);
});

it("a Cashier's branch is set by the POS: HR cannot change it, but can change it with the position", async () => {
  await db.exec(`UPDATE hrms_employees SET position = 'Cashier' WHERE id = 1`);
  const id = await place("Antipolo Store Branch", true, "pos", 5);
  await expect(employees().editSection(1, "employment", { branch: "Antipolo Store Branch" })).rejects.toMatchObject({ reason: "validation", detail: "branch-locked" });
  expect((await row()).branch).toBe("Cainta");
  // a move out of Cashier is free to take a new branch
  await employees().editSection(1, "employment", { position: "POS Manager", branch: "Antipolo Store Branch" });
  expect(await row()).toMatchObject({ branch: "Antipolo Store Branch", workplace_id: id });
});
