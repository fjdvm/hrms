import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "@e965/xlsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileProblem } from "@/lib/attendance-import/file-messages";
import type { ImportFiles } from "@/lib/attendance-import/files";
import { readSheets } from "@/lib/attendance-import/sheet-reader";
import { employeesFor } from "@/lib/employees";
import { EMPLOYEE_COLUMNS } from "@/lib/employee-import/columns";
import { EmployeeImportError, employeeImportFor, type Opened } from "@/lib/employee-import/service";
import { workbookBytes } from "@/lib/employee-import/workbook";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };
const HEADINGS = EMPLOYEE_COLUMNS.map((column) => column.label);
const SHIFT = "Mon–Sat · 6:00 AM – 2:00 PM";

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
const importer = (session = handle, database: { query: PGlite["query"] } = db) => employeeImportFor(session, database as never, files, () => Date.parse("2026-12-07T04:00:00Z"));
const line = (number: string, changes: Partial<Record<string, string>> = {}) => {
  const base: Record<string, string> = {
    "Employee number": number, "First name": "Maria", "Middle name": "", "Last name": `Santos ${number.slice(-2)}`.replace(/\d/g, ""), Email: `${number.toLowerCase()}@example.test`, Phone: "09171234567",
    Branch: "Cainta", Position: "Cashier", Status: "Regular", "Start date": "2024-01-15", "Probation end date": "", "Biometric ID": "", Shift: SHIFT,
  };
  return HEADINGS.map((heading) => ({ ...base, ...changes })[heading] ?? "");
};
const file = (rows: string[][], headings: string[] = HEADINGS) => workbookBytes([{ name: "Employees", rows: [headings, ...rows] }]);
const put = (bytes: Uint8Array, id = "f1") => { files.bytes.set(id, bytes); return id; };
const reason = async (work: Promise<unknown>) => work.then(() => "no error", (error: unknown) => error instanceof EmployeeImportError ? `${error.reason}:${error.problem ?? ""}` : String(error));
const count = async (table: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const numbers = async () => (await db.query<{ employee_number: string }>(`SELECT employee_number FROM hrms_employees ORDER BY id`)).rows.map((row) => row.employee_number);
async function preview(opened: Promise<Opened>) {
  const result = await opened;
  if (result.kind !== "preview") throw new Error("expected a preview");
  return result;
}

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
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,biometric_id,status,shift_start,shift_end,working_days)
    VALUES ('BR-EMP-0001',1,-1,'Pedro Reyes','pedro@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Sat','6 months','Liza','Ada','101','Regular','06:00','14:00','{1,2,3,4,5,6}');`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the preview", () => {
  it("counts rows in the file, ready, rejected and without a Biometric ID, with each reason, and creates nothing", async () => {
    put(file([line("AA-1"), line("AA-2", { "Biometric ID": "202" }), line("BR-EMP-0001"), line("AA-4", { Branch: "Baguio" })]));
    const { preview: result } = await preview(importer().open("f1"));
    expect(result).toMatchObject({ rowsInFile: 4, ready: 2, rejected: 2, withoutBiometricId: 1, more: 0 });
    expect(result.rejections).toEqual([
      { rowNumber: 3, reasons: ["Already exists."] },
      { rowNumber: 4, reasons: ["Branch is not one HRMS has. Allowed: Cainta."] },
    ]);
    expect(await count("hrms_employees")).toBe(1);
    expect(await count("hrms_audit_outbox")).toBe(0);
  });

  it("goes straight to the preview for the template's headings and asks to match columns for other headings", async () => {
    put(file([line("AA-1")]));
    expect((await importer().open("f1")).kind).toBe("preview");
    const other = HEADINGS.map((heading, index) => (index === 0 ? "Staff code" : index === 1 ? "Forename" : heading));
    put(file([line("AA-1")], other), "f2");
    const opened = await importer().open("f2");
    expect(opened.kind).toBe("columns");
    if (opened.kind === "columns") expect(opened.columns).toMatchObject({ rowCount: 1, remembered: false, mapping: { employeeNumber: null, firstName: null, lastName: 3 } });
  });

  it("applies HR's mapping to a file with other headings, and remembers it only when asked", async () => {
    const other = HEADINGS.map((heading, index) => (index === 0 ? "Staff code" : heading));
    put(file([line("AA-1")], other));
    const columns = Object.fromEntries(EMPLOYEE_COLUMNS.map((column, index) => [column.key, index]));
    expect((await importer().preview("f1", columns)).ready).toBe(1);
    expect(await reason(importer().preview("f1", { ...columns, email: 0 }))).toBe("validation:mapping-invalid");
    await importer().save("f1", columns, true);
    put(file([line("AA-2")], other), "f2");
    expect((await importer().open("f2")).kind).toBe("preview");
  });

  it("refuses a file that is not a table, is blocked by the safety check, or is the wrong type", async () => {
    put(workbookBytes([{ name: "Notes", rows: [["just one cell"]] }]));
    expect(await reason(importer().open("f1"))).toBe("validation:no-table");
    files.problem = "malware";
    expect(await reason(importer().open("f1"))).toBe("validation:malware");
    expect(await reason(importer().start({ fileName: "people.pdf", size: 10 }))).toBe("validation:wrong-type");
    expect(await reason(importer().start({ fileName: "people.csv", size: 26 * 1024 * 1024 }))).toBe("validation:too-large");
    expect(await importer().start({ fileName: "people.csv", size: 100 })).toMatchObject({ fileId: "f1" });
  });
});

describe("confirming", () => {
  it("creates only the ready rows as Probationary or Regular, with no Application or Offer and no Portal account", async () => {
    put(file([line("AA-1"), line("AA-2", { Status: "Probationary", "Probation end date": "2027-01-15", "Biometric ID": "202", Phone: "" }), line("AA-3", { Branch: "Baguio" })]));
    const result = await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    expect(result).toMatchObject({ created: 2, rejected: 1, withoutBiometricId: 1 });
    const { rows } = await db.query<Record<string, unknown>>(`SELECT employee_number, full_name, email, status, branch, position, mobile, start_date::text AS start_date, probation_end_date::text AS probation_end_date,
      biometric_id, to_char(shift_start,'HH24:MI') AS shift_start, working_days::int[] AS days, offer_id, application_id, monthly_salary, reports_to, employment_type, imported_by, imported_at IS NOT NULL AS imported, hired_by_name
      FROM hrms_employees WHERE employee_number LIKE 'AA-%' ORDER BY id`);
    expect(rows).toEqual([
      expect.objectContaining({ employee_number: "AA-1", status: "Regular", branch: "Cainta", position: "Cashier", start_date: "2024-01-15", probation_end_date: null, biometric_id: null, shift_start: "06:00", days: [1, 2, 3, 4, 5, 6],
        offer_id: null, application_id: null, monthly_salary: null, reports_to: null, employment_type: null, imported: true, imported_by: "Ada", hired_by_name: "Ada", mobile: "09171234567" }),
      expect.objectContaining({ employee_number: "AA-2", status: "Probationary", probation_end_date: "2027-01-15", biometric_id: "202", mobile: null }),
    ]);
    expect(await count("hrms_offers")).toBe(1);
    expect(await count("hrms_manual_applications")).toBe(0);
    expect(await count(`hrms_account_requests`)).toBe(0);
    expect(files.removed).toEqual(["f1"]);
  });

  it("gives each person the ordinary Employee-creation history entry", async () => {
    put(file([line("AA-1")]));
    await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    const { rows } = await db.query<{ kind: string; actor_name: string }>(`SELECT h.kind, h.actor_name FROM hrms_employee_history h JOIN hrms_employees e ON e.id = h.employee_id WHERE e.employee_number = 'AA-1'`);
    expect(rows).toEqual([{ kind: "Hired", actor_name: "Ada" }]);
  });

  it("sends one summary event with the three counts and the Staff member only", async () => {
    put(file([line("AA-1", { "First name": "Secret" }), line("AA-2"), line("BR-EMP-0001")]));
    await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    const { rows } = await db.query<{ payload: Record<string, unknown> }>(`SELECT payload FROM hrms_audit_outbox`);
    expect(rows).toHaveLength(1);
    expect(rows[0].payload).toMatchObject({ source: "HRMS", module: "Employee Information", action: "employees.imported", actor: { display_name: "Ada" }, metadata: { ready_count: 2, created_count: 2, rejected_count: 1 } });
    const text = JSON.stringify(rows[0].payload);
    for (const secret of ["Secret", "AA-1", "BR-EMP-0001", "example.test", "09171234567", "f1"]) expect(text).not.toContain(secret);
  });

  it("does not stop on a failing row: the others are created and the failure is counted as rejected", async () => {
    put(file([line("AA-1"), line("AA-2"), line("AA-3")]));
    const flaky = { query: (sql: string, params?: unknown[]) => (/INSERT INTO public\.hrms_employees/.test(sql) && params?.[0] === "AA-2" ? Promise.reject(new Error("disk")) : db.query(sql, params)) };
    const result = await importer(handle, flaky as never).save("f1", (await preview(importer().open("f1"))).mapping);
    expect(result).toMatchObject({ created: 2, rejected: 1 });
    expect(await numbers()).toEqual(["BR-EMP-0001", "AA-1", "AA-3"]);
    const rejected = readSheets(Buffer.from(result.rejectedFile!, "base64"))[0].cells;
    expect(rejected[1][0]).toBe("AA-2");
    expect(rejected[1][14]).toContain("could not be saved");
  });

  it("skips people already created on a repeat upload and never overwrites a record", async () => {
    put(file([line("AA-1"), line("AA-2")]));
    const mapping = (await preview(importer().open("f1"))).mapping;
    await importer().save("f1", mapping);
    await db.query(`UPDATE hrms_employees SET full_name = 'Edited By HR' WHERE employee_number = 'AA-1'`);
    put(file([line("AA-1", { Branch: "Cainta", Position: "Cashier", "First name": "Different" }), line("AA-2"), line("AA-3")]));
    const second = await importer().save("f1", mapping);
    expect(second).toMatchObject({ created: 1, rejected: 2 });
    expect((await db.query<{ full_name: string }>(`SELECT full_name FROM hrms_employees WHERE employee_number = 'AA-1'`)).rows[0].full_name).toBe("Edited By HR");
    expect(await numbers()).toEqual(["BR-EMP-0001", "AA-1", "AA-2", "AA-3"]);
  });

  it("refuses to save when no row is ready, and when the file has no usable mapping", async () => {
    put(file([line("BR-EMP-0001")]));
    expect(await reason(importer().save("f1", (await preview(importer().open("f1"))).mapping))).toBe("validation:no-ready-rows");
    expect(await reason(importer().save("f1", { employeeNumber: 0 }))).toBe("validation:mapping-invalid");
    expect(await count("hrms_audit_outbox")).toBe(0);
  });

  it("moves the employee number sequence past imported BR-EMP numbers, so a later hire cannot collide", async () => {
    put(file([line("BR-EMP-0050")]));
    await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    const { rows } = await db.query<{ next: string }>(`SELECT 'BR-EMP-' || lpad(nextval('public.hrms_employee_number_seq')::text, 4, '0') AS next`);
    expect(rows[0].next).toBe("BR-EMP-0051");
  });

  it("writes rejected rows as text cells a spreadsheet cannot run, with the original values and the reasons", async () => {
    put(file([line("AA-1"), line("=HYPERLINK(1)", { Email: "+bad", Branch: "@x" })]));
    const result = await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    const book = XLSX.read(Buffer.from(result.rejectedFile!, "base64"), { type: "buffer" });
    const cells = Object.values(book.Sheets.Employees).filter((cell): cell is XLSX.CellObject => typeof cell === "object" && !!cell && "v" in cell);
    expect(cells.every((cell) => cell.t === "s" && !cell.f)).toBe(true);
    const sheet = readSheets(Buffer.from(result.rejectedFile!, "base64"))[0].cells;
    expect(sheet[0].slice(-2)).toEqual(["Row in your file", "Why it was rejected"]);
    expect(sheet[1][0]).toBe("=HYPERLINK(1)");
    expect(sheet[1][14]).toContain("Enter a valid email address.");
  });

  it("lets the rejected-rows file be uploaded again without matching columns", async () => {
    put(file([line("AA-1", { Branch: "Baguio" })]));
    const first = await importer().save("f1", (await preview(importer().open("f1"))).mapping).catch((error) => error);
    expect(first).toBeInstanceOf(EmployeeImportError);
    put(file([line("AA-1"), line("AA-2", { Branch: "Baguio" })]));
    const result = await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    put(Buffer.from(result.rejectedFile!, "base64"), "f2");
    expect((await importer().open("f2")).kind).toBe("preview");
  });
});

describe("who may import", () => {
  it("refuses Staff without Employee Information on every step, and refuses a signed-out request", async () => {
    const other = portal.signIn({ ...staff, username: "bo", name: "Bo" }, ["Attendance"]);
    put(file([line("AA-1")]));
    for (const call of [() => importer(other).start({ fileName: "a.csv", size: 5 }), () => importer(other).open("f1"), () => importer(other).preview("f1", {}), () => importer(other).save("f1", {}), () => importer(other).template()])
      expect(await reason(call())).toBe("denied:");
    expect(await reason(importer("not-a-session").open("f1"))).toBe("invalid:");
    expect(await count("hrms_employees")).toBe(1);
  });

  it("builds the template from what HRMS holds: the headings, one fake row and the allowed values", async () => {
    const sheets = readSheets(await importer().template());
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Employees", "Notes"]);
    expect(sheets[0].cells[0]).toEqual(HEADINGS);
    expect(sheets[0].cells[1][0]).toBe("EXAMPLE-0001");
    expect(sheets[0].cells).toHaveLength(2);
    expect(sheets[1].cells[0]).toEqual(["Branch", "Position", "Status", "Shift"]);
    expect(sheets[1].cells.slice(1).flat()).toEqual(expect.arrayContaining(["Cainta", "Cashier", "Probationary", "Regular", SHIFT]));
  });
});

describe("imported Employees in the rest of HRMS", () => {
  it("appear in the Employee list and open on their own page, flagged Account not set up, with nothing invented", async () => {
    put(file([line("AA-1", { "Biometric ID": "202" })]));
    await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    const employees = employeesFor(portal.signIn({ ...staff, username: "cy", name: "Cy" }, ["Employee Information"]), db);
    const { rows } = await employees.list();
    expect(rows.find((row) => row.employeeNumber === "AA-1")).toMatchObject({ status: "Regular", accountNotSetUp: true, manager: "", branch: "Cainta" });
    expect(rows.find((row) => row.employeeNumber === "BR-EMP-0001")).toMatchObject({ accountNotSetUp: false });
    const id = rows.find((row) => row.employeeNumber === "AA-1")!.id;
    const detail = await employees.read(id);
    expect(detail).toMatchObject({ accountNotSetUp: true, employment: { hiredFrom: null, biometricId: "202", reportsTo: null, workSchedule: SHIFT }, contract: { offerLetterSigned: null, contractType: null }, documentHistory: [] });
    expect(await db.query(`SELECT 1 FROM hrms_account_requests`)).toMatchObject({ rows: [] });
  });

  it("stop being flagged once the Portal account exists", async () => {
    put(file([line("AA-1")]));
    await importer().save("f1", (await preview(importer().open("f1"))).mapping);
    const { rows } = await db.query<{ id: number }>(`SELECT id FROM hrms_employees WHERE employee_number = 'AA-1'`);
    const viewer = employeesFor(portal.signIn({ ...staff, username: "cy", name: "Cy" }, ["Employee Information"]), db);
    const flagged = async () => (await viewer.list()).rows.find((row) => row.employeeNumber === "AA-1")!.accountNotSetUp;
    expect(await flagged()).toBe(true);
    await db.query(`INSERT INTO hrms_account_requests (employee_id, status, work_email, portal_role, access_needed_from, personal_email, requester_id, requester_name) VALUES ($1, 'requested', 'aa1@example.test', 'Staff', '2026-12-01', 'aa1@example.test', 'x', 'Ada')`, [rows[0].id]);
    expect(await flagged()).toBe(true);
    await db.query(`UPDATE hrms_account_requests SET status = 'account_created'`);
    expect(await flagged()).toBe(false);
  });
});
