import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "@e965/xlsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileProblem } from "@/lib/attendance-import/file-messages";
import type { ImportFiles } from "@/lib/attendance-import/files";
import { IMPORT_COLUMNS } from "@/lib/employee-import/headings";
import { employeesFor } from "@/lib/employees";
import { EmployeeImportError, employeeImportFor } from "@/lib/employee-import/service";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };

class FakeFiles implements ImportFiles {
  bytes = new Map<string, Uint8Array>();
  problem: FileProblem | null = null;
  removed: string[] = [];
  async requestUpload() { return { fileId: "f1", uploadUrl: "https://upload.example.test/f1" }; }
  async confirm() { return this.problem; }
  async read(fileId: string) { return this.bytes.get(fileId) ?? null; }
  async remove(fileId: string) { this.removed.push(fileId); }
}
let files: FakeFiles;
const importer = (session = handle) => employeeImportFor(session, db, files);
const opened = async () => { const result = await importer().open("f1"); if (result.kind !== "preview") throw new Error("expected a preview"); return result.preview; };
const reason = async (work: Promise<unknown>) => work.then(() => "no error", (error: unknown) => error instanceof EmployeeImportError ? `${error.reason}:${error.problem ?? ""}` : String(error));

const HEADINGS = IMPORT_COLUMNS.map((column) => column.heading);
const row = (over: Record<string, string> = {}) => {
  const base: Record<string, string> = {
    "Employee number": "E-100", "First name": "Maria", "Middle name": "", "Last name": "Santos", Email: "maria@example.test", Phone: "09171234567", Branch: "Cainta",
    Position: "Cashier", Status: "Regular", "Start date": "2026-03-16", "Probation end date": "", "Biometric ID": "7", Shift: "Mon-Fri 08:00-17:00",
  };
  return HEADINGS.map((heading) => ({ ...base, ...over })[heading]);
};
const put = (rows: string[][], headings: string[] = HEADINGS, id = "f1") => {
  files.bytes.set(id, new TextEncoder().encode(`\uFEFF${XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet([headings, ...rows]))}`));
  return id;
};
const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;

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
  files = new FakeFiles();
  await db.exec(`INSERT INTO hrms_workplaces (name, source) VALUES ('Cainta', 'hrms'); INSERT INTO hrms_workplaces (name, source, is_active) VALUES ('Old Stall', 'hrms', false);
    INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,biometric_id,status)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','101','Regular');
    INSERT INTO job_roles (key, name) VALUES ('cook','Cook') ON CONFLICT DO NOTHING;`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("opening the file", () => {
  it("asks for an upload address only for .xls, .xlsx or .csv up to 25 MB", async () => {
    expect(await importer().start({ fileName: "Employees.xlsx", size: 1000 })).toMatchObject({ fileId: "f1" });
    expect(await reason(importer().start({ fileName: "Employees.pdf", size: 1000 }))).toBe("validation:wrong-type");
    expect(await reason(importer().start({ fileName: "Employees.csv", size: 26 * 1024 * 1024 }))).toBe("validation:too-large");
  });

  it("previews the counts and each rejection reason and creates nothing", async () => {
    put([row(), row({ "Employee number": "BR-EMP-0001" }), row({ "Employee number": "E-101", Branch: "Makati", "Biometric ID": "" }), row({ "Employee number": "E-102", "Biometric ID": "" })]);
    const preview = await opened();
    expect(preview).toMatchObject({ total: 4, ready: 2, rejected: 2, withoutBiometricId: 1 });
    expect(preview.rejectedList.map((item) => item.reason)).toEqual(["Already exists", expect.stringContaining("Branch must be one of: Cainta")]);
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employees`)).toBe(1);
  });

  it("explains a file that is not the template, a safety refusal, an unreadable file and an empty one", async () => {
    put([row()], HEADINGS.filter((heading) => heading !== "Shift"));
    expect(await importer().open("f1")).toMatchObject({ kind: "columns" });
    expect(await reason(importer().confirm("f1"))).toBe("validation:not-template");
    files.problem = "malware";
    expect(await reason(importer().open("f1"))).toBe("validation:malware");
    files.problem = null;
    expect(await reason(importer().open("missing"))).toBe("validation:unreadable");
    put([]);
    expect(await reason(importer().open("f1"))).toBe("validation:no-rows");
  });
});

describe("confirming", () => {
  it("creates the Employee at the workplace, and refuses a closed one", async () => {
    put([row({ "Employee number": "E-200", "Biometric ID": "" }), row({ "Employee number": "E-201", Branch: "Old Stall", "Biometric ID": "" })]);
    expect(await importer().confirm("f1")).toMatchObject({ created: 1, rejected: 1 });
    const { rows } = await db.query<{ branch: string; name: string }>(`SELECT e.branch, w.name FROM hrms_employees e JOIN hrms_workplaces w ON w.id = e.workplace_id WHERE e.employee_number = 'E-200'`);
    expect(rows).toEqual([{ branch: "Cainta", name: "Cainta" }]);
  });

  it("creates each ready row as an Employee with no Offer or Application, flagged imported, and keeps the file's values", async () => {
    put([row(), row({ "Employee number": "E-101", Status: "Probationary", "Probation end date": "2026-09-16", "Biometric ID": "" })]);
    expect(await importer().confirm("f1")).toMatchObject({ created: 2, rejected: 0, total: 2 });
    const { rows } = await db.query<Record<string, unknown>>(`SELECT employee_number, full_name, status, offer_id, application_id, monthly_salary, imported_at IS NOT NULL AS imported,
      biometric_id, mobile, probation_end_date::text AS probation, to_char(shift_start,'HH24:MI') AS shift_start, working_days::text AS days, hired_by_name FROM hrms_employees WHERE employee_number LIKE 'E-%' ORDER BY employee_number`);
    expect(rows[0]).toMatchObject({ employee_number: "E-100", full_name: "Maria Santos", status: "Regular", offer_id: null, application_id: null, monthly_salary: null, imported: true, biometric_id: "7", mobile: "09171234567", shift_start: "08:00", days: "{1,2,3,4,5}", hired_by_name: "Ada" });
    expect(rows[1]).toMatchObject({ status: "Probationary", probation: "2026-09-16", biometric_id: null });
    expect(files.removed).toEqual(["f1"]);
  });

  it("gives each person the ordinary creation entry under the Staff member, and records one summary event with counts only", async () => {
    put([row(), row({ "Employee number": "E-101", Branch: "Nowhere" })]);
    await importer().confirm("f1");
    const history = await db.query<{ kind: string; actor_name: string }>(`SELECT h.kind, h.actor_name FROM hrms_employee_history h JOIN hrms_employees e ON e.id = h.employee_id WHERE e.employee_number = 'E-100'`);
    expect(history.rows).toEqual([{ kind: "Hired", actor_name: "Ada" }]);
    const events = (await db.query<{ payload: { action: string; module: string; metadata: Record<string, number>; description: string } }>(`SELECT payload FROM hrms_audit_outbox`)).rows.map((r) => r.payload).filter((p) => p.action === "employees.imported");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ module: "Employee Information", metadata: { ready_count: 1, created_count: 1, rejected_count: 1 } });
    expect(JSON.stringify(events[0])).not.toMatch(/Maria|E-100|maria@|09171234567|"f1"/);
  });

  it("never overwrites an existing employee number, and re-running the same file creates nobody twice", async () => {
    put([row({ "Employee number": "BR-EMP-0001", "First name": "Changed" })]);
    expect(await reason(importer().confirm("f1"))).toBe("validation:nothing-ready");
    expect((await db.query<{ full_name: string }>(`SELECT full_name FROM hrms_employees WHERE employee_number = 'BR-EMP-0001'`)).rows[0].full_name).toBe("Maria Santos");
    put([row()]);
    await importer().confirm("f1");
    put([row()]);
    expect(await reason(importer().confirm("f1"))).toBe("validation:nothing-ready");
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employees`)).toBe(2);
  });

  it("lets one failing row go without stopping the others", async () => {
    put([row({ "Employee number": "E-1", "Biometric ID": "5" }), row({ "Employee number": "E-2", "Biometric ID": "6" }), row({ "Employee number": "E-3", "Biometric ID": "8" })]);
    // A Biometric ID taken between the preview and the confirm: the database's unique index refuses that row alone.
    await db.query(`CREATE OR REPLACE FUNCTION take_six() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.employee_number = 'E-2' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $$`);
    await db.query(`CREATE TRIGGER take_six BEFORE INSERT ON hrms_employees FOR EACH ROW EXECUTE FUNCTION take_six()`);
    expect(await importer().confirm("f1")).toMatchObject({ created: 2, rejected: 1, total: 3 });
    expect((await db.query<{ employee_number: string }>(`SELECT employee_number FROM hrms_employees WHERE employee_number LIKE 'E-%' ORDER BY 1`)).rows.map((r) => r.employee_number)).toEqual(["E-1", "E-3"]);
  });

  it("gives back every rejected row with its original cells, including a row that could not be saved", async () => {
    put([row({ "Employee number": "E-1", "Biometric ID": "5" }), row({ "Employee number": "E-2", "Biometric ID": "6" }), row({ "Employee number": "E-3", Branch: "Nowhere" })]);
    const preview = await opened();
    expect(preview.rejectedRows).toEqual([expect.objectContaining({ line: 3, reason: expect.stringContaining("Branch must be one of"), values: expect.objectContaining({ employeeNumber: "E-3", firstName: "Maria" }) })]);
    await db.query(`CREATE OR REPLACE FUNCTION take_six() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.employee_number = 'E-2' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $$`);
    await db.query(`CREATE TRIGGER take_six BEFORE INSERT ON hrms_employees FOR EACH ROW EXECUTE FUNCTION take_six()`);
    const result = await importer().confirm("f1");
    expect(result.rejected).toBe(2);
    expect(result.rejectedRows.map((item) => [item.line, item.values.employeeNumber])).toEqual([[2, "E-2"], [3, "E-3"]]);
  });

  it("never reads government numbers, bank details, addresses or emergency contacts, even from extra columns", async () => {
    put([[...row(), "123-45", "12 Rizal St"]], [...HEADINGS, "SSS", "Address"]);
    await importer().confirm("f1");
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employee_government_ids`)).toBe(0);
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employees WHERE home_address IS NOT NULL OR address_street IS NOT NULL`)).toBe(0);
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employee_emergency_contacts`)).toBe(0);
  });
});

describe("an imported Employee in the rest of HRMS", () => {
  it("opens on the profile and in the list, flagged Account not set up, with the missing terms empty and no Offer behind them", async () => {
    put([row()]);
    await importer().confirm("f1");
    const employees = employeesFor(handle, db, {} as never);
    const id = (await db.query<{ id: number }>(`SELECT id FROM hrms_employees WHERE employee_number = 'E-100'`)).rows[0].id;
    const profile = await employees.read(id);
    expect(profile.employment).toMatchObject({ imported: true, hiredFrom: null, reportsTo: "", schedule: "", biometricId: "7" });
    expect(profile.contract).toMatchObject({ offerLetterSigned: false, contractType: "" });
    expect(profile.documentHistory).toEqual([]);
    const { rows } = await employees.list({});
    expect(rows.find((item) => item.employeeNumber === "E-100")).toMatchObject({ imported: true, manager: "" });
    expect(rows.find((item) => item.employeeNumber === "BR-EMP-0001")?.imported).toBe(false);
  });
});

describe("the rejected-rows file", () => {
  const rows = [{ line: 4, reason: "Already exists", values: Object.fromEntries(IMPORT_COLUMNS.map(({ key }) => [key, key === "firstName" ? "=SUM(1)" : "x"])) }];
  it("is built on demand for Staff with Employee Information only, and refuses a malformed list", async () => {
    const file = await importer().rejectedFile(rows);
    expect(file.name).toBe("employee-import-rejected-rows.xlsx");
    const other = portal.signIn({ ...staff, username: "bo", name: "Bo" }, ["Attendance"]);
    for (const session of [other, "not-a-session"]) await expect(importer(session).rejectedFile(rows)).rejects.toBeInstanceOf(EmployeeImportError);
    for (const bad of [null, "x", [{ line: 0, reason: "r", values: {} }], [{ ...rows[0], values: { employeeNumber: 5 } }], Array(2001).fill(rows[0])]) expect(await reason(importer().rejectedFile(bad))).toBe("validation:unreadable");
  });
});

describe("who may import", () => {
  it("refuses Staff without Employee Information and a signed-out visitor, on every step", async () => {
    const other = portal.signIn({ ...staff, username: "bo", name: "Bo" }, ["Attendance"]);
    put([row()]);
    for (const session of [other, "not-a-session"]) {
      await expect(importer(session).start({ fileName: "a.csv", size: 10 })).rejects.toMatchObject({ reason: expect.stringMatching(/^(denied|invalid)$/) });
      await expect(importer(session).open("f1")).rejects.toBeInstanceOf(EmployeeImportError);
      await expect(importer(session).confirm("f1")).rejects.toBeInstanceOf(EmployeeImportError);
    }
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employees`)).toBe(1);
  });
});
