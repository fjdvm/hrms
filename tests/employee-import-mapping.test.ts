import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "@e965/xlsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileProblem } from "@/lib/attendance-import/file-messages";
import type { ImportFiles } from "@/lib/attendance-import/files";
import { IMPORT_COLUMNS } from "@/lib/employee-import/headings";
import { checkEmployeeMapping, mappingFromUses, suggestEmployeeMapping, usesFromMapping } from "@/lib/employee-import/mapping";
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
  await db.exec(`INSERT INTO hrms_workplaces (name, source) VALUES ('Cainta', 'hrms');
    INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,biometric_id,status)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','101','Regular');
    INSERT INTO job_roles (key, name) VALUES ('cook','Cook') ON CONFLICT DO NOTHING;`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const OTHER = ["Emp No.", "Given name", "Surname", "E-mail", "Store", "Job title", "Employment status", "Date hired", "Remarks"];
const otherRow = (over: Record<number, string> = {}) => ["E-200", "Ana", "Reyes", "ana@example.test", "Cainta", "Cashier", "Regular", "2026-03-16", "ignore me"].map((cell, index) => over[index] ?? cell);
const MAPPING = { employeeNumber: 0, firstName: 1, middleName: -1, lastName: 2, email: 3, phone: -1, branch: 4, position: 5, status: 6, startDate: 7, probationEndDate: -1, biometricId: -1, shift: -1 };
const preview = async (mapping: unknown) => importer().preview("f1", mapping);

describe("mapping the columns of a file that is not the template", () => {
  it("suggests a mapping from the headings, and starts from it", () => {
    const suggested = suggestEmployeeMapping(OTHER);
    expect(suggested).toMatchObject({ employeeNumber: 0, firstName: 1, lastName: 2, email: 3, branch: 4, position: 5, status: 6, startDate: 7 });
    expect(usesFromMapping(OTHER.length, suggested).slice(0, 3)).toEqual(["employeeNumber", "firstName", "lastName"]);
    expect(mappingFromUses(usesFromMapping(OTHER.length, suggested))).toEqual(MAPPING);
  });

  it("requires the columns every row needs, once each, inside the table; unmapped columns are ignored", () => {
    expect(checkEmployeeMapping(MAPPING, 9)).toEqual(MAPPING);
    expect(checkEmployeeMapping({ ...MAPPING, email: -1 }, 9)).toBeNull();
    expect(checkEmployeeMapping({ ...MAPPING, email: 0 }, 9)).toBeNull();
    expect(checkEmployeeMapping({ ...MAPPING, email: 9 }, 9)).toBeNull();
    expect(checkEmployeeMapping({ ...MAPPING, phone: 1.5 }, 9)).toBeNull();
    expect(checkEmployeeMapping(null, 9)).toBeNull();
    expect(mappingFromUses(["employeeNumber", "", "lastName"])).toBeNull();
  });

  it("shows the columns step for other headings, and never for the template", async () => {
    put([otherRow()], OTHER);
    expect(await importer().open("f1")).toMatchObject({ kind: "columns", columns: { headers: OTHER, rowCount: 1, mapping: { employeeNumber: 0 } } });
    put([row()]);
    expect(await importer().open("f1")).toMatchObject({ kind: "preview" });
  });

  it("previews and creates through the mapping, ignoring the unmapped column", async () => {
    put([otherRow(), otherRow({ 0: "BR-EMP-0001" })], OTHER);
    expect(await preview(MAPPING)).toMatchObject({ total: 2, ready: 1, rejected: 1 });
    expect(await importer().confirm("f1", MAPPING)).toMatchObject({ created: 1 });
    expect((await db.query<{ full_name: string; branch: string }>(`SELECT full_name, branch FROM hrms_employees WHERE employee_number = 'E-200'`)).rows).toEqual([{ full_name: "Ana Reyes", branch: "Cainta" }]);
  });

  it("refuses a mapping that cannot be used, and a non-template file with no mapping", async () => {
    put([otherRow()], OTHER);
    expect(await reason(preview({ ...MAPPING, email: -1 }))).toBe("validation:mapping-invalid");
    expect(await reason(importer().confirm("f1", { ...MAPPING, branch: 0 }))).toBe("validation:mapping-invalid");
    expect(await reason(importer().confirm("f1"))).toBe("validation:not-template");
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employees`)).toBe(1);
  });

  it("remembers the mapping for files with the same headings and applies it on the next upload, only when asked", async () => {
    put([otherRow()], OTHER);
    await importer().confirm("f1", MAPPING, false);
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employee_import_column_mappings`)).toBe(0);
    put([otherRow({ 0: "E-201" })], OTHER);
    await importer().confirm("f1", MAPPING, true);
    const stored = (await db.query<{ columns: unknown; saved_by_name: string }>(`SELECT columns, saved_by_name FROM hrms_employee_import_column_mappings`)).rows;
    expect(stored).toEqual([{ columns: MAPPING, saved_by_name: "Ada" }]);
    put([otherRow({ 0: "E-202" })], OTHER);
    expect(await importer().open("f1")).toMatchObject({ kind: "preview", mapping: MAPPING, preview: { ready: 1 } });
    put([otherRow()], [...OTHER, "Extra"]);
    expect(await importer().open("f1")).toMatchObject({ kind: "columns" });
  });

  it("stores positions only, and needs Employee Information for every step", async () => {
    put([otherRow()], OTHER);
    await importer().confirm("f1", MAPPING, true);
    expect(JSON.stringify((await db.query(`SELECT * FROM hrms_employee_import_column_mappings`)).rows)).not.toMatch(/Emp No|Cainta|Reyes|E-200|\.xlsx/);
    const other = portal.signIn({ ...staff, username: "bo", name: "Bo" }, ["Attendance"]);
    await expect(importer(other).preview("f1", MAPPING)).rejects.toBeInstanceOf(EmployeeImportError);
  });
});
