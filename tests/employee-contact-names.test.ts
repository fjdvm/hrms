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
  // Everything but 0060, so a contact can be saved in the old one-name shape first; each test then applies 0060 itself.
  // Later migrations do not touch contacts, but reading an Employee needs their tables.
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql") && !n.startsWith("0060")).sort()) {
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
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada');`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const migrate = async () => db.exec(await readFile(new URL("../migrations/0060-emergency-contact-names.sql", import.meta.url), "utf8"));
const contact = async () => (await db.query(`SELECT name, first_name AS "firstName", middle_name AS "middleName", last_name AS "lastName", relationship, mobile
  FROM hrms_employee_emergency_contacts WHERE employee_id = 1`)).rows[0];
const contactAudit = async () => (await db.query<{ field: string; kind: string; oldValue: unknown; newValue: unknown }>(
  `SELECT field, kind, old_value AS "oldValue", new_value AS "newValue" FROM hrms_employee_audit WHERE employee_id = 1 ORDER BY id`)).rows;

it("copies each existing name into First name, leaves Middle and Last empty, keeps the old column, and adds no audit rows", async () => {
  await db.exec(`INSERT INTO hrms_employee_emergency_contacts (employee_id, name, relationship, mobile) VALUES (1,'Marites Torres','Mother','09181112222')`);
  const written = await contactAudit();
  await migrate();
  expect(await contact()).toEqual({ name: "Marites Torres", firstName: "Marites Torres", middleName: null, lastName: null, relationship: "Mother", mobile: "09181112222" });
  expect(await contactAudit()).toEqual(written);
  await migrate();
  expect(((await contact()) as { firstName: string }).firstName).toBe("Marites Torres");
});

it("reads the three name columns, not the old name", async () => {
  await db.exec(`INSERT INTO hrms_employee_emergency_contacts (employee_id, name, relationship) VALUES (1,'Old Name','Mother')`);
  await migrate();
  await db.exec(`UPDATE hrms_employee_emergency_contacts SET first_name = 'Marites', middle_name = 'Dela', last_name = 'Torres'`);
  expect((await employees().read(1)).emergencyContact).toEqual({ firstName: "Marites", middleName: "Dela", lastName: "Torres", relationship: "Mother", mobile: null });
});

it("saves a new contact with First and Last name, and audits each name field", async () => {
  await migrate();
  await employees().editSection(1, "emergencyContact", { firstName: "Marites", middleName: "Dela  Cruz", lastName: "Torres", relationship: "Parent", mobile: "09181112222" });
  expect(await contact()).toMatchObject({ firstName: "Marites", middleName: "Dela Cruz", lastName: "Torres", name: null });
  expect((await contactAudit()).map((row) => row.field)).toEqual(expect.arrayContaining(["firstName", "middleName", "lastName", "relationship", "mobile"]));

  await employees().editSection(1, "emergencyContact", { lastName: "Torres-Reyes" });
  const last = (await contactAudit()).at(-1)!;
  expect(last).toMatchObject({ field: "lastName", kind: "edit", oldValue: "Torres", newValue: "Torres-Reyes" });
  expect((await employees().activity(1)).filter((row) => row.field === "lastName")).toHaveLength(2);
});

it("needs First and Last name for a new contact, never clears First name, and refuses invalid characters without stripping them", async () => {
  await migrate();
  const refused = async (input: Record<string, unknown>) => expect(employees().editSection(1, "emergencyContact", input)).rejects.toMatchObject({ reason: "validation" });
  await refused({ firstName: "Marites" });
  await refused({ lastName: "Torres" });
  await refused({ relationship: "Mother" });
  await refused({ firstName: "Mar1tes", lastName: "Torres" });
  await refused({ firstName: "Marites", lastName: "Torres<script>" });
  await refused({ firstName: "Marites", middleName: "D3la", lastName: "Torres" });
  await refused({ firstName: "x".repeat(101), lastName: "Torres" });
  await refused({ name: "Marites Torres" });
  expect(await contact()).toBeUndefined();

  await employees().editSection(1, "emergencyContact", { firstName: "Mary Ann", lastName: "O'Brien-Reyes Jr." });
  await refused({ firstName: null });
  await refused({ lastName: null });
  expect(await contact()).toMatchObject({ firstName: "Mary Ann", lastName: "O'Brien-Reyes Jr." });
});

it("lets an old contact with no Last name be saved without it, and later add one", async () => {
  await db.exec(`INSERT INTO hrms_employee_emergency_contacts (employee_id, name, relationship, mobile) VALUES (1,'Marites Torres','Mother','09181112222')`);
  await migrate();
  await employees().editSection(1, "emergencyContact", { relationship: "Parent" });
  await employees().editSection(1, "emergencyContact", { firstName: "Marites Dela Cruz", lastName: null });
  expect(await contact()).toMatchObject({ firstName: "Marites Dela Cruz", lastName: null, relationship: "Parent" });

  await employees().editSection(1, "emergencyContact", { lastName: "Torres" });
  expect((await employees().read(1)).emergencyContact).toMatchObject({ firstName: "Marites Dela Cruz", lastName: "Torres" });
  await expect(employees().editSection(1, "emergencyContact", { lastName: null })).rejects.toMatchObject({ reason: "validation" });
});

it("keeps the history already written under the old name field, and a name edit no longer touches it", async () => {
  await db.exec(`INSERT INTO hrms_employee_emergency_contacts (employee_id, name) VALUES (1,'Marites Torres')`);
  await db.exec(`UPDATE hrms_employee_emergency_contacts SET name = 'Marites T. Torres' WHERE employee_id = 1`);
  await migrate();
  const before = await contactAudit();
  expect(before.filter((row) => row.field === "name")).toHaveLength(2);

  await employees().editSection(1, "emergencyContact", { firstName: "Marites" });
  const after = await contactAudit();
  expect(after.filter((row) => row.field === "name")).toHaveLength(2);
  expect(after.at(-1)).toMatchObject({ field: "firstName", oldValue: "Marites T. Torres", newValue: "Marites" });
});

it("still audits Employee and government-ID edits through the shared trigger", async () => {
  await migrate();
  await employees().editSection(1, "employment", { position: "Supervisor" });
  await employees().editSection(1, "personal", { civilStatus: "Married" });
  const manager = portal.signIn({ ...staff, role: "HRMS Manager" }, ["Employee Information"]);
  await employees(manager).replaceGovernmentIds(1, { sss: "34-1234567-8" });
  const fields = (await contactAudit()).map((row) => row.field);
  expect(fields).toEqual(expect.arrayContaining(["position", "civilStatus", "sss"]));
  expect((await employees().history(1)).some((row) => row.field === "position")).toBe(true);
});
