import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "@e965/xlsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileProblem } from "@/lib/attendance-import/file-messages";
import type { ImportFiles } from "@/lib/attendance-import/files";
import { IMPORT_COLUMNS } from "@/lib/employee-import/headings";
import { EMPLOYEES_SHEET, NOTES_SHEET } from "@/lib/employee-import/template";
import { shiftText, parseShift } from "@/lib/employee-import/shift";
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

const sheetRows = (bytes: Uint8Array, name: string) => XLSX.utils.sheet_to_json<string[]>(XLSX.read(bytes, { type: "array" }).Sheets[name], { header: 1, raw: false });

describe("the template", () => {
  it("has the import's exact headings and one clearly fake example row", async () => {
    const file = await importer().template();
    const rows = sheetRows(file.body, EMPLOYEES_SHEET);
    expect(rows[0]).toEqual(IMPORT_COLUMNS.map((column) => column.heading));
    expect(rows).toHaveLength(2);
    expect(rows[1][0]).toMatch(/^EXAMPLE/);
    expect(file.name).toBe("employee-import-template.xlsx");
  });

  it("lists the branches, positions, statuses and shifts HRMS has right now in the notes", async () => {
    await db.exec(`UPDATE hrms_employees SET working_days = ARRAY[1,2,3,4,5]::smallint[], shift_start = '08:00', shift_end = '17:00'`);
    const notes = sheetRows((await importer().template()).body, NOTES_SHEET).map((row) => `${row[0]}|${row[1]}`);
    expect(notes).toEqual(expect.arrayContaining(["Branch|Cainta", "Position|Cashier", "Position|Cook", "Status|Probationary, Regular", "Shift in use|Mon-Fri 08:00-17:00"]));
    await db.exec(`INSERT INTO hrms_workplaces (name, source) VALUES ('Antipolo', 'hrms'); INSERT INTO hrms_workplaces (name, source, is_active) VALUES ('Old Stall', 'hrms', false)`);
    const after = sheetRows((await importer().template()).body, NOTES_SHEET).map((row) => `${row[0]}|${row[1]}`);
    expect(after).toContain("Branch|Antipolo");
    expect(after).not.toContain("Branch|Old Stall");
  });

  it("writes shifts the import reads back", () => {
    for (const text of ["Mon-Fri 08:00-17:00", "Mon, Wed, Fri 06:00-14:00", "Mon-Sat 06:00-14:00", "Mon, Tue 09:00-18:00"]) expect(shiftText(parseShift(text)!)).toBe(text);
  });

  it("is rejected when uploaded as it is, and creates nothing", async () => {
    files.bytes.set("f1", (await importer().template()).body);
    const preview = await opened();
    expect(preview).toMatchObject({ total: 1, ready: 0, rejected: 1 });
    expect(preview.rejectedList[0].reason).toContain("example row");
    expect(await count(`SELECT count(*)::int AS n FROM hrms_employees`)).toBe(1);
  });

  it("needs Employee Information on the server and is generated on demand", async () => {
    const other = portal.signIn({ ...staff, username: "bo", name: "Bo" }, ["Attendance"]);
    for (const session of [other, "not-a-session"]) await expect(importer(session).template()).rejects.toBeInstanceOf(EmployeeImportError);
    const before = await count(`SELECT count(*)::int AS n FROM stock_outbox`).catch(() => 0);
    await importer().template();
    expect(await count(`SELECT count(*)::int AS n FROM stock_outbox`).catch(() => 0)).toBe(before);
    expect(files.removed).toEqual([]);
  });
});
