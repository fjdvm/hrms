import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "@e965/xlsx";
import { periodsModule } from "@/lib/performance-periods";
import { PayrollExportError, payrollExportFor } from "@/lib/payroll-export/service";
import { HRMS_ATTENDANCE_ACTIONS } from "@/lib/audit-catalog";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let periodId: number;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL); vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM); vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  for (let i = 1; i <= 3; i += 1) {
    await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
      VALUES (-${i},19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
      INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,status,shift_start,shift_end,working_days)
      VALUES ('BR-EMP-000${i}',${i},-${i},'Person ${String.fromCharCode(64 + i)}','p${i}@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','Regular','08:00','17:00','{1,2,3,4,5}');`);
  }
  const period = await periodsModule(db).openPeriod({ id: "u1", name: "Ada" }, { type: "Custom", start: "2026-11-16", end: "2026-11-20" });
  periodId = period.id;
  await db.exec(`INSERT INTO hrms_performance_imports (file_name, total_rows, usable_rows, rejected_rows, imported_by_id, imported_by_name) VALUES ('f.xls', 4, 4, 0, 'u1', 'Ada');
    INSERT INTO hrms_performance_attendance (employee_id, date, time_in, time_out, import_id) VALUES
    (1,'2026-11-16','08:00','17:00',1),(1,'2026-11-17','08:20','16:00',1),(1,'2026-11-18','08:00','19:00',1),(2,'2026-11-16','08:00','17:00',1)`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const sheetOf = (file: { body: Uint8Array | string }) => { const book = XLSX.read(file.body as Uint8Array, { type: "array" }); return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: false }); };

describe("export payroll inputs", () => {
  it("offers the company pay periods and warns about the days and Employees with no data", async () => {
    const service = payrollExportFor(handle, db);
    expect((await service.options()).map((option) => option.label)).toEqual(["16 – 20 Nov 2026"]);
    const check = await service.check(periodId);
    expect(check.warning).toBe("Attendance covers 16 – 18 Nov. 2 days have no import yet and show as no data, not as absences. 1 Employee has no attendance in the period and is listed at the end of the file.");
  });

  it("writes one row per Employee: counts for those with attendance, and no data, not absent, at the end for those without", async () => {
    const rows = sheetOf(await payrollExportFor(handle, db).download(periodId, "xlsx"));
    expect(rows.map((row) => row[0])).toEqual(["Employee number", "BR-EMP-0001", "BR-EMP-0002", "BR-EMP-0003"]);
    expect(rows[1].slice(3, 12)).toEqual(["3", "0", "1", "20", "60", "0", "0", "2", "2"]); // present, absences, lates, 20 late min, 60 undertime, leave, holidays, 2 overtime h, 2 no-data days
    expect(rows[2].slice(3, 6)).toEqual(["1", "2", "0"]); // Person B: one day present, 17th and 18th covered and empty
    expect(rows[3].slice(3, 6)).toEqual(["No data", "No data", "No data"]);
    expect(rows[3].at(-1)).toBe("No attendance");
  });

  it("queues one Audit event with the period, format and Employee count, and nothing else about people or pay", async () => {
    await payrollExportFor(handle, db).download(periodId, "csv");
    const { rows } = await db.query<{ payload: { module: string; action: string; description: string; metadata: Record<string, unknown> } }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' = 'payroll_inputs.exported'`);
    expect(rows).toHaveLength(1);
    expect(HRMS_ATTENDANCE_ACTIONS).toContain(rows[0].payload.action);
    expect(rows[0].payload.module).toBe("Attendance Biometrics");
    expect(rows[0].payload.metadata).toEqual({ period: "2026-11-16/2026-11-20", format: "csv", employee_count: 3 });
    const { occurred_at: _at, idempotency_key: _key, ...shown } = rows[0].payload as Record<string, unknown>;
    expect(JSON.stringify(shown)).not.toMatch(/Person|BR-EMP|08:|salary/);
  });

  it("refuses without the Performance Module, and for a period or format that is not offered, without queueing an event", async () => {
    const other = portal.signIn({ name: "Bo", username: "bo", email: "bo@example.test", role: "Staff" }, ["Training"]);
    await expect(payrollExportFor(other, db).download(periodId, "csv")).rejects.toMatchObject({ reason: "denied" });
    await expect(payrollExportFor(handle, db).download(periodId, "pdf")).rejects.toBeInstanceOf(PayrollExportError);
    await expect(payrollExportFor(handle, db).download(9999, "csv")).rejects.toMatchObject({ reason: "validation" });
    await expect(payrollExportFor(handle, db).check("1; DROP TABLE x")).rejects.toMatchObject({ reason: "validation" });
    expect((await db.query(`SELECT 1 FROM hrms_audit_outbox WHERE payload->>'action' = 'payroll_inputs.exported'`)).rows).toHaveLength(0);
  });

  it("stores nothing: the export changes no table", async () => {
    const count = async () => (await db.query<{ n: number }>(`SELECT (SELECT count(*) FROM hrms_performance_attendance)::int + (SELECT count(*) FROM hrms_employees)::int AS n`)).rows[0].n;
    const before = await count();
    await payrollExportFor(handle, db).download(periodId, "xlsx");
    expect(await count()).toBe(before);
  });
});
