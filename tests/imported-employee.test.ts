import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "@e965/xlsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileProblem } from "@/lib/attendance-import/file-messages";
import type { ImportFiles } from "@/lib/attendance-import/files";
import { IMPORT_COLUMNS } from "@/lib/employee-import/headings";
import { employeesFor } from "@/lib/employees";
import { EmployeeImportError, employeeImportFor } from "@/lib/employee-import/service";
import { performanceFor } from "@/lib/performance";
import { attendanceImportFor } from "@/lib/attendance-import/service";
import { employeeCoeFor } from "@/lib/employee-coe";
import { employeeResignationFor } from "@/lib/employee-resignation";
import { employeeDocumentsFor } from "@/lib/employee-document-replace";
import { employeeStartDateFor } from "@/lib/employee-start-date";
import { dashboardRange } from "@/lib/dashboard";
import { hiringPipelineSummary, offersSummary, employeeRecentActivity } from "@/lib/dashboard-data";
import { workbook } from "./attendance-import-fixture";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";
import { cashierPosition } from "./cashier-fixture";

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
  // Performance evaluates Cashiers only: make the test Employees' position one.
  await cashierPosition(db, "Cashier");
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information", "Performance", "Attendance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL); vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM); vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  files = new FakeFiles();
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")); vi.stubEnv("API_GATEWAY_URL", "");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,biometric_id,status)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','101','Regular');
    INSERT INTO job_roles (key, name) VALUES ('cook','Cook') ON CONFLICT DO NOTHING;`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const clock = () => new Date("2026-12-01T02:00:00Z");
/** Two people imported through the real importer: a Probationary one from January with Biometric ID 101, and a Regular one starting 30 Nov. */
async function importPeople() {
  await db.exec(`UPDATE hrms_employees SET biometric_id = NULL`); // the fixture person held 101; the scanner file is about the imported one
  put([row({ "Employee number": "I-1", Status: "Probationary", "Start date": "2026-01-05", "Biometric ID": "101", "Probation end date": "2026-07-05" }),
    row({ "Employee number": "I-2", "First name": "Dan", Status: "Regular", "Start date": "2026-11-30", "Biometric ID": "", Email: "dan@example.test" }),
    row({ "Employee number": "I-3", "First name": "Eve", Status: "Regular", "Start date": "2026-12-01", "Biometric ID": "" })]);
  await importer().confirm("f1");
  const id = async (number: string) => (await db.query<{ id: number }>(`SELECT id FROM hrms_employees WHERE employee_number = '${number}'`)).rows[0].id;
  return { first: await id("I-1"), second: await id("I-2"), third: await id("I-3") };
}
const range = dashboardRange("this-month", new Date());
const refused = async (run: Promise<unknown>) => run.then(() => "ok", (error: { reason?: string }) => error?.reason ?? String(error));

describe("an imported Employee across HRMS", () => {
  it("is on the Employee list flagged Account not set up, and a hired one is not", async () => {
    await importPeople();
    const { rows } = await employeesFor(handle, db, {} as never).list({});
    expect(rows.filter((item) => item.imported).map((item) => item.employeeNumber).sort()).toEqual(["I-1", "I-2", "I-3"]);
    expect(rows.find((item) => item.employeeNumber === "BR-EMP-0001")?.imported).toBe(false);
  });

  it("is on the Performance roster from their start date, Probationary or Regular", async () => {
    const { first, second, third } = await importPeople();
    const performance = performanceFor(handle, db, clock);
    const period = await performance.openPeriod({ type: "Month", year: 2026, month: 11 });
    const ids = (await performance.roster(period.id)).rows.map((item) => item.employeeId);
    expect(ids).toEqual(expect.arrayContaining([first, second]));
    expect(ids).not.toContain(third); // starts 1 Dec, after the November period
    const december = await performance.openPeriod({ type: "Month", year: 2026, month: 12 });
    expect((await performance.roster(december.id)).rows.map((item) => item.employeeId)).toContain(third);
  });

  it("is matched by Biometric ID when attendance is imported", async () => {
    const { first } = await importPeople();
    files.bytes.set("a1", workbook("xlsx"));
    const opened = await attendanceImportFor(handle, db, files).open("a1");
    if (opened.kind !== "review") throw new Error("expected a review");
    const linked = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM hrms_employees WHERE biometric_id = '101' AND id = ${first}`)).rows[0].n;
    expect(linked).toBe(1);
    expect(opened.review.linked).toBe(1);
    expect(opened.review.unlinked.map((person) => person.deviceId)).not.toContain("101");
  });

  it("leaves hiring reports and the Dashboard hiring cards unchanged, and is not listed as a hire in recent activity", async () => {
    const before = JSON.stringify([await hiringPipelineSummary(range, db), await offersSummary(range, db)]);
    const activityBefore = (await employeeRecentActivity(db)).length;
    const { first, second, third } = await importPeople();
    expect(JSON.stringify([await hiringPipelineSummary(range, db), await offersSummary(range, db)])).toBe(before);
    const activity = await employeeRecentActivity(db);
    expect(activity.length).toBe(activityBefore);
    expect(activity.map((item) => item.id).filter((id) => [first, second, third].some((employee) => id === `hire:${employee}`))).toEqual([]);
  });

  it("can have a resignation recorded, with or without telling them, and its cancelled", async () => {
    const { first } = await importPeople();
    let counter = 0;
    const store = { requestUpload: async () => ({ fileId: `file-${++counter}`, uploadUrl: "https://upload.test/put" }), confirm: async () => {}, viewUrl: async (id: string) => `https://files.test/${id}` } as never;
    const resignations = employeeResignationFor(handle, db, store, clock);
    const letter = await resignations.requestFile(first, "letter", { filename: "Letter.pdf", contentType: "application/pdf", size: 1200 });
    await resignations.record(first, { letterFileId: letter.fileId, receivedOn: "2026-12-01", lastWorkingDay: "2026-12-31", reason: "Better opportunity", rehireEligible: true, rehireRemark: "", emailEmployee: true } as never);
    expect((await db.query<{ status: string }>(`SELECT status FROM hrms_resignations WHERE employee_id = ${first}`)).rows[0].status).toBe("Active");
    await resignations.cancel(first, { remark: "Asked to stay after a salary adjustment." } as never);
    expect((await db.query<{ status: string }>(`SELECT status FROM hrms_resignations WHERE employee_id = ${first}`)).rows[0].status).toBe("Cancelled");
  });

  it("is refused a certificate of employment with a clear reason (no personal email on an application), and nothing breaks", async () => {
    const { first } = await importPeople();
    const store = { requestUpload: async () => ({ fileId: "c1", uploadUrl: "https://upload.test/put" }), confirm: async () => {}, viewUrl: async () => "https://files.test/c1", put: async () => {} } as never;
    expect(await refused(employeeCoeFor(handle, db, store, clock, () => "https://hrms.test").issue(first, "without"))).toBe("validation");
  });

  it("cannot have a start date changed once Onboarding is over, and shows no start-date history or document history", async () => {
    const { first } = await importPeople();
    const store = { requestUpload: async () => ({ fileId: "p1", uploadUrl: "https://upload.test/put" }), confirm: async () => {}, viewUrl: async () => "x" } as never;
    expect(await refused(employeeStartDateFor(handle, db, store, clock).change(first, { startDate: "2026-12-05", remark: "Moved." } as never))).toBe("locked");
    const profile = await employeesFor(handle, db, {} as never).read(first);
    expect(profile.documentHistory).toEqual([]);
  });

  it("takes a document from Staff on the Documents tab even though there is no Offer or earlier file behind it", async () => {
    const { first } = await importPeople();
    const store = { requestUpload: async () => ({ fileId: "d1", uploadUrl: "https://upload.test/put" }), confirm: async () => {}, viewUrl: async () => "x" } as never;
    const documents = employeeDocumentsFor(handle, db, store);
    await documents.requestReplacement(first, "valid-id", { filename: "ID.pdf", contentType: "application/pdf", size: 1000 });
    expect(await documents.confirmReplacement(first, "valid-id", "d1")).toBe(true);
    expect((await db.query<{ status: string }>(`SELECT status FROM hrms_employee_document_uploads WHERE file_id = 'd1'`)).rows[0].status).toBe("Active");
    expect(await db.query(`SELECT 1 FROM hrms_document_file_history`).then((result) => result.rows.length)).toBe(0);
  });
});
