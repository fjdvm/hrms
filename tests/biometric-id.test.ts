import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { employeesFor } from "@/lib/employees";
import { clearEmployeeData } from "@/lib/retention/rules/employee-data";
import { BIOMETRIC_ID_MESSAGE, biometricIdProblem } from "@/lib/validators/biometric-id";
import { sectionPayload, validateSection } from "@/lib/employee-edit-form";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };
const employees = (session = handle) => employeesFor(session, db);

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL); vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM); vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'), (-2,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada'),
           ('BR-EMP-0002',2,-2,'Juan Cruz','juan@example.test','Cook','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada');`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const stored = async (id: number) => (await db.query<{ biometric_id: string | null }>(`SELECT biometric_id FROM hrms_employees WHERE id = $1`, [id])).rows[0].biometric_id;

describe("the Biometric ID rule", () => {
  it("accepts digits up to 12 and an empty value (which clears it), and refuses everything else with one clear message", () => {
    for (const ok of ["7", "0042", "123456789012", "", "  15  "]) expect(biometricIdProblem(ok)).toBeNull();
    for (const bad of ["12 34", "12-34", "A12", "12.5", "1234567890123", "１２３", "12\n3"]) expect(biometricIdProblem(bad)).toBe(BIOMETRIC_ID_MESSAGE);
  });

  it("is checked in the form before a request is sent, and an unchanged or cleared field sends nothing wrong", () => {
    expect(validateSection("employment", { position: "Cashier", branch: "Cainta", employmentType: "Full-time", startDate: "2026-01-01", reportsTo: "Liza", biometricId: "AB1" }, "2026-12-01").biometricId).toBe(BIOMETRIC_ID_MESSAGE);
    const initial = { biometricId: "15", position: "Cashier" };
    expect(sectionPayload("employment", { ...initial, biometricId: "" }, initial)).toEqual({ biometricId: null });
    expect(sectionPayload("employment", { ...initial, biometricId: "15" }, initial)).toEqual({});
  });
});

describe("saving a Biometric ID on an Employee", () => {
  it("saves, shows on the record, changes and clears, keeping leading zeros", async () => {
    await employees().editSection(1, "employment", { biometricId: "0042" });
    expect(await stored(1)).toBe("0042");
    expect((await employees().read(1)).employment.biometricId).toBe("0042");
    await employees().editSection(1, "employment", { biometricId: "77" });
    expect(await stored(1)).toBe("77");
    await employees().editSection(1, "employment", { biometricId: null });
    expect(await stored(1)).toBeNull();
    expect((await employees().read(1)).employment.biometricId).toBeNull();
  });

  it("refuses letters, spaces, symbols and too many digits on the server, and saves nothing", async () => {
    for (const bad of ["12 34", "A12", "12-3", "1234567890123", ""]) {
      await expect(employees().editSection(1, "employment", { biometricId: bad })).rejects.toMatchObject({ reason: "validation" });
    }
    await expect(employees().editSection(1, "employment", { biometricId: "A12" })).rejects.toMatchObject({ detail: "biometric-invalid" });
    expect(await stored(1)).toBeNull();
  });

  it("refuses a number another Employee already has, names it, and changes nothing, even for the same save's other fields", async () => {
    await employees().editSection(1, "employment", { biometricId: "15" });
    await expect(employees().editSection(2, "employment", { biometricId: "15", position: "Head Cook" })).rejects.toMatchObject({ reason: "validation", detail: "biometric-taken" });
    expect(await stored(2)).toBeNull();
    expect((await db.query<{ position: string }>(`SELECT position FROM hrms_employees WHERE id = 2`)).rows[0].position).toBe("Cook");
    // Saving the same number on the same Employee again is not a duplicate, and a freed number can be reused.
    await employees().editSection(1, "employment", { biometricId: "15" });
    await employees().editSection(1, "employment", { biometricId: null });
    await employees().editSection(2, "employment", { biometricId: "15" });
    expect(await stored(2)).toBe("15");
  });

  it("is limited to Staff who hold Employee Information; anyone else is refused and nothing changes", async () => {
    const other = portal.signIn(staff, ["Offers"]);
    await expect(employees(other).editSection(1, "employment", { biometricId: "15" })).rejects.toMatchObject({ reason: "denied" });
    await expect(employees("unknown").editSection(1, "employment", { biometricId: "15" })).rejects.toMatchObject({ reason: "invalid" });
    expect(await stored(1)).toBeNull();
  });

  it("never puts the number in the Employee-change record: set, changed and cleared show as redacted or empty", async () => {
    await employees().editSection(1, "employment", { biometricId: "4242" });
    await employees().editSection(1, "employment", { biometricId: "5151" });
    await employees().editSection(1, "employment", { biometricId: null });
    const rows = (await db.query<{ old_value: unknown; new_value: unknown }>(`SELECT old_value, new_value FROM hrms_employee_audit WHERE field = 'biometricId' ORDER BY id`)).rows;
    expect(rows).toEqual([{ old_value: null, new_value: "[redacted]" }, { old_value: "[redacted]", new_value: "[redacted]" }, { old_value: "[redacted]", new_value: null }]);
    expect(JSON.stringify((await db.query(`SELECT * FROM hrms_employee_audit`)).rows)).not.toMatch(/4242|5151/);
    expect(JSON.stringify(await employees().activity(1))).not.toMatch(/4242|5151/);
  });
});

describe("erasing an Employee's data", () => {
  it("clears the Biometric ID, frees the number for another Employee, and leaves no number in the change record", async () => {
    await db.exec(`CREATE TABLE IF NOT EXISTS applicant_documents (id integer PRIMARY KEY, applicant_id text, content_type text, file_id text, created_at timestamptz)`);
    await employees().editSection(1, "employment", { biometricId: "4242" });
    await clearEmployeeData(db, "1");
    expect(await stored(1)).toBeNull();
    await employees().editSection(2, "employment", { biometricId: "4242" });
    expect(await stored(2)).toBe("4242");
    expect(JSON.stringify((await db.query(`SELECT * FROM hrms_employee_audit WHERE employee_id = 1`)).rows)).not.toMatch(/4242/);
  });
});
